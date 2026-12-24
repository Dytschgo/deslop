// Shorts are hidden purely by hide.css. AI videos need a lookup: the feed does not
// say which videos carry YouTube's "Made with AI" label, so we ask YouTube's own
// metadata endpoint about each video as it nears the screen and cache the answer.
// The same lookup tells us the channel, which is checked against your own choices
// and the community list (see background.js).

const CARDS = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'yt-lockup-view-model',
  'ytm-shorts-lockup-view-model',
  'ytm-shorts-lockup-view-model-v2',
].join(',');
// Things you went looking for yourself are left alone.
const SKIP_ON = /^\/(feed\/(history|you|library)|playlist|@|channel\/|c\/|user\/)/;

const DAY = 86400000;
const MAX_LOOKUPS = 12;
const NONE = 0, DESCRIPTION_ONLY = 1, BADGED = 2;

let settings = { ...DEFAULTS };
let channels = {}; // your choices: channel id -> { name, handle, state: 'block' | 'allow' }
const root = document.documentElement;

function applySettings() {
  root.toggleAttribute('data-yd-shorts', settings.shorts);
  const filtering = !SKIP_ON.test(location.pathname);
  root.toggleAttribute('data-yd-channels', filtering);
  root.toggleAttribute('data-yd-community', filtering && settings.community);
  root.toggleAttribute('data-yd-ai', filtering && settings.ai);
  root.toggleAttribute('data-yd-light', settings.light);
}

// ---------- Looking up the label ----------

let clientVersion;
function getClientVersion() {
  if (clientVersion) return clientVersion;
  for (const s of document.scripts) {
    const m = s.textContent.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
    if (m) return (clientVersion = m[1]);
  }
  return '2.20261222.00.00';
}

function findKey(node, key) {
  if (!node || typeof node !== 'object') return undefined;
  if (node[key]) return node[key];
  for (const k in node) {
    const hit = findKey(node[k], key);
    if (hit) return hit;
  }
  return undefined;
}

function aiLevel(data) {
  const isAi = (s) => /made with ai|altered or synthetic/i.test(s || '');
  const primary = findKey(data.contents, 'videoPrimaryInfoRenderer');
  for (const b of primary?.badges || []) {
    if (isAi(b.metadataBadgeRenderer?.accessibilityData?.label)) return BADGED;
  }
  // The same section is also used for non-AI notes, so check what it says.
  const section = findKey(data.engagementPanels, 'howThisWasMadeSectionViewModel');
  return isAi(section?.bodyHeader?.content) ? DESCRIPTION_ONLY : NONE;
}

function channelOf(data) {
  const owner = findKey(data.contents, 'videoOwnerRenderer');
  const link = findKey(owner?.navigationEndpoint, 'browseEndpoint') || findKey(owner, 'browseEndpoint');
  if (!link?.browseId?.startsWith('UC')) return null;
  const handle = decodeURIComponent(link.canonicalBaseUrl || '').match(/^\/(@.+)/)?.[1] || '';
  return { id: link.browseId, name: owner.title?.runs?.[0]?.text || handle, handle };
}

// Asks for just the label and the channel: under 1 KB instead of about 57 KB.
const LIGHT = 'contents.twoColumnWatchNextResults.results.results.contents' +
  '(videoPrimaryInfoRenderer.badges,videoSecondaryInfoRenderer.owner.videoOwnerRenderer(title,navigationEndpoint)),' +
  'engagementPanels.engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer' +
  '.items.howThisWasMadeSectionViewModel.bodyHeader';
let lightMisses = 0;

async function fetchInfo(id) {
  // The light request is not documented, so if it stops working use the full one.
  if (lightMisses < 3) {
    const info = await ask(id, { 'X-Goog-FieldMask': LIGHT });
    if (info?.channel) {
      lightMisses = 0;
      return info;
    }
  }
  const info = await ask(id);
  if (!info) throw new Error('no video info');
  if (info.channel) lightMisses++;
  return info;
}

