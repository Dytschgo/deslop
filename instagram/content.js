// Hides posts using only what Instagram already sent to this page. page.js reads it, this file
// matches it to the posts you see and decides. No lookups, so nothing about you leaves the browser.

let settings = { ...DEFAULTS };
let accounts = {}; // your choices: account id -> { user, state: 'block' | 'allow' }
let wordIn = () => undefined; // caption -> the first of your words it contains
let ready = false;
const root = document.documentElement;

// After an update this copy keeps running in open tabs, but can no longer ask for texts, save or
// hear about changes in the menu. So fetch the texts it needs now, and ask for a refresh then.
const TEXT = Object.fromEntries(['whyMine', 'whyAi', 'blockSlop', 'unblock', 'stale', 'refresh'].map((key) => [key, say(key)]));
const [WORD_BEFORE, WORD_AFTER] = say('whyWord', '\n').split('\n');
const whyText = ({ kind, word }) => ({ mine: TEXT.whyMine, ai: TEXT.whyAi, words: WORD_BEFORE + word + WORD_AFTER })[kind];

// ---------- What page.js knows ----------

const byCode = new Map();
const byId = new Map();
document.addEventListener('deslop-posts', (e) => {
  try {
    for (const post of JSON.parse(e.detail)) {
      if (!/^\d+$/.test(post.account)) continue;
      byCode.set(post.code, post);
      byId.set(post.id, post);
    }
  } catch { return; }
  scheduleScan();
});

// ---------- Finding posts on the page ----------

const REEL = 'data-ig-clips-video-overlay'; // holds the post id in the Reels player
const LINK = 'a[href*="/p/"], a[href*="/reel/"]';
const codeIn = (href) => href?.match(/^(?:https:\/\/www\.instagram\.com)?(?:\/[\w.]+)?\/(?:p|reel)\/([\w-]+)/)?.[1];
const inReels = () => /^\/reels(\/|$)/.test(location.pathname);

const slides = new WeakMap(); // looking this up is slow, so once per video
function slideOf(video) {
  if (slides.get(video)?.isConnected) return slides.get(video);
  let el = video;
  for (let i = 0; el && i < 25; i++, el = el.parentElement) {
    if (getComputedStyle(el).scrollSnapAlign !== 'none') { slides.set(video, el); return el; }
  }
  return null;
}

// Every post on the page: [the element to hide, what we know about it].
function* postsOnPage() {
  const taken = new Set();
  if (inReels()) {
    for (const video of document.querySelectorAll(`[${REEL}]`)) {
      const slide = slideOf(video);
      if (!slide || taken.has(slide)) continue;
      taken.add(slide);
      yield [slide, byId.get(video.getAttribute(REEL))];
    }
  }
  for (const article of document.querySelectorAll('article')) {
    // A caption can link to another post, so take the first link that is known.
    let post;
    for (const link of article.querySelectorAll(LINK)) if ((post = byCode.get(codeIn(link.getAttribute('href'))))) break;
    taken.add(article);
    yield [article, post];
  }
  for (const link of document.querySelectorAll('main ' + LINK.replace(', ', ', main '))) {
    if (link.closest('article') || !link.querySelector('img, video')) continue;
    // The grid cell: the link, or the one or two boxes that hold nothing else.
    let cell = link;
    for (let i = 0; i < 2 && cell.parentElement.children.length === 1; i++) cell = cell.parentElement;
    if (taken.has(cell)) continue;
    taken.add(cell);
    yield [cell, byCode.get(codeIn(link.getAttribute('href')))];
  }
}

// ---------- Deciding ----------

function reasonToHide(post) {
  const mine = accounts[post.account]?.state;
  if (mine === 'block') return { kind: 'mine' };
  if (mine === 'allow') return null;
  const word = wordIn(post.text);
  if (word) return { kind: 'words', word };
  if (settings.followed && post.followed) return null;
  if (settings.ai && post.ai) return { kind: 'ai' };
  if (settings.reels && post.reel && !inReels()) return { kind: 'reels' }; // you opened Reels yourself
  return null;
}

