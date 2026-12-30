const box = (k) => document.getElementById(k);
const num = (n) => (n || 0).toLocaleString();

translatePage();

// ---------- Settings ----------

box('age').append(...AGES.map((days) => new Option(say('age' + days), days)));

chrome.storage.sync.get(DEFAULTS).then((settings) => {
  const syncSub = () => {
    const ask = box('ask').checked;
    box('light').disabled = !box('ai').checked || !ask;
    for (const k of ['ai', 'age']) box(k + '-note').textContent = say(ask ? k + 'Note' : 'needsAsk');
  };
  for (const k in DEFAULTS) {
    const el = box(k);
    const key = typeof DEFAULTS[k] === 'number' ? 'value' : 'checked';
    el[key] = settings[k];
    el.addEventListener('change', () => {
      chrome.storage.sync.set({ [k]: key === 'value' ? Number(el.value) : el.checked });
      syncSub();
    });
  }
  syncSub();
});

box('form').href = REPORT_FORM;

// ---------- Counts ----------

function renderStats({ total = {}, days = {} } = {}) {
  const all = slopIn(total);
  const week = Array.from({ length: 7 }, (_, i) => slopIn(days[dayKey(i)])).reduce((a, b) => a + b);
  box('total').textContent = num(all);
  box('caption').textContent = sayCount('caption', all);
  box('recent').textContent = all ? say('recent', num(slopIn(days[dayKey()])), num(week)) : say('start');
  for (const k of ['shorts', 'ai', 'community']) box('n-' + k).textContent = total[k] ? num(total[k]) : '';
}

// ---------- Your channels ----------

function button(label, run) {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', run);
  return b;
}

function row([id, c]) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const name = document.createElement('strong');
  const note = document.createElement('small');
  name.textContent = name.title = c.name || c.handle || id;
  note.textContent = say(c.state === 'allow' ? 'always' : 'blockedForYou');
  text.append(name, note);
  li.append(text, button(say(c.state === 'allow' ? 'remove' : 'unblock'), () =>
    chrome.runtime.sendMessage({ type: 'setChannel', channel: { id } })));
  return li;
}

function hiddenRow([id, c]) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const name = document.createElement('strong');
  const note = document.createElement('small');
  name.textContent = name.title = c.name || c.handle || id;
  note.textContent = `${say({ ai: 'byAi', words: 'byWord' }[c.kind] || 'byCommunity', c.word)}, ${sayCount('videos', c.n, num(c.n))}`;
  if (c.title) note.title = c.title;
  text.append(name, note);
  const allow = button(say('allow'), () => chrome.runtime.sendMessage({ type: 'setChannel', state: 'allow', channel: { id, ...c } }));
  allow.title = say('allowHint');
  li.append(text, allow);
  return li;
}

// ---------- Your words ----------

let words = [];
function renderWords() {
  box('words-count').textContent = words.length || '';
  box('words-full').hidden = true;
  box('words').replaceChildren(...words.toReversed().map((word) => {
    const li = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = name.title = word;
    const text = document.createElement('div');
    text.append(name);
    const remove = button(say('remove'), () => chrome.runtime.sendMessage({ type: 'setWord', word, keep: false }));
    remove.setAttribute('aria-label', say('removeWord', word));
    li.append(text, remove);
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
  if (await chrome.runtime.sendMessage({ type: 'setWord', word, keep: true })) box('word').value = '';
});

async function render() {
  const { channels = {}, recent = {}, communityInfo, stats, words: saved = [] } =
    await chrome.storage.local.get(['channels', 'recent', 'communityInfo', 'stats', 'words']);
  words = saved;
  renderWords();
  renderStats(stats);
  if (communityInfo) {
    const today = new Date(communityInfo.updated).toDateString() === new Date().toDateString();
    const count = num(communityInfo.count);
    box('status').textContent = today ? say('listToday', count)
      : say('listDate', count, new Date(communityInfo.updated).toLocaleDateString());
  }
  const mine = Object.entries(channels).sort((a, b) => b[1].at - a[1].at);
  box('mine-count').textContent = mine.length || '';
  box('empty').hidden = mine.length > 0;
  const gone = Object.entries(recent).filter(([id]) => !channels[id]).sort((a, b) => b[1].at - a[1].at);
  box('hidden-count').textContent = gone.length || '';
  box('hidden-empty').hidden = gone.length > 0;
  box('hidden').querySelector('ul').replaceChildren(...gone.map(hiddenRow));
  box('mine').querySelector('ul').replaceChildren(...mine.map(row));
}
render();
chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'local') render(); });
