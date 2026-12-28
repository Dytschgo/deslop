// Draws the last seven days as a picture to share. It only holds counts, no channels or videos.
translatePage();
const box = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString();
const LIME = '#A9D62B', INK = '#12140C', LIGHT = '#F3F6E8', MUTED = '#A9B096', LINE = '#2A2E20';
const LEFT = 84, RIGHT = 996;

function draw(canvas, week) {
  const c = canvas.getContext('2d');
  const sum = (kind) => week.reduce((n, { counts }) => n + (counts[kind] || 0), 0);
  // Shrinks a text until it fits, because translations differ in length.
  const write = (text, x, y, size, { weight = 600, color = LIGHT, width = RIGHT - LEFT, align = 'left' } = {}) => {
    do c.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`; while (c.measureText(text).width > width && size-- > 12);
    c.fillStyle = color; c.textAlign = align;
    c.fillText(text, x, y);
  };
  const bar = (x, y, w, h, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, Math.min(w, h, 16) / 2); c.fill(); };

  c.fillStyle = INK; c.fillRect(0, 0, 1080, 1350);
  // The dripping header from the menu
  c.fillStyle = LIME; c.fillRect(0, 0, 1080, 520);
  c.save(); c.translate(0, 519); c.scale(1080 / 348, 3.1);
  c.fill(new Path2D('M0 0h348v6c-8 0-10 4-10 10a8 8 0 0 1-16 0c0-6-3-9-9-9H214c-8 0-10 4-10 9v7a9 9 0 0 1-18 0v-5c0-7-3-11-10-11h-8c-6 0-8 3-8 7a7 7 0 0 1-14 0c0-4-3-7-8-7H62c-7 0-9 4-9 10v5a8 8 0 0 1-16 0v-6c0-6-3-9-9-9H0Z'));
  c.restore();

  const all = week.reduce((n, { counts }) => n + slopIn(counts), 0);
  write(say('recapHead'), LEFT, 122, 50, { color: INK, weight: 700 });
  write(num(all), LEFT - 8, 372, 260, { color: INK, weight: 800 });
  write(sayCount('caption', all), LEFT, 458, 50, { color: INK });

  // One column per day
  const most = Math.max(...week.map(({ counts }) => slopIn(counts)), 1);
  const gap = 24, w = (RIGHT - LEFT - 6 * gap) / 7;
  week.forEach(({ date, counts }, i) => {
    const n = slopIn(counts), h = Math.max(n / most * 170, 6), x = LEFT + i * (w + gap);
    bar(x, 890 - h, w, h, n ? LIME : LINE);
    if (n) write(num(n), x + w / 2, 890 - h - 14, 28, { align: 'center', width: w });
    write(date.toLocaleDateString(say('lang'), { weekday: 'short' }), x + w / 2, 932, 28, { align: 'center', color: MUTED, width: w, weight: 500 });
  });

  const rows = [['recapAi', 'ai'], ['byCommunity', 'community'], ['recapMine', 'mine'], ['recapWords', 'words'], ['recapShorts', 'shorts']]
    .map(([label, kind]) => [say(label), sum(kind)]).filter(([, n]) => n);
  rows.forEach(([label, n], i) => {
    const y = 1024 + i * 54;
    write(label, LEFT, y, 34, { weight: 500, width: 640 });
    write(num(n), RIGHT, y, 34, { weight: 700, align: 'right', width: 240 });
  });
  c.fillStyle = LINE; c.fillRect(LEFT, 968, RIGHT - LEFT, 2);
  write('Deslop', LEFT, 1304, 34, { color: LIME, weight: 800 });
  write('github.com/Dytschgo/deslop', RIGHT, 1304, 28, { color: MUTED, weight: 500, align: 'right', width: 600 });
  canvas.setAttribute('aria-label', `${say('recapHead')}: ${num(all)} ${sayCount('caption', all)}. ${rows.map((r) => r.join(' ')).join(', ')}`);
  return all + sum('shorts');
}

chrome.storage.local.get('stats').then(({ stats }) => {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    return { date, counts: stats?.days?.[dayKey(6 - i)] || {} };
  });
  const any = draw(box('picture'), week);
  box('recap').hidden = !any;
  box('empty').hidden = !!any;
});

const picture = () => new Promise((done) => { box('picture').toBlob(done, 'image/png'); });
box('save').addEventListener('click', async () => {
  const url = URL.createObjectURL(await picture());
  Object.assign(document.createElement('a'), { href: url, download: `deslop-${dayKey()}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
box('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]);
    box('copied').textContent = say('copied');
  } catch { box('copied').textContent = say('copyFailed'); }
});
