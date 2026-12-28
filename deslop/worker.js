importScripts('common.js');

// Keeps the community list (AiSList, CC BY-NC 4.0, https://aisloplist.com) and your own
// channel choices. The list is matched here, so channels you see are never sent anywhere.

const LIST_URL = 'https://raw.githubusercontent.com/Override92/AiSList/main/AiSList/aislist_blocklist_channelids.txt';
const REFRESH_AFTER = 12 * 3600000;
const RETRY_AFTER = 10 * 60000;

let listPromise;
let refreshing;
let lastAttempt = 0;

function loadList() {
  return (listPromise ??= chrome.storage.local.get('community').then(({ community }) => ({
    ids: new Set(community?.ids.split('\n')),
    updated: community?.updated || 0,
  })));
}

async function refresh() {
  lastAttempt = Date.now();
  const res = await fetch(LIST_URL, { credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ids = (await res.text()).split(/\r?\n/).filter((l) => /^UC[\w-]{22}$/.test(l));
  if (ids.length < 1000) throw new Error('list looks broken'); // keep the copy we have
  const updated = Date.now();
  await save({ community: { ids: ids.join('\n'), updated } });
  listPromise = Promise.resolve({ ids: new Set(ids), updated });
  await save({ communityInfo: { count: ids.length, updated } });
}

async function getList() {
  const list = await loadList();
  const stale = Date.now() - list.updated > REFRESH_AFTER;
  if (stale && !refreshing && Date.now() - lastAttempt > RETRY_AFTER) {
    refreshing = refresh()
      .catch((e) => console.warn('Community list update failed:', e))
      .finally(() => { refreshing = undefined; });
  }
  if (!list.updated && refreshing) { // first run: wait for it
    await refreshing;
    return loadList();
  }
  return list;
}

// ---------- Keeping storage from filling up ----------

// Lookup results are only a cache. The browser allows about 10 MB in total, and once that is
// full nothing can be saved, not even your own blocks.
const CACHE_LIMIT = 15000; // about 2 MB
const TIDY_ABOVE = 6e6;

async function tidy(keep = CACHE_LIMIT) {
  const all = await chrome.storage.local.get(null);
  const cached = Object.keys(all).filter((k) => k.startsWith('v:') || k.startsWith('s:'));
  cached.sort((a, b) => (all[b]?.at || 0) - (all[a]?.at || 0));
  await chrome.storage.local.remove(cached.slice(keep));
}

async function save(values) {
  try {
    await chrome.storage.local.set(values);
  } catch {
    await tidy(2000);
    await chrome.storage.local.set(values);
  }
}

// One write at a time, so two tabs cannot overwrite each other's choices.
let writes = Promise.resolve();
function serialized(work) {
  const write = writes.then(work);
  writes = write.catch(() => {});
  return write;
}

function setChannel({ id, name, handle }, state) {
  return serialized(async () => {
    const { channels = {} } = await chrome.storage.local.get('channels');
    if (state) channels[id] = { name, handle, state, at: Date.now() };
    else delete channels[id];
    const { recent = {} } = await chrome.storage.local.get('recent');
    delete recent[id];
    await save({ channels, recent });
  });
}

function setWord(word, keep) {
  return serialized(async () => {
    const { words = [] } = await chrome.storage.local.get('words');
    const others = words.filter((w) => foldText(w) !== foldText(word));
    await save({ words: keep ? [...others, word].slice(-MAX_WORDS) : others });
  });
}

// Adds a backup to what is here. If both know a channel, the newer choice wins.
function restore(backup) {
  return serialized(async () => {
    const { channels = {}, words = [], recent = {} } = await chrome.storage.local.get(['channels', 'words', 'recent']);
    for (const [id, c] of Object.entries(backup.channels)) {
      if (!channels[id] || channels[id].at < c.at) channels[id] = c;
      delete recent[id];
    }
    const known = new Set(words.map(foldText));
    const added = backup.words.filter((w) => !known.has(foldText(w)));
    await save({ channels, recent, words: [...words, ...added].slice(0, MAX_WORDS) });
    await chrome.storage.sync.set(backup.settings);
  });
}

// ---------- Upgrading ----------

// Versions before 2.3 could send channels to AiSList, from a worker called background.js. Do not
// use that name again: after a manual update the browser can keep running its saved copy.
// This clears the old switch, name, queue and history, which nothing reads any more. Your blocks
// are kept.
// Runs whenever this worker starts: browsers do not always announce an update, and another
// device can sync the old switch back.
chrome.storage.sync.remove(['autoReport', 'username']).catch(() => {});
serialized(() => chrome.storage.local.remove(['outbox', 'reports'])).catch(() => {});

// ---------- Counting ----------

const KINDS = ['ai', 'community', 'mine', 'words', 'shorts'];

// Each video counts once a day, however often YouTube shows it.
function count(items) {
  return serialized(async () => {
    let { stats, seen, recent = {} } = await chrome.storage.local.get(['stats', 'seen', 'recent']);
    const today = dayKey();
    stats ??= { total: {}, days: {} };
    if (seen?.day !== today) seen = { day: today, ids: {} };
    const day = (stats.days[today] ??= {});
    for (const { id, kind, title, channel, word } of items) {
      if (seen.ids[id] || !KINDS.includes(kind)) continue;
      seen.ids[id] = 1;
      day[kind] = (day[kind] || 0) + 1;
      stats.total[kind] = (stats.total[kind] || 0) + 1;
      // For the "Recently hidden" list. Your own blocks are already listed separately.
      if (channel && kind !== 'mine') {
        recent[channel.id] = { name: channel.name, handle: channel.handle, title, kind, word, n: (recent[channel.id]?.n || 0) + 1, at: Date.now() };
      }
    }
    for (const key of Object.keys(stats.days)) if (key < dayKey(30)) delete stats.days[key];
    const newest = Object.entries(recent).sort((a, b) => b[1].at - a[1].at).slice(0, 40);
    await save({ stats, seen, recent: Object.fromEntries(newest) });
    showBadge(stats);
    if (await chrome.storage.local.getBytesInUse(null) > TIDY_ABOVE) await tidy();
  });
}

// Today's slop on the toolbar icon.
function showBadge(stats) {
  const n = slopIn(stats?.days[dayKey()]);
  chrome.action.setBadgeText({ text: !n ? '' : n < 1000 ? String(n) : `${Math.floor(n / 1000)}k` });
  chrome.action.setBadgeBackgroundColor({ color: '#171A0E' });
  chrome.action.setBadgeTextColor({ color: '#C4EE4C' });
}
chrome.storage.local.get('stats').then(({ stats }) => showBadge(stats));

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'listed') {
    getList().then((l) => reply(l.ids.has(msg.id)), () => reply(false));
  } else if (msg.type === 'setChannel') {
    setChannel(msg.channel, msg.state).then(() => reply(true), () => reply(false));
  } else if (msg.type === 'setWord') {
    setWord(msg.word, msg.keep).then(() => reply(true), () => reply(false));
  } else if (msg.type === 'restore') {
    restore(msg.backup).then(() => reply(true), () => reply(false));
  } else if (msg.type === 'count') {
    count(msg.items).then(() => reply(true), () => reply(false));
  } else return false;
  return true;
});

chrome.runtime.onInstalled.addListener(() => { getList(); });
chrome.runtime.onStartup.addListener(() => {}); // wakes this up, so the badge shows from the start
