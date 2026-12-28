// Page screenshots for the README: the real extension at work on a mock feed.
// Every video and channel here is invented, so nobody real is shown as slop.
import fs from 'node:fs';
import { start, until, sleep } from './harness.mjs';

const channel = (name) => ({ id: 'UC' + name.replace(/\W/g, '').padEnd(22, '0').slice(0, 22), name, handle: '@' + name.replace(/\W/g, '') });
// [title, channel, length, colours, drawing, why it gets hidden]
const VIDEOS = [
  ['Restoring a rusty 1960s hand plane', 'Bench & Chisel', '18:42', '#8a5a3c #e9c08f', 'M40 120h170l30-34h40v34h20v16H40z'],
  ['10 Ancient Secrets They Hid From You', 'Dusty History Tales', '31:07', '#5b2a86 #f0a24b', 'M60 140 160 40l100 100z', 'Community list'],
  ['Rain on a tin roof, 10 hours', 'Endless Sleep Rain', '10:00:00', '#12355b #57a0c9', 'M70 40l-14 40M130 60l-14 40M190 36l-14 40M250 64l-14 40M100 110l-10 28M220 112l-10 28', 'AI label'],
  ['Night train across Norway, full ride', 'Slow Rails', '1:12:30', '#1d4d4f #9fd3b6', 'M40 130h240M70 60h170a20 20 0 0 1 20 20v36H70z'],
  ['Lion Raises Baby Elephant, Emotional', 'Wild Heart Stories', '12:15', '#a3341f #ffc65c', 'M160 40a50 50 0 1 0 .1 0zM110 150h100', 'AI label'],
  ['How a sourdough starter really works', 'Crumb Lab', '14:03', '#6b4d1e #f3dca0', 'M80 120c0-60 160-60 160 0zM70 134h180'],
  ['This Billionaire Habit Changes Everything', 'Mindset Vault 24', '8:59', '#0f3d2e #c9e265', 'M60 140l60-50 40 26 90-76', 'Community list'],
  ['Tiny synth from an old calculator', 'Solder Club', '22:48', '#2b2f77 #c0b7ff', 'M80 50h160v90H80zM100 70h120M100 96h20M140 96h20M180 96h20M100 120h20M140 120h20M180 120h20'],
].map(([title, name, length, colours, path, why], i) => ({ id: ('demo' + i).padEnd(11, '_'), title, channel: channel(name), length, colours: colours.split(' '), path, why }));
const SHORTS = ['Wait for it', 'POV: you blink', 'Part 47', 'Nobody expected this', 'Satisfying loop', 'Top 3 facts'];