// Returns null when YouTube answered but not usefully; throws when it did not answer.
async function ask(id, extraHeaders) {
  const res = await fetch('/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit', // anonymous, so lookups never touch your history or recommendations
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify({
      videoId: id,
      // Always ask in English so the label text matches in any UI language.
      context: { client: { clientName: 'WEB', clientVersion: getClientVersion(), hl: 'en' } },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
  if (!res.ok) return null;
  const data = await res.json();
  if (!findKey(data.contents, 'videoPrimaryInfoRenderer') && !findKey(data.contents, 'videoOwnerRenderer')) return null;
  return { level: aiLevel(data), channel: channelOf(data) };
}

let running = 0;
let pausedUntil = 0;
let failuresInARow = 0;
let pause = 5000;
const queue = [];
const lookups = new Map(); // id -> Promise<{ level, channel } | null>

function pump() {
  if (Date.now() < pausedUntil) return;
  while (running < MAX_LOOKUPS && queue.length) {
    const { id, resolve } = queue.shift();
    running++;
    fetchInfo(id)
      .then((info) => {
        failuresInARow = 0;
        pause = 5000;
        chrome.storage.local.set({ ['v:' + id]: { ...info, at: Date.now() } }).catch(() => {});
        resolve(info);
      })
      .catch(() => {
        lookups.delete(id); // retryLater() asks again
        resolve(null);
        if (++failuresInARow >= 5) { // offline or rate limited: wait, longer each time
          failuresInARow = 0;
          pausedUntil = Date.now() + pause;
          setTimeout(pump, pause + 50);
          pause = Math.min(pause * 2, 60000);
        }
      })
      .finally(() => { running--; pump(); });
  }
}

function getInfo(id) {
  if (!lookups.has(id)) {
    lookups.set(id, (async () => {
      const key = 'v:' + id;
      const hit = (await chrome.storage.local.get(key))[key];
      // Labels can be added later, so re-check unlabelled videos after a few days.
      if (hit?.at && Date.now() - hit.at < (hit.level ? 90 : 3) * DAY) return hit;
      return new Promise((resolve) => { queue.push({ id, resolve }); pump(); });
    })());
  }
  return lookups.get(id);
}

const listed = new Map(); // channel id -> Promise<boolean>
function isListed(channelId) {
  if (!listed.has(channelId)) {
    listed.set(channelId, chrome.runtime.sendMessage({ type: 'listed', id: channelId })
      .catch(() => { listed.delete(channelId); return false; }));
  }
  return listed.get(channelId);
}

// ---------- Counting what was hidden ----------

const tallied = new Set();
let tally = [];
let tallyTimer;
function sendTally() {
  clearTimeout(tallyTimer);
  tallyTimer = undefined;
  if (tally.length) chrome.runtime.sendMessage({ type: 'count', items: tally }).catch(() => {});
  tally = [];
}
function countHidden(id, kind, card, channel) {
  if (tallied.has(id)) return;
  tallied.add(id);
  const title = card?.querySelector('#video-title, h3')?.textContent.trim().slice(0, 100);
  tally.push({ id, kind, title, channel });
  tallyTimer ??= setTimeout(sendTally, 1000);
}
addEventListener('pagehide', sendTally);

// ---------- Watching the page ----------

const cardIds = new WeakMap();

// Channels you allowed or subscribe to are shown whatever their label. Your own block wins.
async function isGreenlit(channelId, videoId) {
  const mine = channels[channelId]?.state;
  if (mine) return mine === 'allow';
  return settings.subscribed && isSubscribed(channelId, videoId);
}

// The channel page.js read off the card, if it is about the video the card shows now.
function knownChannel(card, videoId) {
  try {
    const [video, id, handle, name] = JSON.parse(card.getAttribute('data-yd-src') || '[]');
    if (video === videoId) return { id, handle, name: name || handle };
  } catch {}
  return null;
}

// Decides from the channel alone. Returns null when only the video's label can tell.
async function judgeChannel(channel, videoId) {
  const mine = channels[channel.id]?.state;
  if (mine === 'block') return { by: 'mine' };
  if (mine === 'allow') return {};
  if (settings.community && await isListed(channel.id)) {
    return await isGreenlit(channel.id, videoId) ? {} : { by: 'community' };
  }
  return null;
}

const latest = new WeakMap(); // card -> its newest check

async function judge(card) {
  const id = cardIds.get(card);
  if (!id) return;
  // A slow older check must not overwrite a newer one, such as the one after you block.
  const check = {};
  latest.set(card, check);
  let channel = knownChannel(card, id);
  let verdict = channel && await judgeChannel(channel, id);
  if (!verdict) {
    const info = await getInfo(id);
    if (!info) {
      if (latest.get(card) !== check) return;
      if (cardIds.get(card) === id) card.setAttribute('data-yd-checked', '');
      return retryLater(card, id);
    }
    channel = info.channel || channel;
    verdict = (channel && await judgeChannel(channel, id)) || { level: info.level };
    if (verdict.level && channel && await isGreenlit(channel.id, id)) verdict = {};
  }
  // YouTube reuses card elements, so make sure it still shows the same video.
  if (cardIds.get(card) !== id || latest.get(card) !== check) return;
  const { by, level } = verdict;
  const set = (name, value) => value ? card.setAttribute(name, value) : card.removeAttribute(name);
  set('data-yd-level', level);
  set('data-yd-channel', by);
  card.setAttribute('data-yd-checked', '');
  if (!root.hasAttribute('data-yd-channels')) return;
  if (by) countHidden(id, by, card, channel);
  else if (settings.ai && (level === BADGED || (level === DESCRIPTION_ONLY && settings.light))) countHidden(id, 'ai', card, channel);
}

const attempts = new Map(); // video id -> failed tries
function retryLater(card, id) {
  const n = attempts.get(id) || 0;
  attempts.set(id, n + 1);
  setTimeout(() => {
    if (card.isConnected && cardIds.get(card) === id) nearScreen.observe(card);
  }, Math.min(3000 * 2 ** n, 60000));
}

function videoIdOf(card) {
  const href = card.querySelector('a[href^="/watch?"], a[href^="/shorts/"]')?.getAttribute('href');
  if (!href) return null;
  if (href.startsWith('/shorts/')) return href.match(/^\/shorts\/([\w-]{11})/)?.[1] || null;
  const params = new URLSearchParams(href.slice(href.indexOf('?')));
  return params.has('list') ? null : params.get('v'); // skip playlists and mixes
}

const judged = new WeakSet();
const nearScreen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target: card } of entries) {
    if (!isIntersecting) continue;
    nearScreen.unobserve(card);
    judged.add(card);
    judge(card).catch(() => {});
  }
}, { rootMargin: '1500px 0px' });

