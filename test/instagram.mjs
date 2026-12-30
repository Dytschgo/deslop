// The offline suite for Deslop for Instagram. `node test/instagram.mjs [folder] [part of a test name]`.
// The page and data shapes copy what instagram.com sent in December 2026, with invented posts.
import fs from 'node:fs';
import path from 'node:path';
import { start, until, sleep } from './harness.mjs';

export const EXT = path.resolve(import.meta.dirname, '../instagram');
const SITE = 'www.instagram.com';

// ---------- Invented posts ----------

const AI_LABEL = { gen_ai_detection_method: 'SELF_DISCLOSURE_FLOW', attribution_label_text: 'AI content', is_self_disclosed: true };
const user = (n, extra) => ({ pk: String(1000 + n), id: String(1000 + n), username: 'maker_' + n, friendship_status: { following: false },
  aigm_account_label_info: { is_enabled: false }, ...extra });
const post = (n, extra) => ({ pk: String(4000000000000000000n + BigInt(n)), code: 'Code_' + String(n).padStart(6, '0'), product_type: 'feed',
  ai_label_info: null, caption: { text: 'A quiet morning ' + n }, user: user(n), ...extra });

export const P = {
  plain: post(1),
  ai: post(2, { ai_label_info: AI_LABEL }),
  aiAccount: post(3, { user: user(3, { aigm_account_label_info: { is_enabled: true, attribution_label_text: 'AI-generated profile' } }) }),
  followedAi: post(4, { ai_label_info: AI_LABEL, user: user(4, { friendship_status: { following: true } }) }),
  reel: post(5, { product_type: 'clips' }),
  word: post(6, { caption: { text: 'How this dog became a Billionaire!' } }),
  second: post(7, { user: user(1) }), // same account as plain
  notAi: post(8, { ai_label_info: { gen_ai_detection_method: 'NONE' } }),
  aiReel: post(9, { product_type: 'clips', ai_label_info: AI_LABEL }),
  followedReel: post(10, { product_type: 'clips', user: user(10, { friendship_status: { following: true } }) }),
  followedWord: post(11, { caption: { text: 'billionaire habits' }, user: user(11, { friendship_status: { following: true } }) }),
};
const idOf = Object.fromEntries(Object.entries(P).map(([k, p]) => [p.code, k]));

// ---------- Instagram's page, in outline ----------

const img = '<img alt="" style="width:300px;height:200px;display:block" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22200%22%3E%3Crect width=%22300%22 height=%22200%22 fill=%22teal%22/%3E%3C/svg%3E">';
const article = (p, caption = '') => `<article id="${idOf[p.code]}"><div><a href="/${p.user.username}/">${p.user.username}</a>${img}<span>${caption}</span><a href="/p/${p.code}/">2 h</a></div></article>`;
const tile = (p, at = '') => `<div id="${idOf[p.code]}"><div style="overflow:hidden;height:150px"><a href="${at}/${p.product_type === 'clips' && at ? 'reel' : 'p'}/${p.code}/">${img}</a></div></div>`;
const inline = (posts) => `<script type="application/json">${JSON.stringify({ require: [[{ __bbox: { result: { data: { feed: { edges: posts.map((media) => ({ node: { media } })) } } } } }]] })}</script>`;
const shell = (main, posts = []) => `<!doctype html><meta charset="utf-8"><title>t</title><style>body{margin:0 0 0 200px}article,main{width:900px}</style>
${inline(posts)}<div><span><a id="nav" href="/reels/">Reels</a></span></div><main role="main">${main}</main>`;
// Asks for more posts the way Instagram does, and draws them as soon as they arrive.
const later = (url, html) => `<div id="more"></div><script>
  const x = new XMLHttpRequest(); x.open('POST', '${url}');
  x.onload = () => { document.getElementById('more').innerHTML = ${JSON.stringify(html)}; }; x.send('');
</script>`;