const art = ({ colours: [a, b], path }) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice"><rect width="320" height="180" fill="${a}"/>
<path d="${path}" fill="none" stroke="${b}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const page = (url) => `<!doctype html><meta charset="utf-8"><title>Mock feed</title><style>
*{box-sizing:border-box}body{margin:0;padding:24px;background:#0f0f0f;color:#f1f1f1;font:14px/20px "Segoe UI",system-ui,sans-serif}
a{color:inherit;text-decoration:none}#list{display:grid;grid-template-columns:repeat(4,1fr);gap:24px 16px}
ytd-rich-item-renderer,ytd-thumbnail{display:block;position:relative}ytd-thumbnail svg{display:block;width:100%;border-radius:12px}
.len{position:absolute;right:8px;bottom:8px;padding:0 5px;border-radius:4px;background:#000c;font-size:12px}
h3{margin:10px 0 2px;font-size:15px;line-height:20px;font-weight:600}.by{color:#aaa}
.why{position:absolute;left:8px;bottom:8px;padding:2px 9px;border-radius:12px;background:#ff5a4f;color:#1b0300;font-weight:600;font-size:13px}
ytd-rich-shelf-renderer{display:block;margin-top:26px}h2{margin:0 0 12px;font-size:19px}h2 .why{position:static;margin-left:8px;vertical-align:2px}
.row{display:grid;grid-template-columns:repeat(6,1fr);gap:12px}ytm-shorts-lockup-view-model{display:block}
.tall{height:210px;border-radius:12px;padding:12px;display:flex;align-items:end;font-weight:600}</style>
<div id="list">${VIDEOS.map((v) => `<ytd-rich-item-renderer id="${v.id}"><ytd-thumbnail><a href="/watch?v=${v.id}">${art(v)}</a><span class="len">${v.length}</span>
${url.searchParams.has('why') && v.why ? `<span class="why">${v.why}</span>` : ''}</ytd-thumbnail><h3><a href="/watch?v=${v.id}">${v.title}</a></h3><div class="by">${v.channel.name.replace('&', '&amp;')}</div></ytd-rich-item-renderer>`).join('')}</div>
<ytd-rich-shelf-renderer is-shorts><h2>Shorts${url.searchParams.has('why') ? '<span class="why">All Shorts</span>' : ''}</h2><div class="row">${SHORTS.map((s, i) => `<ytm-shorts-lockup-view-model><a href="/shorts/${('short' + i).padEnd(11, '_')}">
<div class="tall" style="background:linear-gradient(${i * 50}deg,hsl(${i * 57} 45% 30%),hsl(${i * 57 + 60} 55% 45%))">${s}</div></a></ytm-shorts-lockup-view-model>`).join('')}</div></ytd-rich-shelf-renderer>`;

const world = {
  page,
  videos: Object.fromEntries(VIDEOS.map((v) => [v.id, { level: v.why === 'AI label' ? 2 : 0, channel: v.channel }])),
  listed: VIDEOS.filter((v) => v.why === 'Community list').map((v) => v.channel.id),
};
const t = await start();
try {
  const shoot = async (name, clip) => fs.writeFileSync(new URL(`../screenshots/${name}.png`, import.meta.url),
    Buffer.from((await t.page.cmd('Page.captureScreenshot', clip ? { clip: { ...clip, scale: 1 } } : {})).data, 'base64'));
  const size = (height) => t.page.cmd('Emulation.setDeviceMetricsOverride', { width: 1200, height, deviceScaleFactor: 1.5, mobile: false });
  const must = (value, what) => { if (!value) throw new Error(what); return value; };
  await t.reset(world);

  await t.popup.run(() => chrome.storage.sync.set({ shorts: false, ai: false, community: false }));
  await size(840);
  await t.open('/?why');
  await sleep(1600);
  for (const v of VIDEOS) must(await t.visible(v.id), 'missing before: ' + v.title);
  await shoot('feed-before', { x: 0, y: 0, width: 1200, height: 776 });

  await t.popup.run(() => chrome.storage.sync.clear());
  await t.open('/');
  for (const v of VIDEOS) if (v.why) must(await t.hidden(v.id), 'not hidden: ' + v.title);
  await sleep(1400);
  for (const v of VIDEOS) if (!v.why) must(await t.visible(v.id), 'wrongly hidden: ' + v.title);
  await shoot('feed-after', { x: 0, y: 0, width: 1200, height: 250 });

  await t.popup.run(() => chrome.storage.sync.set({ dim: true }));
  await t.open('/');
  await sleep(1600);
  await shoot('feed-dimmed', { x: 0, y: 0, width: 1200, height: 520 });
  await t.popup.run(() => chrome.storage.sync.clear());

  // Blocking by hand, on a channel nobody has listed yet. With the other filters off there is still something to block.
  await t.popup.run(() => chrome.storage.sync.set({ ai: false, community: false }));
  await size(560);
  await t.open('/');
  await sleep(1600);
  const move = (x, y) => t.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const box = await t.page.run((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.left, y: r.top }; }, VIDEOS[2].id);
  await move(box.x + 150, box.y + 80);
  const b = must(await until(() => t.page.run(() => { const r = document.querySelector('.yd-mark')?.getBoundingClientRect(); return r && { x: r.left + 30, y: r.top + 14 }; })), 'no Block slop button');
  await move(b.x, b.y);
  await sleep(200);
  await shoot('block-button', { x: 0, y: 0, width: 1200, height: 280 });
  for (const type of ['mousePressed', 'mouseReleased']) await t.page.cmd('Input.dispatchMouseEvent', { type, ...b, button: 'left', clickCount: 1 });
  must(await until(() => t.page.run(() => /Blocked/.test(document.querySelector('.yd-toast')?.innerText || ''))), 'no message');
  must(await t.hidden(VIDEOS[2].id), 'not blocked');
  await sleep(300);
  await shoot('block-undo');
} finally { await t.stop(); }
