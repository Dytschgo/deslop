// Menu screenshots for the README, with made-up channels.
import fs from 'node:fs';
import { start, until, sleep } from './harness.mjs';
const t = await start();
const day = new Date(), key = (n) => { const d = new Date(day - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
await until(() => t.get('communityInfo'), 8000);
await t.popup.run((d) => chrome.storage.local.set(d), {
  communityInfo: { count: 90715, updated: +day },
  stats: { total: { ai: 612, community: 655, mine: 17, shorts: 2310 }, days: { [key(0)]: { ai: 21, community: 16 }, [key(2)]: { ai: 80, community: 95 } } },
  recent: { UC1: { name: 'Dusty History Tales', kind: 'community', n: 6, at: 3 }, UC2: { name: 'Endless Sleep Rain', kind: 'ai', n: 1, at: 2 } },
  channels: { UC3: { name: 'Robo Recipes Daily', handle: '@example', state: 'block', at: 2 }, UC4: { name: 'My Favourite Animator', state: 'allow', at: 1 } },
  reports: { UC3: { ok: true, message: 'Sent for review' } },
});
for (const [name, scheme, open] of [['menu-dark', 'dark', false], ['menu-light', 'light', false], ['menu-open', 'dark', true]]) {
  await t.popup.cmd('Page.bringToFront');
  await t.popup.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await t.popup.run((o) => document.querySelectorAll('details').forEach((d) => { d.open = o; }), open);
  const size = (height) => t.popup.cmd('Emulation.setDeviceMetricsOverride', { width: 348, height, deviceScaleFactor: 2, mobile: false });
  await size(200); await sleep(200);
  await size(await t.popup.run(() => document.documentElement.scrollHeight)); await sleep(300);
  fs.writeFileSync(new URL(`../screenshots/${name}.png`, import.meta.url), Buffer.from((await t.popup.cmd('Page.captureScreenshot')).data, 'base64'));
}
await t.stop();
