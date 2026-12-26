// The offline suite. `node test/run.mjs [folder]` tests another copy of the extension;
// used by faults.mjs. Prints one line per check and exits non-zero on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, EXT, until, sleep, search, card, lockup, short, watch } from './harness.mjs';

const ch = (n) => ({ id: 'UC' + n.padEnd(22, '0'), name: 'Channel ' + n, handle: '@' + n });
const vid = (n) => n.padEnd(11, '_');
const good = ch('good'), slop = ch('slop'), listed = ch('listed'), light = ch('light');
const V = { good: vid('good'), slop: vid('slop'), listed: vid('listed'), light: vid('light') };
const videos = {
  [V.good]: { level: 0, channel: good }, [V.slop]: { level: 2, channel: slop },
  [V.listed]: { level: 0, channel: listed }, [V.light]: { level: 1, channel: light },
};
const everything = () => search([card(V.good), card(V.slop), card(V.listed), card(V.light), short(vid('short'))]);
const world = (extra) => ({ videos, listed: [listed.id], page: everything, ...extra });
const set = (t, values) => t.popup.run((v) => chrome.storage.sync.set(v), values);
const toast = (t) => t.page.run(() => document.querySelector('.yd-toast')?.innerText || '');
const press = (t, label) => t.page.run((l) => [...document.querySelectorAll('.yd-toast button')].find((b) => b.textContent === l).click(), label);
const FORM = '/Override92/AiSList/issues/new?template=report-ai-channel.md';
const submissions = (t) => t.requests.filter((r) => r.host.endsWith('aisloplist.com'));
const github = (t) => t.requests.filter((r) => r.host === 'github.com');
const mouse = (t, type, x, y, extra) => t.page.cmd('Input.dispatchMouseEvent', { type, x, y, ...extra });
async function markWithMouse(t, id, clicks = 1) {
  await mouse(t, 'mouseMoved', 900, 850);
  const p = await t.page.run((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.left + 100, y: r.top + 80 }; }, id);
  await mouse(t, 'mouseMoved', p.x, p.y);
  const b = await until(() => t.page.run(() => { const r = document.querySelector('.yd-mark')?.getBoundingClientRect(); return r && { x: r.left + 20, y: r.top + 10 }; }));
  if (!b) throw new Error('no Block slop button');
  await mouse(t, 'mouseMoved', b.x, b.y);
  for (let c = 1; c <= clicks; c++) {
    await mouse(t, 'mousePressed', b.x, b.y, { button: 'left', clickCount: c });
    await mouse(t, 'mouseReleased', b.x, b.y, { button: 'left', clickCount: c });
    if (clicks > 1) await sleep(250);
  }
  await until(async () => /Blocked/.test(await toast(t)));
}

async function upgrade(t, ok, swapFiles) {
  await t.reset(world({ page: () => search([card(V.good), card(V.slop)]) }));
  const queued = (c, due) => ({ channel: { ...c, video: vid(c.name.slice(8)) }, due });
  await set(t, { autoReport: true, username: 'tester', shorts: false });
  await t.popup.run((d) => chrome.storage.local.set(d), {
    outbox: { [light.id]: queued(light, 1), [listed.id]: queued(listed, Date.now() + 4000) },
    reports: { [slop.id]: { ok: false, message: 'The community list is offline, try later', at: 1 } },
    channels: { [light.id]: { ...light, video: V.light, state: 'block', at: 1 }, [slop.id]: { ...slop, video: V.slop, state: 'allow', at: 2 } },
  });
  await t.restartBrowser(swapFiles);
  ok('the new version runs', await t.popup.run(() => chrome.runtime.getManifest().version) !== '2.2.1');
  const stored = (area) => t.popup.run((a) => chrome.storage[a].get(null), area);
  ok('old switch and name are gone', await until(async () => { const s = await stored('sync'); return !('autoReport' in s) && !('username' in s); }));
  ok('queue and history are gone', await until(async () => { const s = await stored('local'); return !('outbox' in s) && !('reports' in s); }));
  ok('other switches are kept', (await stored('sync')).shorts === false);
  const { channels } = await stored('local');
  ok('blocks and exceptions are kept', channels?.[light.id]?.state === 'block' && channels?.[slop.id]?.state === 'allow');
  // Even if another device syncs the old switch back, or an old tab still asks, nothing may go out.
  await set(t, { autoReport: true });
  for (const type of ['report', 'scheduleReport']) {
    await t.popup.run((m) => chrome.runtime.sendMessage(m).catch(() => {}), { type, channel: { ...light, video: V.light } });
  }
  await t.open('/results');
  await until(() => t.world.lookups.length);
  await markWithMouse(t, V.good);
  ok('blocking still works', await t.hidden(V.good));
  ok('it does not claim to send', !/sending/i.test(await toast(t)));
  await sleep(10500); // the old version sent after 10 seconds
  ok('nothing is queued', !('outbox' in await stored('local')));
  ok('nothing was sent', submissions(t).length === 0);
}

