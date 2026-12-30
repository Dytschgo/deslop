// Shorts are hidden purely by hide.css. AI videos need a lookup: the feed does not
// say which videos carry YouTube's "Made with AI" label, so we ask YouTube's own
// metadata endpoint about each video as it nears the screen and cache the answer.
// The page usually tells us the channel (see page.js), which is checked against your own
// choices and the community list (see worker.js). So a video is only looked up when the
// answer could change something, and never when you switched asking off.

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
let wordIn = () => undefined; // title -> the first of your words it contains
let hasWords = false;
function setWords(words = []) {
  wordIn = wordMatcher(words);
  hasWords = words.length > 0;
}
const root = document.documentElement;

let ageCounts = false; // whether the time filter works on this page
function applySettings() {
  root.toggleAttribute('data-yd-shorts', settings.shorts);
  const filtering = !SKIP_ON.test(location.pathname);
  root.toggleAttribute('data-yd-channels', filtering);
  root.toggleAttribute('data-yd-community', filtering && settings.community);
  root.toggleAttribute('data-yd-ai', filtering && settings.ai);
  root.toggleAttribute('data-yd-light', settings.light);
  root.toggleAttribute('data-yd-dim', settings.dim);
  // Only where YouTube picks the videos. In a search you may well want an old one.
  const counts = settings.age > 0 && (location.pathname === '/' || location.pathname === '/watch');
  root.toggleAttribute('data-yd-age', counts);
  const started = counts && !ageCounts;
  ageCounts = counts;
  // Cards checked before the filter counted, once they are on screen.
  if (started) for (const card of document.querySelectorAll(CARDS)) if (judged.has(card)) watchCard(card);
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

// When the video came out, or null if that is unknown, very recent or a running live stream.
function dateOf(data) {
  const text = findKey(data.contents, 'dateText')?.simpleText || '';
  const day = /^started/i.test(text) ? null : text.match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/)?.[0];
  return day ? Date.parse(day) || null : null;
}

// Asks for just the label, the channel and the date: under 1 KB instead of about 57 KB.
const LIGHT = 'contents.twoColumnWatchNextResults.results.results.contents' +
  '(videoPrimaryInfoRenderer(badges,dateText),videoSecondaryInfoRenderer.owner.videoOwnerRenderer(title,navigationEndpoint)),' +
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
  return { level: aiLevel(data), channel: channelOf(data), date: dateOf(data) };
}

let running = 0;
let pausedUntil = 0;
let failuresInARow = 0;
let pause = 5000;
const queue = [];
const lookups = new Map(); // id -> Promise<{ level, channel, date } | null>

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

// Labels are often added in a video's first weeks and rarely later, so look again
// sooner at new videos.
function keepFor({ level, date }) {
  if (level) return 90 * DAY;
  return date && date < Date.now() - 60 * DAY ? 30 * DAY : 3 * DAY;
}