const all = Object.values(P);
function answer(host, url) {
  if (host !== SITE) return [404, 'text/plain', ''];
  const data = (posts) => [200, 'application/json', JSON.stringify({ sectional_items: posts.map((media) => ({ layout_content: { medias: [{ media }] } })) })];
  if (url.pathname === '/api/v1/all') return data(all);
  if (url.pathname === '/api/v1/lines') return [200, 'text/plain', all.map((media) => JSON.stringify({ media })).join('\n')];
  // Explore leaves the label out when there is none.
  if (url.pathname === '/api/v1/again') return data(all.map(({ ai_label_info, ...p }) => (p.code === P.ai.code ? p : { ...p, ai_label_info })));
  const pages = {
    '/': () => shell(all.map((p) => article(p)).join(''), all),
    '/explore/': () => shell(later('/api/v1/all', `<div style="display:grid;grid-template-columns:repeat(3,1fr)">${all.map((p) => tile(p)).join('')}</div>`)),
    '/explore/lines/': () => shell(later('/api/v1/lines', all.map((p) => tile(p)).join('') + '<i></i>')),
    '/explore/again/': () => shell(later('/api/v1/again', `<div>${all.map((p) => tile(p)).join('')}</div>`), all),
    '/maker_2/': () => shell(`<div>${all.map((p) => tile(p, '/' + p.user.username)).join('')}</div>`, all),
    '/reels/': () => shell(`<div id="box" style="height:600px;overflow-y:auto;scroll-snap-type:y mandatory">${[P.plain, P.aiReel, P.reel].map((p) =>
      `<div id="${idOf[p.code]}" style="height:600px;scroll-snap-align:start"><div><div data-ig-clips-video-overlay="${p.pk}" style="margin-left:250px;width:300px">${img}</div></div></div>`).join('')}</div>`, all),
  };
  return [200, 'text/html', (pages[url.pathname] || pages['/'])()];
}

// ---------- Tests ----------

