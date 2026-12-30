// The offline suite. `node test/run.mjs [folder]` tests another copy of the extension;
// used by faults.mjs. Prints one line per check and exits non-zero on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, fakeWorld, EXT, until, sleep, search, card, lockup, short, watch, nextResponse } from './harness.mjs';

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
    ok('so is the one in the narrow sidebar', await t.page.run(() => !document.querySelector('ytd-mini-guide-entry-renderer').getClientRects().length));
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
    const a = vid('inlist'), b = vid('sidebar'), c = vid('home');
    await t.reset(world({ videos: { ...videos, [a]: { level: 0, channel: listed }, [b]: { level: 0, channel: listed }, [c]: { level: 0, channel: listed } }, lookupDelay: 3000,
      page: () => search([card(a, { data: true, channel: listed }), lockup(b, listed), lockup(c, listed, { home: true }), card(V.good, { data: true, channel: good })]) }));
    await t.open('/results');
    ok('search card hidden at once', await t.hidden(a, 1500));
    ok('sidebar card hidden at once', await t.hidden(b, 1500));
    ok('signed-in home card hidden at once', await t.hidden(c, 1500));
    ok('only the unknown one was looked up', t.world.lookups.every((l) => l.id === V.good));
  },
  async 'asks only when the answer matters'(t, ok) {
    const from = (k, channel) => card(V[k], { data: true, channel });
    const page = () => search([from('good', good), from('slop', slop), from('listed', listed), from('light', light)]);
    const asked = () => [...new Set(t.world.lookups.map((l) => l.id))].sort().join();
    const checked = () => until(() => t.page.run(() => document.querySelectorAll('[data-yd-checked]').length === 4));
    await t.reset(world({ page, subscriptions: [light.id] }));
    await set(t, { ai: false });
    await t.open('/');
    await checked();
    ok('nothing when the AI filter is off', !asked() && await t.hidden(V.listed));
    await set(t, { age: 365 });
    await until(() => t.world.lookups.length >= 3);
    ok('the time filter needs the date', asked() === [V.good, V.slop, V.light].sort().join());
    await set(t, { ai: true, age: 0 });
    ok('the AI filter works when switched back on', await t.hidden(V.slop));
    await t.popup.run((ids) => chrome.storage.local.remove(ids.map((id) => 'v:' + id)), Object.values(V));
    ok('subscriptions are known by now', await until(async () => (await t.get('subs'))?.ids.length === 1));
    t.world.lookups.length = 0;
    await t.open('/results');
    await checked(); await t.hidden(V.slop);
    ok('not for a channel you subscribe to', asked() === [V.good, V.slop].sort().join() && await t.visible(V.light));
    await t.reset(world({ page: () => search([card(V.listed)]) }));
    await set(t, { ai: false });
    await t.open('/results');
    ok('asks when the page does not name the channel', await t.hidden(V.listed) && asked() === V.listed);
  },
  async 'looks further ahead only once you scroll'(t, ok) {
    const ids = Array.from({ length: 40 }, (_, i) => vid('far' + i));
    await t.reset(world({ videos: Object.fromEntries(ids.map((id) => [id, { level: 0, channel: good }])),
      page: () => search(ids.map((id) => card(id, { data: true, channel: good }))) }));
    await t.open('/results');
    // Cards that start within this many pixels below the window
    const within = (px) => t.page.run((p) => [...document.querySelectorAll('ytd-video-renderer')].filter((c) => c.getBoundingClientRect().top <= innerHeight + p).length, px);
    const near = await within(await t.page.run(() => innerHeight));
    await until(() => t.world.lookups.length >= near);
    await sleep(500);
    ok('one screen ahead at first', t.world.lookups.length === near && near < 40);
    await t.page.run(() => scrollBy(0, 1));
    const far = await within(1500);
    ok('further after scrolling', far > near && await until(() => t.world.lookups.length === far));
  },
  async 'a channel that arrives late counts'(t, ok) {
    await t.reset(world({ page: () => search([card(V.listed)]) }));
    await set(t, { ask: false });
    await t.open('/results');
    await sleep(700);
    ok('unknown at first', await t.visible(V.listed));
    await t.page.run((id, c) => {
      const el = document.getElementById(id);
      el.data = { videoId: id, ownerText: { runs: [{ text: c.name, navigationEndpoint: { browseEndpoint: { browseId: c.id } } }] } };
      el.append(document.createElement('i'));
    }, V.listed, listed);
    ok('hidden once it is there', await t.hidden(V.listed));
  },
  async 'asking can be switched off'(t, ok) {
    const from = (k, channel, title) => card(V[k], { data: true, channel, title });
    const cards = () => search([from('good', good), from('slop', slop), from('listed', listed), from('light', light, 'Tin roof rain'), short(vid('short'))]);
    await t.reset(world({ page: (url) => (url.pathname === '/watch' ? watch(0, nextResponse(t.world, url.searchParams.get('v'))) : cards()) }));
    const note = (k) => t.popup.run((id) => document.getElementById(id + '-note').textContent, k);
    ok('on at first', await until(() => t.popup.run(() => document.getElementById('ask').checked)) && /Labelled/.test(await note('ai')));
    await t.popup.run(() => { const s = document.getElementById('ask'); s.checked = false; s.dispatchEvent(new Event('change')); });
    ok('the menu says what needs it', /^Needs/.test(await note('ai')) && /^Needs/.test(await note('age')));
    await t.popup.run(() => chrome.storage.local.set({ words: ['tin roof'] }));
    await set(t, { age: 365 });
    await t.open('/');
    ok('list, words and Shorts still work', await t.hidden(V.listed) && await t.hidden(V.light) && await t.hidden(vid('short')));
    ok('labels are unknown', await t.visible(V.slop));
    await markWithMouse(t, V.good);
    ok('blocking still works', await t.hidden(V.good));
    await t.open('/watch?v=' + V.slop);
    ok('the open video is still known', await until(() => t.page.run(() => /YouTube says AI/.test(document.querySelector('.yd-note')?.textContent) && !!document.querySelector('.yd-watch'))));
    await sleep(1200);
    ok('YouTube was never asked', t.world.lookups.length === 0);
    await set(t, { ask: true });
    await t.open('/results');
    ok('switching it back on works', await t.hidden(V.slop));
    await set(t, { ask: false });
    ok('and off again too', await until(() => t.visible(V.slop)));
  },
  async 'the video page tells what it is'(t, ok) {
    await t.reset(world({ page: (url) => watch(0, nextResponse(t.world, url.searchParams.get('v'))) }));
    const button = () => until(() => t.page.run(() => document.querySelector('.yd-watch')?.textContent));
    const note = () => until(() => t.page.run(() => document.querySelector('.yd-note')?.textContent));
    await t.open('/watch?v=' + V.slop);
    ok('badge read from the page', /YouTube says AI/.test(await note()));
    await t.open('/watch?v=' + V.listed);
    ok('channel read from the page', await button() === 'Unblock' && /community list/.test(await note()));
    await sleep(1200);
    ok('neither was looked up', t.world.lookups.length === 0);
    t.world.lookupDelay = 1500;
    await t.open('/watch?v=' + V.light);
    ok('the button does not wait for the label', await button() === 'Block slop' && !(await t.page.run(() => document.querySelector('.yd-note'))));
    ok('a label in the description needs a lookup', /YouTube says AI/.test(await note()) && t.world.lookups.length === 1);
    t.world.lookupDelay = 0;
    await set(t, { warn: false });
    await t.open('/watch?v=' + V.good);
    ok('but not without the note', await button() === 'Block slop' && t.world.lookups.length === 1);
    await t.page.run(() => document.querySelector('.yd-watch').click());
    ok('its button blocks the right channel', await until(async () => (await t.get('channels'))?.[good.id]?.state === 'block'));
    await set(t, { warn: true });
    t.world.down = true;
    await t.open('/watch?v=' + vid('unseen'));
    t.world.videos = { ...videos, [vid('unseen')]: { level: 0, channel: light } };
    await t.open('/watch?v=' + vid('unseen'));
    ok('the button is there even if YouTube does not answer', await button() === 'Block slop');
  },
  async 'answers are remembered, longer for older videos'(t, ok) {
    const day = 864e5, on = (days) => Date.now() - days * day;
    const saved = { young: [0, 20, 4], old: [0, 400, 20], older: [0, 400, 31], undated: [0, null, 4], fresh: [0, 20, 2], ai: [2, 20, 60] }; // level, video age, answer age
    await t.reset(world({ videos: Object.fromEntries(Object.keys(saved).map((k) => [vid(k), { level: 0, channel: good }])),
      page: () => search(Object.keys(saved).map((k) => card(vid(k), { data: true, channel: good }))) }));
    await t.popup.run((v) => chrome.storage.local.set(v), Object.fromEntries(Object.entries(saved).map(([k, [level, age, at]]) =>
      ['v:' + vid(k), { level, channel: good, date: age && on(age), at: on(at) }])));
    await t.open('/results');
    await until(() => t.world.lookups.length >= 3);
    await sleep(400);
    ok('asks again only when it is time', t.world.lookups.map((l) => l.id).sort().join() === ['older', 'undated', 'young'].map(vid).sort().join());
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
  async 'music videos with a radio are checked, mixes are not'(t, ok) {
    const song = vid('song'), mix = vid('mix');
    await t.reset(world({ videos: { ...videos, [song]: { level: 2, channel: good }, [mix]: { level: 2, channel: good } },
      page: () => search([lockup(song, good, { radio: true }), lockup(mix, good, { mix: true })]) }));
    await t.open('/results');
    ok('AI song hidden', await t.hidden(song));
    ok('mix left alone', await t.visible(mix) && t.world.lookups.every((l) => l.id === song));
  },
  async 'words in the title'(t, ok) {
    const own = ch('own'), titles = { rain: ['Rain on a TIN  roof', good], train: ['Night train', good], own: ['My tin roof', own], late: ['', good] };
    const all = Object.fromEntries(Object.entries(titles).map(([k, [, channel]]) => [vid(k), { level: 0, channel }]));
    await t.reset(world({ videos: all, page: () => search(Object.entries(titles).map(([k, [title]]) => card(vid(k), { title }))) }));
    await t.popup.run((c) => chrome.runtime.sendMessage({ type: 'setChannel', channel: c, state: 'allow' }), own);
    const add = (word) => t.popup.run((w) => { document.getElementById('word').value = w; document.getElementById('add-word').requestSubmit(); }, word);
    await t.open('/results');
    await until(() => t.world.lookups.length >= 4);
    await add('...'); await add('  tin roof ');
    ok('hidden, whatever the case and spaces', await t.hidden(vid('rain')));
    ok('an allowed channel stays', await t.visible(vid('own')));
    ok('only real words are saved', String(await t.get('words')) === 'tin roof');
    await add('rain');
    await until(async () => (await t.get('words')).length === 2);
    await sleep(400);
    ok('only whole words match', await t.visible(vid('train')));
    await t.page.run((id) => { document.querySelector(`#${id} #video-title`).textContent = 'Heavy rain'; }, vid('late'));
    ok('a title that arrives late counts too', await t.hidden(vid('late')));
    ok('listed as recently hidden', await until(() => t.popup.run(() => /Your word “/.test(document.querySelector('#hidden li')?.textContent))));
    for (let i = 0; i < 2; i++) { await t.popup.run(() => document.querySelector('#words button').click()); await until(async () => (await t.get('words')).length === 1 - i); }
    ok('removing the words brings it back', await until(() => t.visible(vid('rain'))));
  },
  async 'only newer videos'(t, ok) {
    const ago = (days) => new Date(Date.now() - days * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const dates = { fresh: ago(3), old: ago(400), stream: 'Streamed live on ' + ago(400), live: 'Started streaming on ' + ago(400), hours: 'Premiered 3 hours ago', none: undefined, liked: ago(400) };
    const all = Object.fromEntries(Object.entries(dates).map(([k, date]) => [vid(k), { level: 0, date, channel: k === 'liked' ? listed : good }]));
    await t.reset(world({ videos: all, page: () => search(Object.keys(dates).map((k) => card(vid(k)))) }));
    // Allowed channels and answers saved by an older version, which have no date
    await t.popup.run((c) => chrome.runtime.sendMessage({ type: 'setChannel', channel: c, state: 'allow' }), listed);
    await t.popup.run((v) => chrome.storage.local.set(v), { ['v:' + vid('old')]: { level: 0, channel: good, at: Date.now() } });
    await t.open('/');
    await until(() => t.world.lookups.length >= 6);
    ok('off at first', await t.visible(vid('old')));
    const pick = (days) => t.popup.run((d) => { const s = document.getElementById('age'); s.value = d; s.dispatchEvent(new Event('change')); }, days);
    await pick(365);
    ok('older videos and streams hidden', await t.hidden(vid('old')) && await t.hidden(vid('stream')));
    for (const k of ['fresh', 'live', 'hours', 'none', 'liked']) ok(k + ' stays', await t.visible(vid(k)));
    ok('not counted as slop', !(await t.get('stats'))?.total.ai);
    await pick(730);
    ok('a longer time brings them back', await until(() => t.visible(vid('old'))));
    await pick(365);
    await t.open('/results');
    await sleep(900);
    ok('search is left alone', await t.visible(vid('old')));
  },
  async 'dimming shows the reason instead of hiding'(t, ok) {
    await t.reset(world());
    await set(t, { dim: true });
    await t.open('/results');
    const look = (id) => t.page.run((i) => {
      const el = document.getElementById(i);
      return { faded: Number(getComputedStyle(el.children[0]).opacity) < .5, why: getComputedStyle(el, '::after').content };
    }, id);
    ok('AI video dimmed', await until(async () => { const l = await look(V.slop); return l.faded && l.why.includes('Made with AI'); }));
    ok('listed video dimmed', await until(async () => { const l = await look(V.listed); return l.faded && l.why.includes('community list'); }));
    ok('both still there', await t.visible(V.slop) && await t.visible(V.listed));
    ok('good video untouched', !(await look(V.good)).faded);
    ok('Shorts still hidden', !(await t.visible(vid('short'))));
    await markWithMouse(t, V.good);
    ok('your own block still hides', await t.hidden(V.good));
    await set(t, { dim: false });
    ok('switching back hides', await t.hidden(V.slop));
  },
  async 'a note on AI video pages'(t, ok) {
    await t.reset(world({ page: (url) => watch(url.searchParams.get('v')), subscriptions: [light.id] }));
    const note = () => t.page.run(() => document.querySelector('.yd-note')?.textContent || '');
    await t.open('/watch?v=' + V.slop);
    ok('labelled video', await until(async () => /YouTube says AI/.test(await note())));
    await set(t, { warn: false });
    ok('can be switched off', await until(async () => !(await note())));
    await set(t, { warn: true });
    await t.open('/watch?v=' + V.listed);
    ok('listed channel', await until(async () => /community list/.test(await note())));
    for (const k of ['good', 'light']) {
      await t.open('/watch?v=' + V[k]);
      await until(() => t.page.run(() => !!document.querySelector('.yd-watch')));
      ok(`none on a ${k === 'good' ? 'normal' : 'subscribed'} video`, !(await note()));
    }
  },
  async 'skips AI in autoplay, and only there'(t, ok) {
    // Like YouTube, the page changes the address without loading a new page.
    const page = () => watch(V.good) + search([card(V.good), card(V.slop), card(V.listed), card(vid('next'))]) +
      '<video></video><script>document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a) { e.preventDefault(); go(a.href); } });' +
      'function go(url) { history.pushState(0, "", url); document.body.append(document.createElement("i")); }</script>';
    await t.reset(world({ videos: { ...videos, [vid('next')]: { level: 0, channel: ch('next') }, [vid('start')]: { level: 0, channel: good } }, page }));
    const at = () => t.page.run(() => new URLSearchParams(location.search).get('v'));
    const autoplay = async (to) => {
      await t.open('/watch?v=' + vid('start'));
      await until(() => t.page.run(() => !!document.querySelector('.yd-watch')));
      await t.page.run((url) => { document.querySelector('video').dispatchEvent(new Event('ended')); go(url); }, to);
    };
    await autoplay('/watch?v=' + V.slop);
    await sleep(1200);
    ok('off at first', await at() === V.slop);
    await set(t, { skip: true });
    await autoplay('/watch?v=' + V.slop);
    ok('plays a video that is not AI', await until(async () => await at() === V.good));
    ok('says so', /Skipped/.test(await toast(t)));
    await press(t, 'Go back');
    ok('you can go back to it', await until(async () => await at() === V.slop));
    await sleep(1200);
    ok('and stay there', await at() === V.slop);
    await autoplay('/watch?v=' + vid('next'));
    await sleep(800);
    ok('a normal video plays on', await at() === vid('next'));
    await autoplay(`/watch?v=${V.slop}&list=PL1`);
    await sleep(1200);
    ok('playlists are left alone', await at() === V.slop);
    await t.open('/watch?v=' + vid('start'));
    await until(() => t.page.run(() => !!document.querySelector('.yd-watch')));
    await t.page.run(() => document.querySelector('video').dispatchEvent(new Event('ended')));
    const p = await t.page.run((id) => { const r = document.querySelector(`#${id} #video-title`).getBoundingClientRect(); return { x: r.left + 5, y: r.top + 5, seen: !!r.width }; }, V.slop);
    if (!p.seen) await set(t, { ai: false }); // hidden cards cannot be clicked
    await mouse(t, 'mousePressed', 600, 700, { button: 'left', clickCount: 1 }); await mouse(t, 'mouseReleased', 600, 700, { button: 'left', clickCount: 1 });
    await set(t, { ai: true });
    await t.page.run((url) => go(url), '/watch?v=' + V.slop);
    await sleep(1200);
    ok('your own choice is left alone', await at() === V.slop);
  },
  async 'backup and restore'(t, ok) {
    await t.reset(world());
    const mine = { [good.id]: { name: good.name, handle: good.handle, state: 'block', at: 5 }, [slop.id]: { name: slop.name, handle: '', state: 'allow', at: 5 } };
    await t.popup.run((d) => chrome.storage.local.set(d), { channels: mine, words: ['sleep rain'] });
    await set(t, { shorts: false, age: 365 });
    let p = await t.extensionPage('backup.html');
    const file = await p.run(async () => JSON.stringify(await collectBackup()));
    ok('says what is in it', await until(() => p.run(() => document.getElementById('contents').textContent === 'Channels: 2. Words: 1.')));
    await p.close();
    await t.reset(world());
    await t.popup.run((d) => chrome.storage.local.set(d), { channels: { [good.id]: { ...mine[good.id], state: 'allow', at: 9 }, [listed.id]: { name: 'x', state: 'allow', at: 1 } }, words: ['Sleep Rain', 'other'] });
    p = await t.extensionPage('backup.html');
    const load = async (text) => {
      await p.run((body) => {
        document.getElementById('result').textContent = '';
        const files = new DataTransfer();
        files.items.add(new File([body], 'b.json'));
        document.getElementById('file').files = files.files;
        document.getElementById('file').dispatchEvent(new Event('change'));
      }, text);
      return until(() => p.run(() => document.getElementById('result').textContent));
    };
    for (const bad of ['nonsense', 'null', '{}', '{"deslop":1,"channels":[],"words":3}']) ok('refuses ' + bad, /not a Deslop backup/.test(await load(bad)));
    ok('restores', /Restored/.test(await load(file)));
    const channels = await t.get('channels');
    ok('channels added', channels[slop.id]?.state === 'allow' && channels[listed.id]?.state === 'allow');
    ok('the newer choice wins', channels[good.id].state === 'allow');
    ok('words added once', String(await t.get('words')) === 'Sleep Rain,other');
    const sync = await t.popup.run(() => chrome.storage.sync.get(null));
    ok('switches restored', sync.shorts === false && sync.age === 365);
    await load(JSON.stringify({ deslop: 1, channels: { evil: { state: 'block' }, [light.id]: { state: 'odd' } }, words: [7, '!!'], settings: { ai: 'no', age: 3, autoReport: true } }));
    ok('unknown content is ignored', Object.keys(await t.get('channels')).length === 3 && (await t.get('words')).length === 2 &&
      JSON.stringify(await t.popup.run(() => chrome.storage.sync.get(null))) === JSON.stringify(sync));
    await p.close();
  },
  async 'weekly recap'(t, ok) {
    await t.reset(world());
    let p = await t.extensionPage('recap.html');
    ok('nothing to show at first', await until(() => p.run(() => !document.getElementById('empty').hidden && document.getElementById('recap').hidden)));
    await p.close();
    await t.popup.run(() => chrome.storage.local.set({ stats: { total: {}, days: { [dayKey(0)]: { ai: 5, words: 1, shorts: 9 }, [dayKey(6)]: { community: 4 }, [dayKey(7)]: { ai: 100 } } } }));
    p = await t.extensionPage('recap.html');
    const label = await until(() => p.run(() => document.getElementById('picture').getAttribute('aria-label')));
    ok('adds up the last seven days', /: 10 slop videos blocked/.test(label) && /Shorts hidden 9/.test(label));
    ok('makes a picture', await p.run(async () => (await picture()).size > 10000));
    await p.close();
  },
  async 'every text exists in every language'(t, ok) {
    const read = (l) => JSON.parse(fs.readFileSync(path.join(t.ext, '_locales', l, 'messages.json'), 'utf8'));
    const en = read('en'), slots = (m) => String([...new Set(m.message.match(/\$\d/g))].sort());
    for (const l of ['de', 'fr', 'es', 'it']) {
      const other = read(l);
      ok(l + ' is complete', String(Object.keys(en)) === String(Object.keys(other)) && Object.keys(en).every((k) => other[k].message && slots(en[k]) === slots(other[k])));
      ok(l + ' fits the store', other.name.message.length <= 75 && other.description.message.length <= 132);
    }
    const files = fs.readdirSync(t.ext).filter((f) => /\.(js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(t.ext, f), 'utf8')).join('\n');
    const used = [...files.matchAll(/data-say(?:-\w+)?="(\w+)"|say\('(\w+)'/g)].map((m) => m[1] || m[2]).filter((k) => k !== 'age');
    ok('no missing texts', used.length > 50 && used.every((k) => en[k]));
  },
  async 'speaks the language of the browser'({ ext }, ok) {
    const t = await start({ ext, lang: 'de', world: { ...fakeWorld(), ...world({ page: watch }) } });
    try {
      ok('menu', await t.popup.run(() => document.querySelector('[data-say=shorts]').textContent) === 'Shorts ausblenden');
      await t.open('/watch?v=' + V.slop);
      ok('on YouTube', await until(() => t.page.run(() => document.querySelector('.yd-watch')?.textContent === 'Slop blockieren' && /Laut YouTube/.test(document.querySelector('.yd-note')?.textContent))));
    } finally { await t.stop(); }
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