async function getInfo(id) {
  if (!settings.ask) return null;
  if (!lookups.has(id)) {
    lookups.set(id, (async () => {
      const key = 'v:' + id;
      const hit = (await chrome.storage.local.get(key))[key];
      // Answers saved before 2.4 have no date.
      const complete = hit && (!settings.age || 'date' in hit);
      if (complete && Date.now() - hit.at < keepFor(hit)) return hit;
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
function countHidden(id, kind, card, channel, word) {
  if (tallied.has(id)) return;
  tallied.add(id);
  const title = card && titleOf(card).slice(0, 100);
  tally.push({ id, kind, title, channel, word });
  tallyTimer ??= setTimeout(sendTally, 1000);
}
addEventListener('pagehide', sendTally);

// ---------- Watching the page ----------

const cardIds = new WeakMap();
const cardTitles = new WeakMap(); // the title each card was judged by
const nameless = new WeakSet(); // cards judged before the page told us their channel
const titleOf = (card) => card.querySelector('#video-title, h3')?.textContent.trim() || '';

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
async function judgeChannel(channel, videoId, word) {
  const mine = channels[channel.id]?.state;
  if (mine === 'block') return { by: 'mine' };
  if (mine === 'allow') return {};
  if (word) return { by: 'words', word };
  if (settings.community && await isListed(channel.id)) {
    return await isGreenlit(channel.id, videoId) ? {} : { by: 'community' };
  }
  return null;
}

// Subscribed for certain, without asking YouTube. Its label then makes no difference.
const isKnownSubscription = (channel) => settings.subscribed && knownSubs.has(channel?.id);

// Everything known about a video: { by, word, level, aged, channel }, or null if YouTube did not answer.
// Asks YouTube only for what the page did not say and a filter needs. `info` is what is known already.
async function decide(id, known, title = '', info) {
  const word = wordIn(title);
  let channel = known;
  let failed = false;
  const lookUp = async () => {
    if (info || failed) return;
    info = await getInfo(id);
    failed = !info && settings.ask;
    channel = info?.channel || channel;
  };
  // You may have blocked or allowed the channel, or it may be listed.
  if (!channel && (word || settings.community || Object.keys(channels).length)) await lookUp();
  let verdict = channel ? await judgeChannel(channel, id, word) : word && { by: 'words', word };
  if (!verdict) {
    const before = channel?.id;
    if (settings.ai && !isKnownSubscription(channel)) await lookUp();
    if (failed) return null;
    verdict = (channel && channel.id !== before && await judgeChannel(channel, id, word)) || { level: info?.level };
    if (verdict.level && channel && await isGreenlit(channel.id, id)) verdict = {};
  }
  let aged = false;
  if (ageCounts && !verdict.by && channels[channel?.id]?.state !== 'allow') {
    await lookUp();
    if (failed) return null;
    aged = !!info?.date && info.date < Date.now() - settings.age * DAY;
  }
  return { ...verdict, aged, channel };
}

// Which filter hides it: 'mine', 'words', 'community', 'ai' or nothing. Age is separate: old is not slop.
function slopKind({ by, level }) {
  if (by) return by;
  return settings.ai && (level === BADGED || (level === DESCRIPTION_ONLY && settings.light)) ? 'ai' : undefined;
}
function reasonText(kind, word) {
  return kind === 'words' ? say('whyWord', word) : say({ mine: 'whyMine', community: 'whyCommunity', ai: 'whyAi', old: 'whyOld' }[kind]);
}

const latest = new WeakMap(); // card -> its newest check

async function judge(card) {
  const id = cardIds.get(card);
  if (!id) return;
  // A slow older check must not overwrite a newer one, such as the one after you block.
  const check = {};
  latest.set(card, check);
  const title = titleOf(card);
  cardTitles.set(card, title);
  const known = knownChannel(card, id);
  if (known) nameless.delete(card); else nameless.add(card);
  const verdict = await decide(id, known, title);
  // YouTube reuses card elements, so make sure it still shows the same video.
  if (cardIds.get(card) !== id || latest.get(card) !== check) return;
  card.setAttribute('data-yd-checked', '');
  if (!verdict) return retryLater(card, id);
  const kind = slopKind(verdict);
  const set = (name, value) => value ? card.setAttribute(name, value) : card.removeAttribute(name);
  set('data-yd-level', verdict.level);
  set('data-yd-channel', verdict.by);
  set('data-yd-aged', verdict.aged && 'true');
  set('data-yd-why', kind ? reasonText(kind, verdict.word) : verdict.aged && reasonText('old')); // shown when dimmed
  if (kind && root.hasAttribute('data-yd-channels')) countHidden(id, kind, card, verdict.channel, verdict.word);
}

const attempts = new Map(); // video id -> failed tries
function retryLater(card, id) {
  const n = attempts.get(id) || 0;
  attempts.set(id, n + 1);
  setTimeout(() => {
    if (card.isConnected && cardIds.get(card) === id) watchCard(card);
  }, Math.min(3000 * 2 ** n, 60000));
}

function videoIdOf(card) {
  const href = card.querySelector('a[href^="/watch?"], a[href^="/shorts/"]')?.getAttribute('href');
  if (!href) return null;
  if (href.startsWith('/shorts/')) return href.match(/^\/shorts\/([\w-]{11})/)?.[1] || null;
  const params = new URLSearchParams(href.slice(href.indexOf('?')));
  const id = params.get('v');
  if (!params.has('list')) return id;
  // Skip playlists and mixes. But YouTube also links single music videos with a radio attached;
  // page.js can tell those apart, because only they carry the video's own id.
  return params.get('list') === 'RD' + id && knownChannel(card, id) ? id : null;
}

const judged = new WeakSet();
// Checks one screen ahead, and further once you scroll. Many pages are never scrolled, and
// then YouTube is not asked about videos you would not have seen.
const ahead = new Set(); // cards further down, for when you scroll
let scrolled = false;
let scrolledOn; // the page address that is about
function watchCard(card) { nearScreen.observe(card); farAhead.observe(card); }
function unwatchCard(card) { nearScreen.unobserve(card); farAhead.unobserve(card); ahead.delete(card); }
function checkCard(card) {
  unwatchCard(card);
  judged.add(card);
  judge(card).catch(() => {});
}
const nearScreen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) checkCard(e.target);
}, { rootMargin: '100% 0px' });
const farAhead = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target: card } of entries) {
    if (!isIntersecting) ahead.delete(card);
    else if (scrolled) checkCard(card);
    else ahead.add(card);
  }
}, { rootMargin: '1500px 0px' });
document.addEventListener('scroll', (e) => {
  if (scrolled || e.target !== document) return;
  scrolled = true;
  for (const card of ahead) checkCard(card);
}, { capture: true, passive: true });

