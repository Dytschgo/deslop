// Saves your choices to a file and reads them back. Works in its own tab, because a file
// dialog can close the toolbar menu.
translatePage();
const box = (id) => document.getElementById(id);
const MAX_SIZE = 5e6;

async function collectBackup() {
  const { channels = {}, words = [] } = await chrome.storage.local.get(['channels', 'words']);
  const mine = Object.entries(channels).map(([id, { name, handle, state, at }]) => [id, { name, handle, state, at }]);
  return { deslop: 1, saved: new Date().toISOString(), settings: await chrome.storage.sync.get(DEFAULTS), channels: Object.fromEntries(mine), words };
}

// The file may be damaged or edited, so only take what Deslop knows. Returns null if it is no backup.
function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (data?.deslop !== 1 || typeof data.channels !== 'object' || !data.channels || !Array.isArray(data.words)) return null;
  const short = (s) => (typeof s === 'string' ? s.slice(0, 200) : '');
  const channels = {};
  for (const [id, c] of Object.entries(data.channels)) {
    if (!/^UC[\w-]{22}$/.test(id) || !['block', 'allow'].includes(c?.state)) continue;
    channels[id] = { name: short(c.name), handle: short(c.handle), state: c.state, at: Math.min(Number(c.at) || 0, Date.now()) };
  }
  const words = data.words.filter((w) => typeof w === 'string').map(cleanWord).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, MAX_WORDS);
  const settings = {};
  for (const k in DEFAULTS) {
    const value = data.settings?.[k];
    if (k === 'age' ? AGES.includes(value) : typeof value === 'boolean') settings[k] = value;
  }
  return { channels, words, settings };
}

async function showContents() {
  const { channels, words } = await collectBackup();
  box('contents').textContent = say('saveNote', Object.keys(channels).length, words.length);
}
showContents();
chrome.storage.onChanged.addListener(showContents);

box('save').addEventListener('click', async () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await collectBackup(), null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `deslop-backup-${dayKey()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});

box('choose').addEventListener('click', () => box('file').click());
box('file').addEventListener('change', async () => {
  const [file] = box('file').files;
  if (!file) return;
  const backup = file.size < MAX_SIZE ? readBackup(await file.text()) : null;
  box('file').value = ''; // so the same file can be chosen again
  if (!backup) box('result').textContent = say('notBackup');
  else if (!await chrome.runtime.sendMessage({ type: 'restore', backup })) box('result').textContent = say('saveFailed');
  else box('result').textContent = say('restored', Object.keys(backup.channels).length, backup.words.length);
});
