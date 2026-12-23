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

function setChannel({ id, name, handle, video }, state) {
  return serialized(async () => {
    const { channels = {} } = await chrome.storage.local.get('channels');
    if (state) channels[id] = { name, handle, video, state, at: Date.now() };
    else delete channels[id];
    const { recent = {} } = await chrome.storage.local.get('recent');
    delete recent[id];
    await save({ channels, recent });
  });
}

// ---------- Sending channels to the community list ----------

const REPORT_URL = 'https://api.aisloplist.com';
const UNDO_WINDOW = 10000;
const sending = new Map(); // channel id -> Promise

function saveReport(id, report) {
  return serialized(async () => {
    const { reports = {} } = await chrome.storage.local.get('reports');
    reports[id] = { ...report, at: Date.now() };
    await save({ reports });
  });
}

async function sendReport({ id, handle, video }) {
  const { reports = {} } = await chrome.storage.local.get('reports');
  if (reports[id]?.ok) return reports[id];
  if ((await getList()).ids.has(id)) return { ok: true, message: 'Already on the list' };
  if (!handle || !video) return { ok: false, message: 'This channel has no @handle, so it needs the form' };
  const { username } = await chrome.storage.sync.get({ username: '' });
  let res;
  try {
    res = await fetch(REPORT_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_handle: handle,
        video_url: `https://www.youtube.com/watch?v=${video}`,
        username: username.trim() || 'Anonymous',
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { ok: false, message: 'Could not reach the community list' };
  }
  if (res.ok) return { ok: true, message: 'Sent for review' };
  if (res.status === 409) return { ok: true, message: 'Already reported' };
  const reason = {
    403: 'The community list refused this connection',
    429: 'Too many reports right now, try later',
  }[res.status];
  if (reason) return { ok: false, message: reason };
  if (res.status >= 500) return { ok: false, message: 'The community list is offline, try later' };
  const { message } = await res.json().catch(() => ({}));
  return { ok: false, message: String(message || 'The community list rejected this').slice(0, 140) };
}

function report(channel) {
  cancelReport(channel.id);
  if (!sending.has(channel.id)) {
    sending.set(channel.id, sendReport(channel)
      .then(async (result) => { await saveReport(channel.id, result); return result; })
      .finally(() => sending.delete(channel.id)));
  }
  return sending.get(channel.id);
}

// Automatic reports wait in storage until the Undo message has gone, so closing the
// browser in between does not lose them.
function editOutbox(change) {
  return serialized(async () => {
    const { outbox = {} } = await chrome.storage.local.get('outbox');
    const before = JSON.stringify(outbox);
    change(outbox);
    if (JSON.stringify(outbox) !== before) await save({ outbox });
  });
}
async function scheduleReport(channel) {
  await editOutbox((o) => { o[channel.id] = { channel, due: Date.now() + UNDO_WINDOW }; });
  setTimeout(sendDue, UNDO_WINDOW + 50);
}
function cancelReport(id) {
  return editOutbox((o) => { delete o[id]; });
}
async function sendDue() {
  await writes;
  const { outbox = {} } = await chrome.storage.local.get('outbox');
  for (const { channel, due } of Object.values(outbox)) {
    if (due <= Date.now()) await report(channel).catch(() => {});
    else setTimeout(sendDue, due - Date.now() + 50);
  }
}
sendDue();

// ---------- Counting ----------

const KINDS = ['ai', 'community', 'mine', 'shorts'];

function dayKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Each video counts once a day, however often YouTube shows it.
function count(items) {
  return serialized(async () => {
    let { stats, seen, recent = {} } = await chrome.storage.local.get(['stats', 'seen', 'recent']);
    const today = dayKey();
    stats ??= { total: {}, days: {} };
    if (seen?.day !== today) seen = { day: today, ids: {} };
    const day = (stats.days[today] ??= {});
    for (const { id, kind, title, channel } of items) {
      if (seen.ids[id] || !KINDS.includes(kind)) continue;
      seen.ids[id] = 1;
      day[kind] = (day[kind] || 0) + 1;
      stats.total[kind] = (stats.total[kind] || 0) + 1;
      // For the "Recently hidden" list. Your own blocks are already listed separately.
      if (channel && (kind === 'ai' || kind === 'community')) {
        recent[channel.id] = { name: channel.name, handle: channel.handle, video: id, title, kind, n: (recent[channel.id]?.n || 0) + 1, at: Date.now() };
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
  const d = stats?.days[dayKey()] || {};
  const n = (d.ai || 0) + (d.community || 0) + (d.mine || 0);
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
  } else if (msg.type === 'report') {
    report(msg.channel).then(reply, () => reply({ ok: false, message: 'Something went wrong' }));
  } else if (msg.type === 'scheduleReport') {
    scheduleReport(msg.channel).then(() => reply(true), () => reply(false));
  } else if (msg.type === 'cancelReport') {
    cancelReport(msg.id).then(() => reply(true), () => reply(false));
  } else if (msg.type === 'count') {
    count(msg.items).then(() => reply(true), () => reply(false));
  } else return false;
  return true;
});

chrome.runtime.onInstalled.addListener(() => { getList(); });
chrome.runtime.onStartup.addListener(() => {}); // wakes this up so sendDue() runs