function scan() {
  if (scrolledOn !== location.href) { scrolledOn = location.href; scrolled = false; }
  applySettings();
  noticeVideo();
  updateWatchButton();
  if (!root.hasAttribute('data-yd-channels')) return;
  for (const el of document.querySelectorAll(CARDS)) {
    if (el.parentElement?.closest(CARDS)) continue; // only the outermost card
    const id = videoIdOf(el);
    if (cardIds.get(el) === id) {
      // YouTube can fill in the title after the link.
      if (hasWords && judged.has(el) && cardTitles.get(el) !== titleOf(el)) judge(el).catch(() => {});
      else if (nameless.has(el) && knownChannel(el, id)) judge(el).catch(() => {});
      continue;
    }
    cardIds.set(el, id);
    for (const name of ['level', 'channel', 'aged', 'why']) el.removeAttribute('data-yd-' + name);
    judged.delete(el);
    nameless.delete(el);
    unwatchCard(el);
    el.toggleAttribute('data-yd-checked', !id); // ads and playlists have nothing to check
    if (id) watchCard(el);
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
  toast.replaceChildren(make('span', '', text), ...actions.map(([label, action]) => {
    const link = typeof action === 'string';
    const el = make(link ? 'a' : 'button', '', label);
    if (link) Object.assign(el, { href: action, target: '_blank', rel: 'noopener noreferrer' });
    el.addEventListener('click', () => { toast.remove(); if (!link) action(); });
    return el;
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
  if (!ok) showToast(say('saveFailed'));
  return ok;
}

async function markChannel(videoId, known, byKeyboard) {
  const channel = known || (await getInfo(videoId).catch(() => null))?.channel;
  if (!channel) return showToast(say('noChannel'));
  const before = channels[channel.id]?.state;
  if (!await saveChannel(channel, 'block')) return;
  const actions = [[say('undo'), () => saveChannel(channel, before)]];
  if (!await isListed(channel.id)) actions.push([say('openForm'), REPORT_FORM]);
  showToast(say('blocked', channel.name), ...actions);
  // The focused video just vanished, so put keyboard users on Undo.
  if (byKeyboard) toast.querySelector('button')?.focus();
}

// One floating button that follows the hovered video, so YouTube's own cards stay untouched.
const hoverButton = make('button', 'yd-mark', say('blockSlop'));
hoverButton.title = say('blockHint');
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
  markChannel(id, card ? knownChannel(card, id) : watchChannel, true);
}, true);
document.addEventListener('scroll', hideHoverButton, { capture: true, passive: true });

// On a video's own page, the button sits next to Subscribe and also works as an undo.
const watchButton = make('button', 'yd-watch');
let watchChannel;
watchButton.addEventListener('click', async () => {
  const id = watchButton.dataset.video;
  const channel = watchChannel;
  if (watchButton.dataset.blocked !== 'true') return markChannel(id, channel);
  // A channel on the community list needs an explicit exception; otherwise just forget it.
  const state = await isListed(channel.id) ? 'allow' : undefined;
  if (await saveChannel(channel, state)) showToast(say('unblocked', channel.name));
});
// What page.js read off the page about the video you are watching, once it is there.
function watchedInfo(id) {
  try {
    const [video, channel, handle, name, ai] = JSON.parse(document.querySelector('ytd-watch-flexy')?.getAttribute('data-yd-watched') || '[]');
    if (video === id) return { ai, channel: { id: channel, handle, name: name || handle } };
  } catch {}
  return null;
}
function decideWatched(id) {
  const own = watchedInfo(id);
  // The page shows the badge, but not a label that is only in the description. That one
  // matters for the note and for autoplay.
  const enough = own && (own.ai || !settings.light || !(settings.warn || settings.skip));
  return decide(id, own?.channel, '', enough ? { level: own.ai ? BADGED : NONE, channel: own.channel } : undefined);
}
let waiting = {};
// Gives the page a moment to say it itself before YouTube is asked.
function worthWaiting(id) {
  if (watchedInfo(id)) return false;
  if (waiting.id !== id) {
    waiting = { id, until: Date.now() + 1000 };
    setTimeout(updateWatchButton, 1010);
  }
  return Date.now() < waiting.until;
}

// Says why at the top of the page, for videos you reach through a link or autoplay.
const note = make('div', 'yd-note');
note.setAttribute('role', 'status');
async function updateWatchButton() {
  const id = watchedId();
  const owner = id && document.querySelector('ytd-watch-metadata #owner');
  const clear = () => { watchButton.remove(); note.remove(); };
  if (!owner || worthWaiting(id)) return clear();
  if (watchButton.dataset.video !== id) note.remove(); // it was about the last video
  // The button only needs the channel, so it does not wait for the label.
  const channel = watchedInfo(id)?.channel;
  if (channel) {
    const first = await decide(id, channel, '', { level: NONE, channel });
    if (watchedId() !== id) return; // the next page has its own check
    placeWatchButton(id, owner, first);
  }
  const verdict = await decideWatched(id).catch(() => null);
  if (watchedId() !== id) return;
  if (!verdict?.channel) return channel ? note.remove() : clear();
  placeWatchButton(id, owner, verdict);

  const kind = settings.warn && slopKind(verdict);
  if (!kind) return note.remove();
  const why = say({ mine: 'noteMine', community: 'noteCommunity', ai: 'noteAi' }[kind]);
  if (note.textContent !== why) note.textContent = why;
  const page = owner.closest('ytd-watch-metadata');
  if (note.parentElement !== page) page.prepend(note);
}
function placeWatchButton(id, owner, verdict) {
  watchChannel = verdict.channel;
  const blocked = verdict.by === 'mine' || verdict.by === 'community';
  const text = say(blocked ? 'unblock' : 'blockSlop');
  watchButton.dataset.video = id;
  watchButton.dataset.blocked = blocked;
  if (watchButton.textContent !== text) watchButton.textContent = text;
  if (watchButton.parentElement !== owner) owner.append(watchButton);
}

// ---------- Skipping AI videos in autoplay ----------

const watchedId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
let lastVideo;
let endedAt = 0;
document.addEventListener('ended', (e) => { if (e.target.localName === 'video') endedAt = Date.now(); }, true);
// A click or a key press means you chose the next video yourself.
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, (e) => { if (e.isTrusted) endedAt = 0; }, true);

function noticeVideo() {
  const id = watchedId();
  if (id === lastVideo) return;
  const from = lastVideo;
  const autoplayed = from && id && Date.now() - endedAt < 20000;
  lastVideo = id;
  endedAt = 0;
  // Playlists play in the order you or their maker chose.
  if (autoplayed && settings.skip && !new URLSearchParams(location.search).has('list')) skipSlop(id, from).catch(() => {});
}

async function skipSlop(id, from) {
  // Without asking, the page itself has to say what this is.
  for (let i = 0; i < 20 && !settings.ask && !watchedInfo(id); i++) await new Promise((done) => { setTimeout(done, 250); });
  const verdict = await decideWatched(id);
  if (!verdict || !slopKind(verdict)) return;
  const tried = new Set([id, from]);
  for (let round = 0; round < 10; round++) { // the suggestions may still be loading
    for (const card of document.querySelectorAll(CARDS)) {
      const next = !card.parentElement?.closest(CARDS) && card.isConnected && videoIdOf(card);
      const link = next && card.querySelector('a[href^="/watch?"]:not([href*="list="])');
      if (!link || tried.has(next)) continue;
      if (tried.size > 20) return;
      tried.add(next);
      const other = await decide(next, knownChannel(card, next), titleOf(card));
      if (watchedId() !== id) return; // you moved on
      if (!other || slopKind(other) || other.aged || videoIdOf(card) !== next) continue;
      link.click();
      return showToast(say('skipped'), [say('goBack'), () => history.back()]);
    }
    await new Promise((done) => { setTimeout(done, 500); });
    if (watchedId() !== id) return;
  }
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
Promise.all([chrome.storage.sync.get(DEFAULTS), chrome.storage.local.get(['channels', 'words', 'subs'])]).then(([s, l]) => {
  settings = s;
  rememberSubscriptions(l.subs);
  channels = l.channels || {};
  setWords(l.words);
  scan();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.subs) rememberSubscriptions(changes.subs.newValue);
  if (area === 'sync') {
    for (const k in changes) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    if (changes.age) lookups.clear(); // some answers may lack the date
    scan();
    rejudgeAll();
  } else if (changes.channels || changes.communityInfo || changes.words) {
    if (changes.words) setWords(changes.words.newValue);
    if (changes.channels) channels = changes.channels.newValue || {};
    if (changes.communityInfo) listed.clear();
    rejudgeAll();
    updateWatchButton();
  }
});
new MutationObserver(scheduleScan).observe(root, {
  childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-yd-src', 'data-yd-watched'],
});
