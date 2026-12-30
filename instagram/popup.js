const box = (k) => document.getElementById(k);
const num = (n) => (n || 0).toLocaleString();
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => false);

translatePage();

// Both parts of the choice are saved together, so the page never sees one without the other.
const AI = { show: { ai: false, dim: false }, dim: { ai: true, dim: true }, hide: { ai: true, dim: false } };
chrome.storage.sync.get(DEFAULTS).then((settings) => {
  box('ai-' + (!settings.ai ? 'show' : settings.dim ? 'dim' : 'hide')).checked = true;
  for (const k in AI) box('ai-' + k).addEventListener('change', () => chrome.storage.sync.set(AI[k]));
  for (const k of ['reels', 'followed']) {
    box(k).checked = settings[k];
    box(k).addEventListener('change', () => chrome.storage.sync.set({ [k]: box(k).checked }));
  }
});

function renderStats({ total = {}, days = {} } = {}) {
  const all = slopIn(total);
  const week = Array.from({ length: 7 }, (_, i) => slopIn(days[dayKey(i)])).reduce((a, b) => a + b);
  box('total').textContent = num(all);
  box('caption').textContent = sayCount('caption', all);
  box('recent').textContent = all ? say('recent', num(slopIn(days[dayKey()])), num(week)) : say('start');
  for (const k of ['ai', 'reels']) box('n-' + k).textContent = total[k] ? num(total[k]) : '';
}

// One line in a list: a name, a note under it, and a button.
function line(name, note, label, run) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = strong.title = name;
  text.append(strong);
  if (note) text.append(Object.assign(document.createElement('small'), { textContent: note }));
  const button = Object.assign(document.createElement('button'), { textContent: label });
  button.addEventListener('click', run);
  li.append(text, button);
  return li;
}

let words = [];
function renderWords() {
  box('words-count').textContent = words.length || '';
  box('words-full').hidden = true;
  box('words').replaceChildren(...words.toReversed().map((word) => {
    const li = line(word, '', say('remove'), () => send({ type: 'setWord', word, keep: false }));
    li.querySelector('button').setAttribute('aria-label', say('removeWord', word));
    return li;
  }));
}
box('add-word').addEventListener('submit', async (e) => {
  e.preventDefault();
  const word = cleanWord(box('word').value);
  // Without a letter or a number it would match far too much.
  if (!/[\p{L}\p{N}]/u.test(word)) return;
  if (words.length >= MAX_WORDS) {
    box('words-full').textContent = say('wordsFull', MAX_WORDS);
    box('words-full').hidden = false;
    return;
  }
  if (await send({ type: 'setWord', word, keep: true })) box('word').value = '';
});

const newestFirst = (a, b) => b[1].at - a[1].at;
async function render() {
  const { accounts = {}, recent = {}, stats, words: saved = [] } = await chrome.storage.local.get(['accounts', 'recent', 'stats', 'words']);
  words = saved;
  renderWords();
  renderStats(stats);
  const gone = Object.entries(recent).filter(([id]) => !accounts[id]).sort(newestFirst);
  box('hidden-count').textContent = gone.length || '';
  box('hidden-empty').hidden = gone.length > 0;
  box('hidden').querySelector('ul').replaceChildren(...gone.map(([id, a]) => {
    const why = `${a.kind === 'words' ? say('byWord', a.word) : say('byAi')}, ${sayCount('posts', a.n, num(a.n))}`;
    const li = line('@' + a.user, why, say('allow'), () => send({ type: 'setAccount', state: 'allow', account: { id, user: a.user } }));
    li.querySelector('button').title = say('allowHint');
    return li;
  }));
  const mine = Object.entries(accounts).sort(newestFirst);
  box('mine-count').textContent = mine.length || '';
  box('empty').hidden = mine.length > 0;
  box('mine').querySelector('ul').replaceChildren(...mine.map(([id, a]) => {
    const allowed = a.state === 'allow';
    return line('@' + a.user, say(allowed ? 'always' : 'blockedForYou'), say(allowed ? 'remove' : 'unblock'), () => send({ type: 'setAccount', account: { id } }));
  }));
}
render();
chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'local') render(); });