function scan() {
  applySettings();
  updateWatchButton();
  if (!root.hasAttribute('data-yd-channels')) return;
  for (const el of document.querySelectorAll(CARDS)) {
    if (el.parentElement?.closest(CARDS)) continue; // only the outermost card
    const id = videoIdOf(el);
    if (cardIds.get(el) === id) continue;
    cardIds.set(el, id);
    el.removeAttribute('data-yd-level');
    el.removeAttribute('data-yd-channel');
    judged.delete(el);
    nearScreen.unobserve(el);
    el.toggleAttribute('data-yd-checked', !id); // ads and playlists have nothing to check
    if (id) nearScreen.observe(el);
    if (id && settings.shorts && el.querySelector('a[href^="/shorts/"]')) countHidden(id, 'shorts');
  }
}

let scanTimer;
function scheduleScan() {
  scanTimer ??= setTimeout(() => { scanTimer = undefined; scan(); }, 50);
}

// ---------- Marking channels ----------

function make(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

const toast = make('div', 'yd-toast');
toast.setAttribute('role', 'status');
let toastTimer;
function showToast(text, ...actions) {
  toast.replaceChildren(make('span', '', text), ...actions.map(([label, run]) => {
    const b = make('button', '', label);
    b.addEventListener('click', () => { toast.remove(); run(); });
    return b;
  }));
  document.body.append(toast);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function close() {
    // Do not pull it away while someone is using it.
    if (toast.matches(':hover, :focus-within')) toastTimer = setTimeout(close, 2000);
    else toast.remove();
  }, 10000);
}

async function saveChannel(channel, state) {
  const ok = await chrome.runtime.sendMessage({ type: 'setChannel', channel, state }).catch(() => false);
  if (!ok) showToast('Could not save that. Refresh the page and try again.');
  return ok;
}

async function markChannel(videoId, known, byKeyboard) {
  const found = known || (await getInfo(videoId).catch(() => null))?.channel;
  if (!found) return showToast('Could not find the channel for this video.');
  const channel = { ...found, video: videoId };
  const before = channels[channel.id]?.state;
  if (!await saveChannel(channel, 'block')) return;
  const undo = ['Undo', () => {
    chrome.runtime.sendMessage({ type: 'cancelReport', id: channel.id }).catch(() => {});
    saveChannel(channel, before);
  }];
  if (await isListed(channel.id)) {
    showToast(`Blocked ${channel.name}`, undo);
  } else if (settings.autoReport) {
    chrome.runtime.sendMessage({ type: 'scheduleReport', channel }).catch(() => {});
    showToast(`Blocked ${channel.name}. Sending to the community list`, undo);
  } else {
    showToast(`Blocked ${channel.name}`, undo, ['Send to community', () => sendToCommunity(channel)]);
  }
  // The focused video just vanished, so put keyboard users on Undo.
  if (byKeyboard) toast.querySelector('button')?.focus();
}

async function sendToCommunity(channel) {
  showToast('Sending…');
  const result = await chrome.runtime.sendMessage({ type: 'report', channel })
    .catch(() => ({ ok: false, message: 'Refresh the page and try again' }));
  if (result.ok) return showToast(`${channel.name}: ${result.message.toLowerCase()}`);
  showToast(result.message,
    ['Try again', () => sendToCommunity(channel)],
    ['Use the form', () => window.open(reportUrl(channel), '_blank', 'noopener')]);
}