// Posts are hidden where Instagram picks them. What you open yourself is never hidden, only marked.
// Opening a post puts it on top of the page you were on, so that keeps its filters.
let filtering = false;
function applySettings() {
  if (!/^\/([\w.]+\/)?(p|reel)\//.test(location.pathname)) {
    filtering = location.pathname === '/' || inReels() || /^\/explore(\/|$)/.test(location.pathname);
  }
  root.toggleAttribute('data-di-on', ready && filtering);
  root.toggleAttribute('data-di-dim', settings.dim);
  root.toggleAttribute('data-di-player', inReels());
  root.toggleAttribute('data-di-reels', ready && settings.reels);
}

const shown = new WeakMap(); // element -> its post, for the Block slop button

// The part of a post's picture you can see. A profile crops pictures that are taller than their
// box, and in the Reels player the post is as wide as the window.
function pictureBox(el) {
  const outer = el.getBoundingClientRect();
  const picture = [...el.querySelectorAll('video, img')].map((m) => m.getBoundingClientRect()).find((r) => r.width > 150) || outer;
  return { outer, left: Math.max(picture.left, outer.left), top: Math.max(picture.top, outer.top) };
}
// Puts the reason on the picture. Measures everything first, so the page is laid out only once.
function placeReasons() {
  const places = [...document.querySelectorAll('[data-di-why]')].map((el) => [el, pictureBox(el)]);
  for (const [el, { outer, left, top }] of places) {
    if (!outer.width) continue; // hidden
    el.style.setProperty('--di-x', `${Math.round(left - outer.left)}px`);
    el.style.setProperty('--di-y', `${Math.round(top - outer.top)}px`);
  }
}

function scan() {
  applySettings();
  if (!ready) return;
  const set = (el, name, value) => {
    if ((el.getAttribute(name) ?? undefined) === value) return;
    if (value) el.setAttribute(name, value); else el.removeAttribute(name);
  };
  for (const [el, post] of postsOnPage()) {
    // Instagram reuses elements, so start again each time.
    if (post) shown.set(el, post); else shown.delete(el);
    const opened = !filtering || !!el.closest('[role="dialog"]'); // you went there yourself
    let reason = post ? reasonToHide(post) : null;
    if (opened && reason?.kind === 'reels') reason = null;
    set(el, 'data-di-hide', opened ? undefined : reason?.kind);
    // On a profile the pictures fade. A post you opened only says why it would be caught.
    set(el, 'data-di-mark', opened && reason ? (el.matches('article') ? 'tell' : 'fade') : undefined);
    set(el, 'data-di-why', reason ? whyText(reason) : undefined);
    if (reason && !opened) countHidden(post, reason);
  }
  placeReasons();
  if (!chrome.runtime?.id) askToRefresh();
  if (hovered && !hovered.isConnected) hideHoverButton();
}

// Before the next frame, so a caught post is never seen. Background tabs draw no frames.
let queued = false;
function scheduleScan() {
  if (queued) return;
  queued = true;
  const go = () => { if (queued) { queued = false; scan(); } };
  requestAnimationFrame(go);
  setTimeout(go, 200);
}

// ---------- Counting what was hidden ----------

const tallied = new Set();
let tally = [];
let tallyTimer;
function sendTally() {
  clearTimeout(tallyTimer);
  tallyTimer = undefined;
  if (tally.length) chrome.runtime?.sendMessage?.({ type: 'count', items: tally }).catch(() => {});
  tally = [];
}
function countHidden({ id, account, user }, { kind, word }) {
  if (tallied.has(id)) return;
  tallied.add(id);
  tally.push({ id, kind, account, user, word });
  tallyTimer ??= setTimeout(sendTally, 1000);
}
addEventListener('pagehide', sendTally);

// ---------- Blocking accounts ----------