const set = (t, values) => t.popup.run((v) => chrome.storage.sync.set(v), values);
const toast = (t) => t.page.run(() => document.querySelector('.di-toast')?.innerText || '');
const mouse = (t, type, x, y, extra) => t.page.cmd('Input.dispatchMouseEvent', { type, x, y, ...extra });
const send = (t, msg) => t.popup.run((m) => chrome.runtime.sendMessage(m), msg);
async function settled(t) { await until(() => t.page.run(() => document.documentElement.hasAttribute('data-di-on'))); await sleep(350); }
async function shown(t) {
  return t.page.run((ids) => ids.filter((id) => document.getElementById(id)?.getClientRects().length), Object.keys(P));
}
const same = (a, b) => a.length === b.length && b.every((x) => a.includes(x));
async function button(t, id) {
  await t.page.run((i) => document.getElementById(i).scrollIntoView({ block: 'center' }), id);
  await sleep(150);
  await mouse(t, 'mouseMoved', 5, 5);
  const p = await t.page.run((i) => { const r = document.getElementById(i).querySelector('img').getBoundingClientRect(); return { x: r.left + 200, y: r.top + 120 }; }, id);
  await mouse(t, 'mouseMoved', p.x, p.y);
  return until(() => t.page.run(() => { const b = document.querySelector('.di-mark'); const r = b?.getBoundingClientRect(); return r && { x: r.left + 15, y: r.top + 10, text: b.textContent }; }), 1500);
}
async function click(t, { x, y }, clicks = 1) {
  await mouse(t, 'mouseMoved', x, y);
  for (let c = 1; c <= clicks; c++) {
    await mouse(t, 'mousePressed', x, y, { button: 'left', clickCount: c });
    await mouse(t, 'mouseReleased', x, y, { button: 'left', clickCount: c });
    if (clicks > 1) await sleep(500);
  }
}
// Where the reason and the Block slop button sit, measured from the visible corner of the picture.
const corner = (t, id) => t.page.run((i) => {
  const el = document.getElementById(i).closest('[data-di-why]') || document.querySelector('#' + i + ' [data-di-why]');
  const a = el.getBoundingClientRect(); const p = el.querySelector('img').getBoundingClientRect(); const s = getComputedStyle(el, '::after');
  const x = Math.max(a.left, p.left); const y = Math.max(a.top, p.top); const b = document.querySelector('.di-mark')?.getBoundingClientRect();
  return { why: [a.left + parseFloat(s.left) - x, a.top + parseFloat(s.top) - y].map(Math.round).join(), button: b && [b.left - x, b.top - y].map(Math.round).join() };
}, id);
const shortcut = (t) => t.page.cmd('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'B', code: 'KeyB', windowsVirtualKeyCode: 66, modifiers: 9 });

const NOT_AI = ['plain', 'followedAi', 'reel', 'word', 'second', 'notAi', 'followedReel', 'followedWord'];

const tests = {
  async 'hides labelled posts in the feed'(t, ok) {
    await t.open('/');
    await settled(t);
    ok('only AI posts are gone', same(await shown(t), NOT_AI));
    ok('Reels link stays by default', await t.visible('nav'));
    await set(t, { ai: false });
    await sleep(300);
    ok('the switch brings them back', (await shown(t)).length === all.length);
  },
  async 'hides labelled posts in Explore'(t, ok) {
    for (const at of ['/explore/', '/explore/lines/', '/explore/again/']) {
      await t.open(at);
      await settled(t);
      ok(at, same(await shown(t), NOT_AI));
    }
  },
  async 'a caught post is never seen'(t, ok) {
    // Notes on every drawn frame whether the AI post had a box. A ResizeObserver runs after all
    // other work for a frame and right before it is drawn, so this sees exactly what people see.
    await t.page.cmd('Page.addScriptToEvaluateOnNewDocument', { source: `window.seen = 0; window.frames_ = 0; (function look() { requestAnimationFrame(() => {
      if (!document.documentElement) return look();
      const drawn = new ResizeObserver(() => { drawn.disconnect(); const el = document.getElementById('ai'); frames_++;
        if (el?.getClientRects().length && document.documentElement.hasAttribute('data-di-on')) seen++; look(); });
      drawn.observe(document.documentElement); }); })()` });
    // Several times, because a late scan is now and then early enough by luck.
    for (let i = 0; i < 4; i++) {
      await t.open('/explore/');
      await settled(t);
      const r = await t.page.run(() => ({ seen, frames: frames_, there: !!document.getElementById('ai') }));
      ok(`seen in ${r.seen} of ${r.frames} frames`, r.there && r.frames > 5 && r.seen === 0);
    }
  },
  async 'accounts you follow'(t, ok) {
    await set(t, { followed: false });
    await t.open('/');
    await settled(t);
    ok('hidden once the switch is off', !(await shown(t)).includes('followedAi'));
  },
  async 'Reels switch'(t, ok) {
    await set(t, { reels: true });
    await t.open('/');
    await settled(t);
    const now = await shown(t);
    ok('Reels are gone', !now.includes('reel'));
    ok('Reels of accounts you follow stay', now.includes('followedReel'));
    ok('photos stay', now.includes('plain'));
    ok('the sidebar link is gone', !(await t.visible('nav')));
    await set(t, { dim: true });
    await sleep(300);
    ok('Reels are never dimmed', !(await shown(t)).includes('reel'));
  },
  async 'Reels player'(t, ok) {
    await set(t, { reels: true });
    await t.open('/reels/');
    await settled(t);
    ok('AI Reels are skipped, others stay', same(await shown(t), ['plain', 'reel']));
  },
  async 'profiles fade but stay complete'(t, ok) {
    await set(t, { reels: true });
    await t.open('/maker_2/');
    await sleep(700);
    ok('everything is shown', (await shown(t)).length === all.length);
    const look = (id) => t.page.run((i) => { const link = document.querySelector('#' + i + ' a'); const el = link.closest('[data-di-mark]');
      return { faded: !!el && Number(getComputedStyle(el.firstElementChild).opacity) < 0.3, why: el ? getComputedStyle(el, '::after').content : '' }; }, id);
    const ai = await look('ai');
    ok('AI posts are faded with the reason, without the dim switch', ai.faded && ai.why === '"Made with AI"');
    ok('Reels and followed accounts are not', !(await look('reel')).faded && !(await look('followedAi')).faded && !(await look('plain')).faded);
    // A picture taller than its box, as on the real site.
    await t.page.run(() => { const i = document.querySelector('#ai img'); i.style.marginTop = '-60px'; i.style.height = '300px'; dispatchEvent(new Event('resize')); });
    await sleep(300);
    await button(t, 'ai');
    const at = await corner(t, 'ai');
    ok('the reason and Block slop stay inside a cropped picture', at.why === '8,8' && at.button === '8,40');
    await sleep(1300);
    ok('nothing counts as hidden', !(await t.get('stats'))?.total?.ai);
    const b = await button(t, 'ai');
    ok('blocking works there too', b?.text === 'Block slop');
    await click(t, b);
    ok('says so', await until(async () => /Blocked @maker_2/.test(await toast(t))));
    ok('then offers to unblock', (await sleep(1300), await button(t, 'ai'))?.text === 'Unblock');
  },
  async 'opening a post keeps the page behind it'(t, ok) {
    await t.open('/explore/');
    await settled(t);
    await t.page.run((html) => {
      history.pushState({}, '', '/p/Code_000002/');
      const d = Object.assign(document.createElement('div'), { innerHTML: html.replace('id="ai"', 'id="opened"') });
      d.setAttribute('role', 'dialog');
      document.body.append(d);
    }, article(P.ai));
    await sleep(400);
    ok('the page behind stays filtered', !(await shown(t)).includes('ai'));
    ok('the opened post is shown', await t.visible('opened'));
    const opened = await t.page.run(() => { const el = document.getElementById('opened'); return { why: getComputedStyle(el, '::after').content, opacity: getComputedStyle(el.firstElementChild).opacity }; });
    ok('and says it is AI, unfaded', opened.why === '"Made with AI"' && opened.opacity === '1');
    await set(t, { ai: false });
    ok('until AI is switched off', await until(() => t.page.run(() => !document.getElementById('opened').hasAttribute('data-di-mark'))));
  },
  async 'block, undo and double clicks'(t, ok) {
    await t.open('/');
    await settled(t);
    await click(t, await button(t, 'plain'), 2);
    ok('every post of the account is gone', await until(async () => { const s = await shown(t); return !s.includes('plain') && !s.includes('second'); }));
    ok('only that account was blocked', Object.keys(await t.get('accounts')).join() === '1001');
    ok('the page did not change', await t.page.run(() => location.pathname) === '/');
    await t.page.run(() => document.querySelector('.di-toast button').click());
    ok('undo brings them back', await until(async () => (await shown(t)).includes('plain')));
    await t.page.run(() => { const a = document.querySelector('#plain a'); a.focus(); });
    await shortcut(t);
    ok('the shortcut blocks', await until(async () => !(await shown(t)).includes('plain')));
    ok('and moves to Undo', await t.page.run(() => document.activeElement?.textContent) === 'Undo');
  },
  async 'your block beats every exception'(t, ok) {
    await send(t, { type: 'setAccount', state: 'block', account: { id: '1004', user: 'maker_4' } });
    await send(t, { type: 'setAccount', state: 'allow', account: { id: '1002', user: 'maker_2' } });
    await set(t, { dim: true });
    await t.open('/');
    await settled(t);
    const now = await shown(t);
    ok('a followed account you blocked is gone, even when dimming', !now.includes('followedAi'));
    ok('an allowed account is not dimmed', await t.page.run(() => !document.getElementById('ai').hasAttribute('data-di-hide')));
  },
  async 'words in captions'(t, ok) {
    await send(t, { type: 'setWord', word: 'billionaire', keep: true });
    await t.open('/');
    await settled(t);
    const now = await shown(t);
    ok('caught, whatever the capitals', !now.includes('word'));
    ok('also from accounts you follow', !now.includes('followedWord'));
    ok('others stay', now.includes('plain'));
    await set(t, { dim: true });
    await sleep(300);
    ok('gone even when AI posts are dimmed', !(await shown(t)).includes('word'));
    await send(t, { type: 'setWord', word: 'Billionaire', keep: false });
    ok('removing it brings them back', await until(async () => (await shown(t)).includes('word')));
  },
  async 'dimming'(t, ok) {
    await set(t, { dim: true });
    await t.open('/');
    await settled(t);
    const look = () => t.page.run(() => { const el = document.getElementById('ai'); return { why: getComputedStyle(el, '::after').content, faded: Number(getComputedStyle(el.firstElementChild).opacity) }; });
    ok('shown faded with the reason', await until(async () => { const l = await look(); return l.why === '"Made with AI"' && l.faded < 0.3; }));
    ok('the reason is on the picture', (await corner(t, 'ai')).why === '8,8');
    await button(t, 'ai');
    ok('Block slop is below it', (await corner(t, 'ai')).button === '8,40');
    ok('clear while you point at it', await until(async () => (await look()).faded === 1));
  },
  async 'fading in the Reels player'(t, ok) {
    await set(t, { dim: true });
    await t.open('/reels/');
    await settled(t);
    ok('Block slop still shows', (await button(t, 'aiReel'))?.text === 'Block slop');
    await sleep(400);
    const at = await corner(t, 'aiReel');
    ok('both are on the video', at.why === '8,8' && at.button === '8,40');
    const look = (id) => t.page.run((i) => { const el = document.getElementById(i); return { over: el.matches(':hover'), why: getComputedStyle(el, '::after').content, faded: Number(getComputedStyle(el.firstElementChild).opacity) }; }, id);
    const l = await look('aiReel');
    ok('an AI Reel stays faded under the pointer', l.over && l.why === '"Made with AI"' && l.faded < 0.3);
    ok('other Reels are clear', (await look('reel')).faded === 1);
  },
  async 'show, dim or hide'(t, ok) {
    const chosen = () => t.popup.run(() => [...document.querySelectorAll('.choice input')].filter((i) => i.checked).map((i) => i.id).join());
    const pick = (id) => t.popup.run((i) => document.getElementById(i).click(), id);
    const look = () => t.page.run(() => { const el = document.getElementById('ai'); return !el.getClientRects().length ? 'hidden' : Number(getComputedStyle(el.firstElementChild).opacity) < 0.3 ? 'dimmed' : 'shown'; });
    await t.open('/');
    await settled(t);
    ok('hides to begin with', await chosen() === 'ai-hide' && await look() === 'hidden');
    await pick('ai-dim');
    ok('dims', await until(async () => await look() === 'dimmed') && await chosen() === 'ai-dim');
    await t.reloadExtension();
    ok('the menu remembers it', await until(async () => await chosen() === 'ai-dim'));
    await pick('ai-show');
    ok('shows', await until(async () => await look() === 'shown'));
    await pick('ai-hide');
    ok('and hides again', await until(async () => await look() === 'hidden'));
  },
  async 'counts and the menu'(t, ok) {
    await t.open('/');
    await settled(t);
    await until(async () => (await t.get('stats'))?.total.ai === 3, 3000);
    await t.open('/explore/');
    await settled(t);
    await sleep(1300);
    ok('each post counts once', (await t.get('stats')).total.ai === 3);
    const menu = () => t.popup.run(() => ({ total: document.getElementById('total').textContent, hidden: [...document.querySelectorAll('#hidden li')].map((l) => l.innerText || l.textContent) }));
    ok('the menu shows them', await until(async () => { const m = await menu(); return m.total === '3' && m.hidden.length === 3 && /@maker_/.test(m.hidden[0]); }));
    await t.popup.run(() => document.querySelector('#hidden li button').click());
    ok('Allow brings an account back', await until(async () => (await shown(t)).length === NOT_AI.length + 1));
    await t.popup.run(() => { document.getElementById('word').value = 'quiet morning'; document.querySelector('#add-word button').click(); });
    ok('a word can be added in the menu', await until(async () => !(await shown(t)).includes('plain')));
  },
  async 'odd data does no harm'(t, ok) {
    await t.open('/');
    await settled(t);
    await t.page.run(() => {
      for (const detail of ['nonsense', '{}', '[null]', '[{"code":"x","id":"1","account":"__proto__"}]', undefined]) document.dispatchEvent(new CustomEvent('deslop-posts', { detail }));
    });
    await sleep(300);
    ok('still filters', same(await shown(t), NOT_AI));
  },
  async 'asks the network for nothing'(t, ok) {
    const before = t.requests.length;
    await t.open('/');
    await settled(t);
    const asked = t.requests.slice(before).filter((r) => !/favicon/.test(r.url));
    ok('only the page itself was loaded: ' + asked.map((r) => r.host + r.url).join(' '), asked.length === 1);
    const code = fs.readdirSync(t.ext).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(t.ext, f), 'utf8')).join('\n');
    ok('and no code can', !/\bfetch\(|new XMLHttpRequest|sendBeacon|WebSocket|importScripts\((?!'common\.js')/.test(code));
    const manifest = JSON.parse(fs.readFileSync(path.join(t.ext, 'manifest.json'), 'utf8'));
    ok('needs only storage', manifest.permissions.join() === 'storage' && !manifest.host_permissions);
  },
  async 'every text exists in every language'(t, ok) {
    const read = (l) => JSON.parse(fs.readFileSync(path.join(t.ext, '_locales', l, 'messages.json'), 'utf8'));
    const en = read('en');
    for (const l of ['de', 'fr', 'es', 'it']) {
      const other = read(l);
      ok(l + ' has the same texts', same(Object.keys(other), Object.keys(en)));
      const values = (m) => (m.message.match(/\$\d/g) || []).sort().join();
      ok(l + ' uses the same values', Object.keys(en).every((k) => values(en[k]) === values(other[k] || en[k])));
      ok(l + ' fits the store', other.name.message.length <= 75 && other.description.message.length <= 132);
    }
    ok('en fits the store', en.name.message.length <= 75 && en.description.message.length <= 132);
    ok('nothing is left empty in the menu', await t.popup.run(() => [...document.querySelectorAll('[data-say]')].every((el) => el.textContent)));
    const shared = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8').replaceAll('\r', '');
    ok('the two menus share one style', shared('deslop/popup.css') === shared('instagram/popup.css'));
  },
  // Keep this one last: this browser does not start the extension again after a reload.
  async 'an open tab survives an update'(t, ok) {
    await set(t, { dim: true });
    await t.open('/');
    await settled(t);
    await t.popup.run(() => { setTimeout(() => chrome.runtime.reload(), 50); });
    await sleep(2000);
    await t.page.run((html) => { document.querySelector('main').innerHTML = html; }, article(P.ai) + article(P.aiAccount) + article(P.plain));
    await sleep(500);
    const look = (id) => t.page.run((i) => getComputedStyle(document.getElementById(i), '::after').content, id);
    ok('new posts still get their reason', await look('ai') === '"Made with AI"' && await look('aiAccount') === '"Made with AI"');
    ok('and others stay clear', await look('plain') === 'none');
    ok('it asks for a refresh', /Refresh the page/.test(await toast(t)));
    await t.page.run(() => { window.before = true; document.querySelector('.di-toast button').click(); });
    ok('and the button does that', await until(() => t.page.run(() => !window.before && document.readyState === 'complete').catch(() => false)));
  },
};

export async function run({ ext = EXT, only, quiet } = {}) {
  const failures = [];
  let checks = 0;
  const world = { answer };
  const t = await start({ ext, world, site: SITE });
  try {
    for (const [name, test] of Object.entries(tests)) {
      if (only && !name.includes(only)) continue;
      const bad = [];
      const ok = (what, passed) => { checks++; if (!passed) bad.push(what); };
      try { await t.reset(world); await test(t, ok); } catch (e) { bad.push(String(e.message || e)); }
      if (!quiet) console.log(bad.length ? 'FAIL' : 'pass', name, bad.length ? '- ' + bad.join('; ') : '');
      if (bad.length) failures.push(name);
    }
  } finally { await t.stop(); }
  if (!quiet) console.log(`${checks} checks, ${failures.length} failed`);
  return failures;
}

if (process.argv[1] === import.meta.filename) {
  const failures = await run({ ext: process.argv[2] ? path.resolve(process.argv[2]) : EXT, only: process.argv[3] });
  process.exit(failures.length ? 1 : 0);
}
