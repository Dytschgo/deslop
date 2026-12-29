importScripts('common.js');

// Keeps your blocked accounts, your words and the counts. Nothing here uses the network.

// One write at a time, so two tabs cannot overwrite each other's choices.
let writes = Promise.resolve();
function serialized(work) {
  const write = writes.then(work);
  writes = write.catch(() => {});
  return write;
}

function setAccount({ id, user }, state) {
  return serialized(async () => {
    const { accounts = {}, recent = {} } = await chrome.storage.local.get(['accounts', 'recent']);
    if (state) accounts[id] = { user, state, at: Date.now() };
    else delete accounts[id];
    delete recent[id];
    await chrome.storage.local.set({ accounts, recent });
  });
}

function setWord(word, keep) {
  return serialized(async () => {
    const { words = [] } = await chrome.storage.local.get('words');
    const others = words.filter((w) => foldText(w) !== foldText(word));
    await chrome.storage.local.set({ words: keep ? [...others, word].slice(-MAX_WORDS) : others });
  });
}

// ---------- Counting ----------

const KINDS = ['ai', 'mine', 'words', 'reels'];

// Each post counts once a day, however often Instagram shows it.
function count(items) {
  return serialized(async () => {
    let { stats, seen, recent = {} } = await chrome.storage.local.get(['stats', 'seen', 'recent']);
    const today = dayKey();
    stats ??= { total: {}, days: {} };
    if (seen?.day !== today) seen = { day: today, ids: {} };
    const day = (stats.days[today] ??= {});
    for (const { id, kind, account, user, word } of items) {
      if (seen.ids[id] || !KINDS.includes(kind)) continue;
      seen.ids[id] = 1;
      day[kind] = (day[kind] || 0) + 1;
      stats.total[kind] = (stats.total[kind] || 0) + 1;
      // For the "Recently hidden" list. Your own blocks are already listed separately.
      if (kind === 'ai' || kind === 'words') {
        recent[account] = { user, kind, word, n: (recent[account]?.n || 0) + 1, at: Date.now() };
      }
    }
    for (const key of Object.keys(stats.days)) if (key < dayKey(30)) delete stats.days[key];
    const newest = Object.entries(recent).sort((a, b) => b[1].at - a[1].at).slice(0, 40);
    await chrome.storage.local.set({ stats, seen, recent: Object.fromEntries(newest) });
    showBadge(stats);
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
  const work = {
    setAccount: () => setAccount(msg.account, msg.state),
    setWord: () => setWord(msg.word, msg.keep),
    count: () => count(msg.items),
  }[msg.type];
  if (!work) return false;
  work().then(() => reply(true), () => reply(false));
  return true;
});

chrome.runtime.onStartup.addListener(() => {}); // wakes this up, so the badge shows from the start