function make(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

const toast = make('div', 'di-toast');
toast.setAttribute('role', 'status');
let toastTimer;
function showToast(text, label, action, stay) {
  const button = label && make('button', '', label);
  button?.addEventListener('click', () => { toast.remove(); action(); });
  toast.replaceChildren(make('span', '', text), ...(button ? [button] : []));
  document.body.append(toast);
  clearTimeout(toastTimer);
  if (stay) return;
  toastTimer = setTimeout(function close() {
    // Do not pull it away while someone is using it.
    if (toast.matches(':hover, :focus-within')) toastTimer = setTimeout(close, 2000);
    else toast.remove();
  }, 10000);
}

let asked = false;
function askToRefresh() {
  if (asked) return;
  asked = true;
  showToast(TEXT.stale, TEXT.refresh, () => location.reload(), true);
}

async function saveAccount(post, state) {
  let ok = false;
  try { ok = await chrome.runtime.sendMessage({ type: 'setAccount', account: { id: post.account, user: post.user }, state }); } catch {}
  if (!ok && chrome.runtime?.id) showToast(say('saveFailed'));
  return ok;
}

const isBlocked = (post) => accounts[post.account]?.state === 'block';
async function toggleBlock(post, byKeyboard) {
  const before = accounts[post.account]?.state;
  const blocking = !isBlocked(post);
  if (!await saveAccount(post, blocking ? 'block' : undefined)) return;
  if (!blocking) return showToast(say('unblocked', '@' + post.user));
  showToast(say('blocked', '@' + post.user), say('undo'), () => saveAccount(post, before));
  // The focused post just vanished, so put keyboard users on Undo.
  if (byKeyboard) toast.querySelector('button')?.focus();
}

// One floating button that follows the post you point at, so Instagram's own page stays untouched.
const hoverButton = make('button', 'di-mark');
hoverButton.title = say('blockHint');
hoverButton.tabIndex = -1; // keyboard users have the shortcut
let hovered;
let quietUntil = 0;
function hideHoverButton() { hovered = undefined; hoverButton.remove(); }
for (const type of ['pointerdown', 'mousedown']) hoverButton.addEventListener(type, (e) => e.stopPropagation());
hoverButton.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const post = hovered && shown.get(hovered);
  hideHoverButton();
  // The next post slides under the pointer; do not let a double click hit that one too.
  quietUntil = Date.now() + 1200;
  if (post) toggleBlock(post);
});
window.addEventListener('click', (e) => {
  if (Date.now() > quietUntil || e.detail < 2) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);

function postAround(el) {
  while (el && !shown.has(el)) el = el.parentElement;
  return el;
}
document.addEventListener('mouseover', (e) => {
  if (e.target === hoverButton || Date.now() < quietUntil) return;
  const el = postAround(e.target);
  if (!el) {
    if (!hoverButton.contains(e.target)) hideHoverButton();
    return;
  }
  if (el === hovered) return;
  // On the picture, not on the account's name above it, and below the reason if there is one.
  const box = pictureBox(el);
  const reason = getComputedStyle(el, '::after').content.startsWith('"') ? 32 : 0;
  hovered = el;
  hoverButton.textContent = TEXT[isBlocked(shown.get(el)) ? 'unblock' : 'blockSlop'];
  hoverButton.style.left = `${Math.max(box.left, 0) + 8}px`;
  hoverButton.style.top = `${Math.max(box.top + reason, 0) + 8}px`;
  document.body.append(hoverButton);
}, true);
document.addEventListener('scroll', hideHoverButton, { capture: true, passive: true });

// Alt+Shift+B: the focused post, the one you point at, the one you opened, or the Reel you watch.
document.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyB' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.target.closest?.('input, textarea, [contenteditable]')) return;
  const el = postAround(document.activeElement) || hovered || postAround(document.elementFromPoint(innerWidth / 2, innerHeight / 2));
  const post = byCode.get(codeIn(location.pathname)) || shown.get(el);
  if (!post) return;
  e.preventDefault();
  hideHoverButton();
  toggleBlock(post, true);
}, true);

// ---------- Start ----------

document.dispatchEvent(new CustomEvent('deslop-ready'));
Promise.all([chrome.storage.sync.get(DEFAULTS), chrome.storage.local.get(['accounts', 'words'])]).then(([s, l]) => {
  settings = s;
  accounts = l.accounts || {};
  wordIn = wordMatcher(l.words || []);
  ready = true;
  scan();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') for (const k in changes) settings[k] = changes[k].newValue ?? DEFAULTS[k];
  if (changes.words) wordIn = wordMatcher(changes.words.newValue || []);
  if (changes.accounts) accounts = changes.accounts.newValue || {};
  scan();
});
// Pictures get their size late, and the window can change.
for (const type of ['load', 'loadedmetadata']) document.addEventListener(type, (e) => { if (e.target.closest?.('[data-di-why]')) scheduleScan(); }, true);
addEventListener('resize', scheduleScan);
new MutationObserver(scheduleScan).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', REEL] });
