// Makes the Chrome Web Store pictures from store/images.html. Run test/shots.mjs and
// test/feed-shots.mjs first if the design changed.
import fs from 'node:fs';
import { start, sleep } from '../test/harness.mjs';
const t = await start();
try {
  for (const [id, name, width, height] of [['s1', '1-before-after', 1280, 800], ['s2', '2-block', 1280, 800], ['s3', '3-switches', 1280, 800],
    ['s4', '4-hidden', 1280, 800], ['promo', 'promo-440x280', 440, 280], ['icon', 'icon-128', 128, 128]]) {
    await t.page.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await t.page.cmd('Emulation.setDefaultBackgroundColorOverride', id === 'icon' ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
    await t.page.cmd('Page.navigate', { url: 'about:blank' });
    await t.page.cmd('Page.navigate', { url: new URL('images.html#' + id, import.meta.url).href });
    await sleep(700);
    fs.writeFileSync(new URL(name + '.png', import.meta.url), Buffer.from((await t.page.cmd('Page.captureScreenshot')).data, 'base64'));
  }
} finally { await t.stop(); }