// One floating button that follows the hovered video, so YouTube's own cards stay untouched.
const hoverButton = make('button', 'yd-mark', 'Block slop');
hoverButton.title = 'Hide everything from this channel (Alt+Shift+B)';
hoverButton.tabIndex = -1; // keyboard users have the shortcut
let hovered;
let quietUntil = 0;
function hideHoverButton() { hovered = undefined; hoverButton.remove(); }
hoverButton.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const card = hovered;
  const id = card && cardIds.get(card);
  hideHoverButton();
  // The next video slides under the pointer; do not let a double click block that one too.
  quietUntil = Date.now() + 1200;
  if (id) markChannel(id, knownChannel(card, id));
});
// ...and do not let it open that video either.
window.addEventListener('click', (e) => {
  if (Date.now() > quietUntil || e.detail < 2) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
function cardOf(el) {
  let card = el?.closest?.(CARDS);
  while (card?.parentElement?.closest(CARDS)) card = card.parentElement.closest(CARDS);
  return card && cardIds.get(card) ? card : null;
}
document.addEventListener('mouseover', (e) => {
  if (e.target === hoverButton || Date.now() < quietUntil) return;
  const card = cardOf(e.target);
  if (card) {
    if (card === hovered) return;
    const box = (card.querySelector('ytd-thumbnail, yt-thumbnail-view-model, a[href^="/watch?"], a[href^="/shorts/"]') || card).getBoundingClientRect();
    hovered = card;
    hoverButton.style.left = `${box.left + 8}px`;
    hoverButton.style.top = `${Math.max(box.top + 8, 64)}px`;
    document.body.append(hoverButton);
  } else if (hovered) {
    // YouTube's hover preview sits on top of the card, so go by position.
    const r = hovered.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hideHoverButton();
  }
}, true);
// Alt+Shift+B blocks the focused video's channel, or the one you point at, or the one you watch.
document.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyB' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.target.closest?.('input, textarea, [contenteditable]')) return;
  const card = cardOf(document.activeElement) || hovered;
  const id = card ? cardIds.get(card) : watchButton.isConnected && watchButton.dataset.blocked !== 'true' && watchButton.dataset.video;
  if (!id) return;
  e.preventDefault();
  hideHoverButton();
  markChannel(id, card && knownChannel(card, id), true);
}, true);
document.addEventListener('scroll', hideHoverButton, { capture: true, passive: true });

// On a video's own page, the button sits next to Subscribe and also works as an undo.
const watchButton = make('button', 'yd-watch');
watchButton.addEventListener('click', async () => {
  const id = watchButton.dataset.video;
  if (watchButton.dataset.blocked !== 'true') return markChannel(id);
  const { channel } = await getInfo(id);
  // A channel on the community list needs an explicit exception; otherwise just forget it.
  const state = await isListed(channel.id) ? 'allow' : undefined;
  if (await saveChannel({ ...channel, video: id }, state)) showToast(`${channel.name} will show up again`);
});
async function updateWatchButton() {
  const id = location.pathname === '/watch' && new URLSearchParams(location.search).get('v');
  const owner = id && document.querySelector('ytd-watch-metadata #owner');
  if (!owner) return watchButton.remove();
  const info = await getInfo(id).catch(() => null);
  if (!info?.channel || !location.search.includes(id)) return watchButton.remove();
  const mine = channels[info.channel.id]?.state;
  const blocked = mine === 'block' ||
    (settings.community && await isListed(info.channel.id) && !await isGreenlit(info.channel.id, id));
  const text = blocked ? 'Unblock' : 'Block slop';
  watchButton.dataset.video = id;
  watchButton.dataset.blocked = blocked;
  if (watchButton.textContent !== text) watchButton.textContent = text;
  if (watchButton.parentElement !== owner) owner.append(watchButton);
}

// ---------- Start ----------

document.addEventListener('click', (e) => {
  if (!e.target.closest?.('ytd-subscribe-button-renderer, yt-subscribe-button-view-model, yt-confirm-dialog-renderer')) return;
  // Give YouTube a moment to save it, then look again.
  setTimeout(() => forgetSubscriptions().then(() => { rejudgeAll(); updateWatchButton(); }).catch(() => {}), 3000);
}, true);

function rejudgeAll() {
  for (const card of document.querySelectorAll(CARDS)) {
    if (judged.has(card)) judge(card).catch(() => {});
  }
}

applySettings();
Promise.all([chrome.storage.sync.get(DEFAULTS), chrome.storage.local.get('channels')]).then(([s, l]) => {
  settings = s;
  channels = l.channels || {};
  scan();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') {
    for (const k in changes) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    scan();
    rejudgeAll();
  } else if (changes.channels || changes.communityInfo) {
    if (changes.channels) channels = changes.channels.newValue || {};
    if (changes.communityInfo) listed.clear();
    rejudgeAll();
    updateWatchButton();
  }
});
new MutationObserver(scheduleScan).observe(root, {
  childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-yd-src'],
});
