// Works out whether you are subscribed to a channel, using your own signed-in YouTube
// pages. Only called for channels that are about to be hidden. The answers stay in
// this browser.

const SUBS_REFRESH = 3600000;
const SUB_CHECK_TTL = 86400000;

async function readPage(path) {
  const res = await fetch(path, { credentials: 'same-origin', redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (!res.ok) return null; // signed out: YouTube redirects to the login page
  const m = (await res.text()).match(/var ytInitialData = (\{.*?\});<\/script>/s);
  return m ? JSON.parse(m[1]) : null;
}

function collect(node, key, out = []) {
  if (node && typeof node === 'object') {
    for (const k in node) {
      if (k === key) out.push(node[k]);
      else collect(node[k], key, out);
    }
  }
  return out;
}

// The list as last read, for skipping work without asking YouTube. content.js keeps it current.
let knownSubs = new Set();
function rememberSubscriptions(subs) {
  knownSubs = new Set(subs && Date.now() - subs.at < SUBS_REFRESH ? subs.ids : []);
}

let subsPromise;
function getSubscriptions() {
  return (subsPromise ??= (async () => {
    const { subs } = await chrome.storage.local.get('subs');
    if (subs && Date.now() - subs.at < SUBS_REFRESH) return subs;
    const data = await readPage('/feed/channels').catch(() => null);
    if (!data) return { ids: [], complete: true, at: 0 };
    const fresh = {
      ids: collect(data.contents, 'channelRenderer').map((c) => c.channelId).filter(Boolean),
      // Long lists are cut off after the first page; the rest are checked one by one.
      complete: !collect(data.contents, 'continuationItemRenderer').length,
      at: Date.now(),
    };
    // Nothing recognised: do not trust it as "no subscriptions".
    if (!fresh.ids.length) fresh.complete = false;
    await chrome.storage.local.set({ subs: fresh });
    return fresh;
  })());
}

let lastCheck = Promise.resolve();
const subChecks = new Map();
async function isSubscribed(channelId, videoId) {
  const subs = await getSubscriptions();
  if (subs.ids.includes(channelId)) return true;
  if (subs.complete) return false;
  if (!subChecks.has(channelId)) {
    // One at a time: these are full pages.
    const check = lastCheck.then(async () => {
      const key = 's:' + channelId;
      const hit = (await chrome.storage.local.get(key))[key];
      if (hit && Date.now() - hit.at < SUB_CHECK_TTL) return hit.subscribed;
      const data = await readPage('/watch?v=' + videoId);
      const button = collect(data?.contents, 'subscribeButtonRenderer').find((b) => b.channelId === channelId);
      if (!button) return false;
      const subscribed = button.subscribed === true;
      await chrome.storage.local.set({ [key]: { subscribed, at: Date.now() } });
      return subscribed;
    }).catch(() => false);
    lastCheck = check;
    subChecks.set(channelId, check);
  }
  return subChecks.get(channelId);
}

// Call after the user clicks Subscribe or Unsubscribe.
async function forgetSubscriptions() {
  const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('s:'));
  await chrome.storage.local.remove(['subs', ...keys]);
  subsPromise = undefined;
  subChecks.clear();
}
