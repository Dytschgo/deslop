// Menu and recap screenshots for the README, with made-up channels and numbers.
// `node test/shots.mjs de some/folder` shows another language, to check that the texts fit.
import fs from 'node:fs';
import { start, until, sleep } from './harness.mjs';
const [lang = 'en-US', folder = new URL('../screenshots', import.meta.url).pathname.replace(/^\/(?=\w:)/, '')] = process.argv.slice(2);
const t = await start({ lang });
const shoot = async (tab, name) => fs.writeFileSync(`${folder}/${name}.png`, Buffer.from((await tab.cmd('Page.captureScreenshot')).data, 'base64'));
const day = new Date(), key = (n) => { const d = new Date(day - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
await until(() => t.get('communityInfo'), 8000);
await t.popup.run((d) => chrome.storage.local.set(d), {
  communityInfo: { count: 90715, updated: +day },
  stats: { total: { ai: 612, community: 655, mine: 17, shorts: 2310 }, days: { [key(0)]: { ai: 21, community: 16, shorts: 44 }, [key(1)]: { ai: 11, community: 9, words: 4, shorts: 61 }, [key(2)]: { ai: 24, community: 28, mine: 2, shorts: 90 }, [key(3)]: { ai: 9, community: 12, shorts: 35 },
    [key(4)]: { ai: 17, community: 10, words: 3, shorts: 52 }, [key(5)]: { ai: 6, community: 5, shorts: 18 }, [key(6)]: { ai: 19, community: 14, mine: 2, shorts: 77 } } },
  words: ['sleep rain', 'AI cover'],
  recent: { UC1: { name: 'Dusty History Tales', kind: 'community', n: 6, at: 3 }, UC2: { name: 'Endless Sleep Rain', kind: 'ai', n: 1, at: 2 } },
  channels: { UC3: { name: 'Robo Recipes Daily', handle: '@example', state: 'block', at: 2 }, UC4: { name: 'My Favourite Animator', state: 'allow', at: 1 } },
});
for (const [name, scheme, open] of [['menu-dark', 'dark', false], ['menu-open', 'dark', true]]) {
  await t.popup.cmd('Page.bringToFront');
  await t.popup.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await t.popup.run((o) => document.querySelectorAll('details').forEach((d) => { d.open = o; }), open);
  const size = (height) => t.popup.cmd('Emulation.setDeviceMetricsOverride', { width: 348, height, deviceScaleFactor: 2, mobile: false });
  await size(200); await sleep(400);
  await size(await t.popup.run(() => document.documentElement.scrollHeight)); await sleep(300);
  await shoot(t.popup, name);
}
for (const name of ['recap', 'backup']) {
  const p = await t.extensionPage(name + '.html');
  await p.cmd('Page.bringToFront');
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  if (name === 'recap') fs.writeFileSync(`${folder}/recap.png`, Buffer.from((await p.run(() => document.getElementById('picture').toDataURL())).split(',')[1], 'base64'));
  if (process.argv[3]) { await sleep(400); await shoot(p, name + '-page'); }
  await p.close();
}
await t.stop();
