const box = (k) => document.getElementById(k);
const num = (n) => (n || 0).toLocaleString();

// ---------- Settings ----------

chrome.storage.sync.get(DEFAULTS).then((settings) => {
  const syncSub = () => { box('light').disabled = !box('ai').checked; };
  for (const k in DEFAULTS) {
    const el = box(k);
    const prop = typeof DEFAULTS[k] === 'boolean' ? 'checked' : 'value';
    el[prop] = settings[k];
    // Text saves while typing, because closing the popup skips the change event.
    el.addEventListener(prop === 'checked' ? 'change' : 'input', () => {
      chrome.storage.sync.set({ [k]: el[prop] });
      syncSub();
    });
  }
  syncSub();
});

// ---------- Counts ----------

const slop = (c = {}) => (c.ai || 0) + (c.community || 0) + (c.mine || 0);

function lastDays(n) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

function renderStats({ total = {}, days = {} } = {}) {
  const all = slop(total);
  const [today] = lastDays(1);
  const week = lastDays(7).reduce((sum, d) => sum + slop(days[d]), 0);
  box('total').textContent = num(all);
  box('caption').textContent = all === 1 ? 'slop video blocked' : 'slop videos blocked';
  box('recent').textContent = all ? `${num(slop(days[today]))} today, ${num(week)} this week` : 'Open YouTube to start';
  for (const k of ['shorts', 'ai', 'community']) box('n-' + k).textContent = total[k] ? num(total[k]) : '';
}

// ---------- Your channels ----------

const busy = new Set();

function button(label, run) {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', run);
  return b;
}

async function send(channel) {
  busy.add(channel.id);
  await render();
  await chrome.runtime.sendMessage({ type: 'report', channel }).catch(() => {});
  busy.delete(channel.id);
  await render();
}

function row([id, c], report) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const name = document.createElement('strong');
  const note = document.createElement('small');
  name.textContent = name.title = c.name || c.handle || id;
  text.append(name, note);
  li.append(text);
  if (c.state === 'allow') {
    note.textContent = 'Always shown';
  } else {
    note.textContent = busy.has(id) ? 'Sending…' : report?.message || 'Blocked for you';
    note.className = report && !report.ok && !busy.has(id) ? 'bad' : '';
    if (report && !report.ok) {
      const form = document.createElement('a');
      form.textContent = 'Form';
      form.target = '_blank';
      form.href = reportUrl({ id, ...c });
      li.append(form);
    }
    if (!report?.ok) {
      const b = button(report ? 'Retry' : 'Send', () => send({ id, ...c }));
      b.title = 'Send to the community list';
      b.disabled = busy.has(id);
      li.append(b);
    }
  }
  li.append(button(c.state === 'allow' ? 'Remove' : 'Unblock', () => {
    chrome.runtime.sendMessage({ type: 'cancelReport', id });
    chrome.runtime.sendMessage({ type: 'setChannel', channel: { id } });
  }));
  return li;
}

function hiddenRow([id, c]) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const name = document.createElement('strong');
  const note = document.createElement('small');
  name.textContent = name.title = c.name || c.handle || id;
  note.textContent = `${c.kind === 'ai' ? 'Labelled by YouTube' : 'Community list'}, ${c.n} ${c.n === 1 ? 'video' : 'videos'}`;
  if (c.title) note.title = c.title;
  text.append(name, note);
  const allow = button('Allow', () => chrome.runtime.sendMessage({ type: 'setChannel', state: 'allow', channel: { id, ...c } }));
  allow.title = 'Always show this channel';
  li.append(text, allow);
  return li;
}

async function render() {
  const { channels = {}, reports = {}, recent = {}, communityInfo, stats } =
    await chrome.storage.local.get(['channels', 'reports', 'recent', 'communityInfo', 'stats']);
  renderStats(stats);
  if (communityInfo) {
    const today = new Date(communityInfo.updated).toDateString() === new Date().toDateString();
    box('status').textContent = `${num(communityInfo.count)} channels, updated ${
      today ? 'today' : new Date(communityInfo.updated).toLocaleDateString()}`;
  }
  const mine = Object.entries(channels).sort((a, b) => b[1].at - a[1].at);
  box('mine-count').textContent = mine.length || '';
  box('empty').hidden = mine.length > 0;
  const gone = Object.entries(recent).filter(([id]) => !channels[id]).sort((a, b) => b[1].at - a[1].at);
  box('hidden-count').textContent = gone.length || '';
  box('hidden-empty').hidden = gone.length > 0;
  box('hidden').querySelector('ul').replaceChildren(...gone.map(hiddenRow));
  box('mine').querySelector('ul').replaceChildren(...mine.map((entry) => row(entry, reports[entry[0]])));
}
render();
chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'local') render(); });