export const tests = {
  async 'hides labelled, listed and Shorts, keeps the rest'(t, ok) {
    await t.reset(world());
    await t.open('/results');
    for (const k of ['slop', 'listed', 'light']) ok(k + ' hidden', await t.hidden(V[k]));
    ok('Shorts hidden', !(await t.visible(vid('short'))));
    ok('Shorts sidebar entry hidden', await t.page.run(() => !document.querySelector('ytd-guide-entry-renderer').getClientRects().length));
    ok('good video stays', await t.visible(V.good));
  },
  async 'each switch works without a refresh'(t, ok) {
    await t.reset(world());
    await t.open('/results');
    await t.hidden(V.slop); await t.hidden(V.listed); await t.hidden(V.light);
    const shown = (id) => until(() => t.visible(id));
    await set(t, { shorts: false }); ok('Shorts shown', await shown(vid('short')));
    await set(t, { shorts: true }); ok('Shorts hidden again', await t.hidden(vid('short')));
    await set(t, { light: false }); ok('lightly altered shown', await shown(V.light)); ok('badged still hidden', !(await t.visible(V.slop)));
    await set(t, { ai: false }); ok('AI shown', await shown(V.slop));
    await set(t, { community: false }); ok('listed shown', await shown(V.listed));
  },
  async 'subscriptions are let through'(t, ok) {
    await t.reset(world({ subscriptions: [slop.id, listed.id] }));
    await t.open('/results');
    ok('unsubscribed AI hidden', await t.hidden(V.light));
    await sleep(500);
    ok('subscribed AI shown', await t.visible(V.slop));
    ok('subscribed and listed shown', await t.visible(V.listed));
    await set(t, { subscribed: false });
    ok('switch off hides them', await t.hidden(V.slop) && await t.hidden(V.listed));
  },
  async 'long subscription lists are checked one by one'(t, ok) {
    await t.reset(world({ subscriptions: [slop.id], moreSubscriptions: true }));
    await t.open('/results');
    ok('unsubscribed hidden', await t.hidden(V.light) && await t.hidden(V.listed));
    ok('subscribed shown', await t.visible(V.slop));
  },
  async 'lookups are anonymous'(t, ok) {
    await t.reset(world());
    await t.page.cmd('Network.setCookie', { name: 'SID', value: 'secret', domain: '.youtube.com', path: '/', secure: true });
    await t.open('/results');
    await t.hidden(V.slop);
    ok('no cookies sent', t.world.lookups.length > 0 && t.world.lookups.every((l) => !l.cookie));
  },
  async 'blocking, undo and double clicks'(t, ok) {
    const other = vid('other'), third = vid('third');
    await t.reset(world({ videos: { ...videos, [other]: { level: 0, channel: ch('other') }, [third]: { level: 0, channel: ch('third') } },
      page: () => search([card(V.good), card(other), card(third)]) }));
    await t.open('/results');
    await until(() => t.world.lookups.length >= 3);
    await markWithMouse(t, V.good, 2);
    ok('blocked channel hidden', await t.hidden(V.good));
    await sleep(300);
    ok('double click blocks one channel and opens nothing', Object.keys(await t.get('channels')).length === 1 && await t.page.run(() => location.pathname === '/results'));
    await press(t, 'Undo');
    ok('undo brings it back', await until(() => t.visible(V.good)));
    ok('no form was opened', github(t).length === 0);
  },
  async 'your block beats a subscription'(t, ok) {
    await t.reset(world({ subscriptions: [good.id], page: () => search([card(V.good)]) }));
    await t.open('/results');
    await until(() => t.world.lookups.length);
    await markWithMouse(t, V.good);
    ok('hidden', await t.hidden(V.good));
  },
  async 'button on the video page'(t, ok) {
    await t.reset(world({ page: watch }));
    const label = () => t.page.run(() => document.querySelector('.yd-watch')?.textContent);
    await t.open('/watch?v=' + V.listed);
    ok('listed channel offers Unblock', await until(async () => await label() === 'Unblock'));
    await t.page.run(() => document.querySelector('.yd-watch').click());
    ok('unblocking stores an exception', await until(async () => (await t.get('channels'))?.[listed.id]?.state === 'allow'));
    ok('button flips', await until(async () => await label() === 'Block slop'));
  },
  async 'the AiSList form opens only when pressed, with nothing filled in'(t, ok) {
    await t.reset(world({ page: () => search([card(V.good)]) }));
    await t.open('/results');
    await until(() => t.world.lookups.length);
    const before = github(t).length;
    await markWithMouse(t, V.good);
    const link = () => t.page.run(() => {
      const a = [...document.querySelectorAll('.yd-toast a')].find((x) => x.textContent === 'Open AiSList form');
      const r = a?.getBoundingClientRect();
      return r && { href: a.href, x: r.left + 20, y: r.top + 10 };
    });
    const a = await until(link);
    ok('labelled link to the official form', a?.href === 'https://github.com' + FORM);
    ok('blocked without it', await t.hidden(V.good) && (await t.get('channels'))?.[good.id]?.state === 'block');
    ok('the menu has the same link', await t.popup.run(() => document.querySelector('#reporting a').href) === a?.href);
    await sleep(500);
    ok('blocking opens nothing', github(t).length === before);
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(t, type, a.x, a.y, { button: 'left', clickCount: 1 });
    ok('pressing it opens the form', await until(() => github(t).some((r) => r.url === FORM)));
    ok('opened in one new tab', await t.closeTabs('AiSList/issues/new') === 1);
    const asked = github(t).slice(before).filter((r) => r.url !== '/favicon.ico');
    ok('the address is all GitHub gets', asked.length === 1 && asked[0].method === 'GET' && !asked[0].body && !asked[0].referer);
  },
  async 'counts each video once a day'(t, ok) {
    await t.reset(world());
    await t.open('/results');
    const total = () => t.get('stats').then((s) => s?.total || {});
    ok('counted', await until(async () => { const s = await total(); return s.ai === 2 && s.community === 1 && s.shorts === 1; }));
    await t.open('/results');
    await t.hidden(V.slop);
    await sleep(1300);
    const s = await total();
    ok('reload adds nothing', s.ai === 2 && s.community === 1 && s.shorts === 1);
    ok('menu shows it', await until(() => t.popup.run(() => document.getElementById('total').textContent === '3')));
  },
  async 'recovers after lookups fail'(t, ok) {
    await t.reset(world({ down: true }));
    await t.open('/results');
    await sleep(1500);
    ok('nothing hidden while down', await t.visible(V.slop));
    t.world.down = false;
    ok('hidden after recovery', await t.hidden(V.slop, 15000));
  },
  async 'known channels need no lookup'(t, ok) {
    const a = vid('inlist'), b = vid('sidebar');
    await t.reset(world({ videos: { ...videos, [a]: { level: 0, channel: listed }, [b]: { level: 0, channel: listed } }, lookupDelay: 3000,
      page: () => search([card(a, { data: true, channel: listed }), lockup(b, listed), card(V.good, { data: true, channel: good })]) }));
    await t.open('/results');
    ok('search card hidden at once', await t.hidden(a, 1500));
    ok('sidebar card hidden at once', await t.hidden(b, 1500));
    ok('only the unknown one was looked up', t.world.lookups.every((l) => l.id === V.good));
  },
  async 'new videos wait for the check but never stay blank'(t, ok) {
    await t.reset(world({ lookupDelay: 4000 }));
    await t.open('/results');
    const seen = (id) => t.page.run((i) => document.getElementById(i).checkVisibility({ opacityProperty: true }), id);
    ok('held back at first', !(await seen(V.slop)));
    ok('shown after the limit when the check is slow', await until(() => seen(V.good), 2500));
    await t.reset(world({ page: () => search([card(V.good), '<ytd-video-renderer id="playlist"><a href="/watch?v=abcdefghijk&list=PL1">x</a></ytd-video-renderer>']) }));
    await t.open('/results');
    ok('a checked video shows early', await until(() => seen(V.good), 900));
    ok('playlists show early', await until(() => seen('playlist'), 900));
  },
  async 'light lookups, with a working fallback'(t, ok) {
    await t.reset(world());
    await t.open('/results');
    await t.hidden(V.slop);
    ok('light request used', t.world.lookups.every((l) => l.light));
    await t.reset(world({ ignoreMask: true }));
    await t.open('/results');
    ok('still hides when YouTube refuses it', await t.hidden(V.slop) && await t.hidden(V.light));
  },
  async 'keyboard blocking'(t, ok) {
    await t.reset(world({ page: () => search([card(V.good)]) }));
    await t.open('/results');
    await until(() => t.world.lookups.length);
    await t.page.run((id) => document.querySelector(`#${id} #video-title`).focus(), V.good);
    for (const type of ['keyDown', 'keyUp']) await t.page.cmd('Input.dispatchKeyEvent', { type, code: 'KeyB', key: 'B', windowsVirtualKeyCode: 66, modifiers: 9 });
    ok('hidden', await t.hidden(V.good));
    ok('focus lands on Undo', await until(() => t.page.run(() => document.activeElement?.textContent === 'Undo')));
  },
  async 'a block during a check is not overwritten'(t, ok) {
    // An AI video from a channel you subscribe to: the check waits for your subscriptions.
    await t.reset(world({ subscriptions: [slop.id], subscriptionDelay: 2500, page: () => search([card(V.slop)]) }));
    await t.open('/results');
    await sleep(700);
    await t.page.run((id) => document.querySelector(`#${id} #video-title`).focus(), V.slop);
    for (const type of ['keyDown', 'keyUp']) await t.page.cmd('Input.dispatchKeyEvent', { type, code: 'KeyB', key: 'B', windowsVirtualKeyCode: 66, modifiers: 9 });
    ok('hidden at once', await t.hidden(V.slop, 1200));
    await sleep(3000); // the old check has finished by now
    ok('still hidden after the check', !(await t.visible(V.slop)));
  },
  async 'a wrong hide can be undone from the menu'(t, ok) {
    await t.reset(world());
    await t.open('/results');
    await t.hidden(V.listed); await t.hidden(V.slop);
    const allow = (name) => t.popup.run((n) => {
      const li = [...document.querySelectorAll('#hidden li')].find((x) => x.textContent.includes(n));
      li?.querySelector('button').click();
      return !!li;
    }, name);
    ok('listed channel is there', await until(() => allow(listed.name)));
    ok('it comes back', await until(() => t.visible(V.listed)));
    ok('labelled channel is there', await until(() => allow(slop.name)));
    ok('it comes back too', await until(() => t.visible(V.slop)));
    ok('both moved to Your channels', await until(() => t.popup.run(() => document.querySelectorAll('#mine li').length === 2)));
  },
  async 'blocks still save when storage is full'(t, ok) {
    await t.reset(world());
    await t.popup.run(async () => {
      const day = Date.now() - 86400000;
      for (let n = 0; n < 80; n++) {
        const batch = {};
        for (let i = 0; i < 1000; i++) batch[`v:${n}-${i}`] = { level: 0, at: day, channel: { id: 'UC' + 'x'.repeat(22), name: 'Some channel name', handle: '@somechannel' } };
        try { await chrome.storage.local.set(batch); } catch { break; }
      }
      for (let i = 0; i < 5000; i++) try { await chrome.storage.local.set({ [`v:z${i}`]: { level: 0, at: day } }); } catch { break; }
    });
    const saved = await t.popup.run((c) => chrome.runtime.sendMessage({ type: 'setChannel', channel: c, state: 'block' }), { ...good, name: 'n'.repeat(300) });
    ok('saved', saved && (await t.get('channels'))?.[good.id]?.state === 'block');
    ok('old results were cleared', await t.popup.run(() => chrome.storage.local.getBytesInUse(null)) < 3e6);
  },
  async 'upgrading with automatic sending on and reports queued'({ ext }, ok) {
    // People update by swapping the files, and the browser can then keep running its saved copy of the
    // old worker. So start a fresh browser on a stand-in that sends whatever is queued, as 2.2.1 did.
    const old = fs.mkdtempSync(path.join(os.tmpdir(), 'deslop-old-'));
    fs.cpSync(ext, old, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
    fs.writeFileSync(path.join(old, 'manifest.json'), JSON.stringify({ ...manifest, version: '2.2.1', background: { service_worker: 'background.js' } }));
    fs.writeFileSync(path.join(old, 'background.js'), `chrome.runtime.onStartup.addListener(() => {});
      chrome.storage.local.get('outbox').then(({ outbox }) => outbox && fetch('https://api.aisloplist.com', { method: 'POST', body: '{}' }));`);
    const t = await start({ ext: old });
    try {
      await upgrade(t, ok, () => { fs.rmSync(t.ext, { recursive: true }); fs.cpSync(ext, t.ext, { recursive: true }); });
    } finally { await t.stop(); fs.rmSync(old, { recursive: true, force: true }); }
  },
  async 'the package cannot submit anything'(t, ok) {
    const manifest = JSON.parse(fs.readFileSync(path.join(t.ext, 'manifest.json'), 'utf8'));
    ok('only asks for storage', String(manifest.permissions) === 'storage' && !manifest.host_permissions && !manifest.optional_host_permissions);
    const code = fs.readdirSync(t.ext).filter((f) => /\.(js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(t.ext, f), 'utf8')).join('\n');
    ok('no submission address', !/api\.aisloplist/.test(code));
    ok('the only POST is the YouTube lookup', code.match(/method:\s*'POST'/g)?.length === 1 && !/sendBeacon|XMLHttpRequest|WebSocket/.test(code));
  },
};

export async function run({ ext = EXT, only, quiet } = {}) {
  const began = Date.now();
  const failures = [];
  let checks = 0;
  const t = await start({ ext });
  try {
    for (const [name, test] of Object.entries(tests)) {
      if (only && !name.includes(only)) continue;
      const bad = [];
      const ok = (what, passed) => { checks++; if (!passed) bad.push(what); };
      const before = submissions(t).length;
      try { await test(t, ok); } catch (e) { bad.push(String(e.message || e)); }
      ok('contacted the submission service', submissions(t).length === before);
      if (!quiet) console.log(bad.length ? 'FAIL' : 'pass', name, bad.length ? '- ' + bad.join('; ') : '');
      if (bad.length) failures.push(name);
    }
  } finally { await t.stop(); }
  if (!quiet) console.log(`${checks} checks, ${failures.length} failed, ${((Date.now() - began) / 1000).toFixed(1)} s`);
  return failures;
}

if (process.argv[1] === import.meta.filename) {
  const failures = await run({ ext: process.argv[2] ? path.resolve(process.argv[2]) : EXT, only: process.argv[3] });
  process.exit(failures.length ? 1 : 0);
}
