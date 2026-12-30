// Starts a throwaway browser with the extension, where every host name leads to a fake
// server on this machine. Nothing here can reach YouTube, GitHub or AiSList.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.BROWSER,
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  '/usr/bin/brave-browser',
  '/usr/bin/chromium',
];
export const EXT = path.resolve(import.meta.dirname, '../deslop');
const NAME = 'Deslop';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(check, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value || Date.now() > end) return value;
    await sleep(40);
  }
}

// ---------- The fake internet ----------

export function fakeWorld() {
  return {
    videos: {}, // id -> { level, date, channel: { id, name, handle } }
    listed: [], // channel ids on the community list
    subscriptions: null, // null = signed out, otherwise channel ids
    moreSubscriptions: false,
    down: false, // lookups fail
    ignoreMask: false, // YouTube stops understanding the light request
    lookupDelay: 0,
    subscriptionDelay: 0,
    lookups: [],
    page: () => '',
  };
}

const text = (s) => ({ runs: [{ text: s }] });

export function nextResponse(world, id) {
  const v = world.videos[id];
  if (!v) return {};
  const badge = v.level === 2
    ? [{ metadataBadgeRenderer: { icon: { iconType: 'INFO' }, label: 'AI', accessibilityData: { label: 'AI: Content was made with AI' } } }] : undefined;
  return {
    contents: { twoColumnWatchNextResults: { results: { results: { contents: [
      { videoPrimaryInfoRenderer: { title: text(id), ...(badge && { badges: badge }), ...(v.date && { dateText: { simpleText: v.date } }) } },
      { videoSecondaryInfoRenderer: {
        owner: { videoOwnerRenderer: { title: text(v.channel.name), navigationEndpoint: {
          browseEndpoint: { browseId: v.channel.id, canonicalBaseUrl: '/' + v.channel.handle } } } },
        subscribeButton: { subscribeButtonRenderer: {
          channelId: v.channel.id, subscribed: !!world.subscriptions?.includes(v.channel.id) } },
      } },
    ] } } } },
    currentVideoEndpoint: { watchEndpoint: { videoId: id } },
    engagementPanels: v.level ? [{ engagementPanelSectionListRenderer: { content: { structuredDescriptionContentRenderer: {
      items: [{ howThisWasMadeSectionViewModel: { bodyHeader: { content: 'Made with AI' } } }] } } } }] : [],
  };
}

const initialData = (data) => `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;

function answer(world, req, body) {
  const host = req.headers.host.split(':')[0];
  const url = new URL(req.url, 'https://' + host);
  if (host === 'raw.githubusercontent.com') {
    // The extension refuses lists that look too short, so pad it.
    const filler = Array.from({ length: 1200 }, (_, i) => 'UCfiller' + String(i).padStart(16, '0'));
    return [200, 'text/plain', ['! Title: test', ...world.listed, ...filler].join('\n')];
  }
  if (host !== 'www.youtube.com') return [404, 'text/plain', ''];
  if (url.pathname === '/youtubei/v1/next') {
    const id = JSON.parse(body).videoId;
    const light = !!req.headers['x-goog-fieldmask'];
    world.lookups.push({ id, light, cookie: req.headers.cookie });
    if (world.down) return [503, 'text/plain', ''];
    if (light && world.ignoreMask) return [400, 'application/json', '{}'];
    return [200, 'application/json', JSON.stringify(nextResponse(world, id))];
  }
  if (url.pathname === '/feed/channels') {
    if (!world.subscriptions) return [302, 'text/html', '', { Location: 'https://accounts.google.com/' }];
    const items = world.moreSubscriptions ? [{ continuationItemRenderer: {} }] : [];
    if (!world.moreSubscriptions) items.push(...world.subscriptions.map((channelId) => ({ channelRenderer: { channelId } })));
    else items.push({ channelRenderer: { channelId: 'UCsomeoneElse00000000000' } });
    return [200, 'text/html', initialData({ contents: { items } })];
  }
  if (url.pathname === '/watch' && req.headers['sec-fetch-dest'] !== 'document') {
    return [200, 'text/html', initialData(nextResponse(world, url.searchParams.get('v')))];
  }
  return [200, 'text/html', world.page(url)];
}

// ---------- Page building: the element names YouTube uses, none of its code ----------

export const search = (cards) => `<!doctype html><meta charset="utf-8"><title>t</title>
<style>body{margin:0}ytd-video-renderer,yt-lockup-view-model,ytd-rich-item-renderer,ytm-shorts-lockup-view-model{display:block;height:120px}
ytd-thumbnail{display:block;width:200px;height:110px}ytd-guide-entry-renderer{display:block}#thumbnail{display:block;height:100%}</style>
<ytd-guide-entry-renderer><a title="Shorts" href="/shorts/">Shorts</a></ytd-guide-entry-renderer>
<ytd-mini-guide-entry-renderer><a href="/shorts/" aria-label="Shorts">Shorts</a></ytd-mini-guide-entry-renderer>
<div id="list">${cards.join('')}</div>`;

export function card(id, { data = false, channel, title = 'Title ' + id } = {}) {
  const script = data ? `<script>document.currentScript.parentElement.data = ${JSON.stringify({
    videoId: id, ownerText: { runs: [{ text: channel.name, navigationEndpoint: { browseEndpoint: {
      browseId: channel.id, canonicalBaseUrl: '/' + channel.handle } } }] } })}</script>` : '';
  return `<ytd-video-renderer id="${id}">${script}<ytd-thumbnail><a id="thumbnail" href="/watch?v=${id}">.</a></ytd-thumbnail>
<h3><a id="video-title" href="/watch?v=${id}">${title}</a></h3></ytd-video-renderer>`;
}

export function lockup(id, channel, { radio, mix, home } = {}) {
  // On the signed-in home page the card around it holds the data.
  return `${home ? `<ytd-rich-item-renderer id="${id}">` : ''}<yt-lockup-view-model ${home ? '' : `id="${id}"`}><script>{ const d = ${JSON.stringify({ contentId: mix ? 'RD' + id : id, metadata: { lockupMetadataViewModel: {
    image: { tap: { browseEndpoint: { browseId: channel.id, canonicalBaseUrl: '/' + channel.handle } } },
    metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: channel.name } }] }] } } } } })};
${home ? 'document.currentScript.parentElement.parentElement.rawProps = { data: () => ({ content: { lockupViewModel: d } }) }' : 'document.currentScript.parentElement.rawProps = { data: () => d }'}; }</script>
<h3><a href="/watch?v=${id}${radio || mix ? `&list=RD${id}&start_radio=1` : ''}">Title ${id}</a></h3></yt-lockup-view-model>${home ? '</ytd-rich-item-renderer>' : ''}`;
}

export const short = (id) => `<ytm-shorts-lockup-view-model id="${id}"><a href="/shorts/${id}">${id}</a></ytm-shorts-lockup-view-model>`;
// With `data`, the page itself knows the video, as on YouTube.
export const watch = (id, data) => `<!doctype html><meta charset="utf-8"><ytd-watch-flexy></ytd-watch-flexy>
${data ? `<script>document.querySelector('ytd-watch-flexy').data = ${JSON.stringify(data)}</script>` : ''}
<ytd-watch-metadata><div id="owner"><button>Subscribe</button></div></ytd-watch-metadata>`;

// ---------- Browser ----------

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0;
  const waiting = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting[d.id]?.(d); delete waiting[d.id]; };
  // A closing browser may hang up before it answers.
  ws.onclose = () => { for (const id in waiting) { waiting[id]({ error: { message: 'connection closed' } }); delete waiting[id]; } };
  const cmd = (method, params = {}) => new Promise((ok, no) => {
    if (ws.readyState !== WebSocket.OPEN) return no(new Error(`${method}: connection closed`));
    const id = ++n;
    waiting[id] = (d) => (d.error ? no(new Error(`${method}: ${d.error.message}`)) : ok(d.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (fn, ...args) => {
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { cmd, run, close: () => ws.close() };
}

export async function start({ ext = EXT, world = fakeWorld(), lang = 'en-US' } = {}) {
  const binary = CANDIDATES.find((p) => p && fs.existsSync(p));
  if (!binary) throw new Error('No browser found. Set BROWSER to Brave, Chromium or Chrome for Testing.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deslop-test-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test',
    '-keyout', tmp + '/key.pem', '-out', tmp + '/cert.pem'], { stdio: 'ignore' });
  const copy = tmp + '/ext'; // so a test can change the files
  fs.cpSync(ext, copy, { recursive: true });
  const ctx = { world, ext: copy, requests: [] }; // requests: everything the browser asked for, never cleared
  const server = https.createServer({ key: fs.readFileSync(tmp + '/key.pem'), cert: fs.readFileSync(tmp + '/cert.pem') }, (req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      ctx.requests.push({ host: req.headers.host.split(':')[0], method: req.method, url: req.url, referer: req.headers.referer, body });
      const [status, type, content, extra] = answer(ctx.world, req, body);
      const wait = req.url.startsWith('/youtubei') ? ctx.world.lookupDelay :
        req.url.startsWith('/feed/channels') ? ctx.world.subscriptionDelay : 0;
      setTimeout(() => {
        res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', ...extra });
        res.end(content);
      }, wait);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const profile = tmp + '/profile';
  let browser;
  let base;

  async function launch() {
    ctx.worker = JSON.parse(fs.readFileSync(copy + '/manifest.json', 'utf8')).background.service_worker;
    fs.rmSync(profile + '/DevToolsActivePort', { force: true });
    browser = spawn(binary, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', `--load-extension=${path.resolve(copy)}`,
      '--disable-features=DisableLoadExtensionCommandLineSwitch', `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`,
      '--ignore-certificate-errors', '--no-first-run', '--no-default-browser-check', '--window-size=1200,900', `--lang=${lang}`,
      ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore', env: { ...process.env, LANGUAGE: lang.replace('-', '_') } }); // Linux reads LANGUAGE
    const port = await until(() => { try { return fs.readFileSync(profile + '/DevToolsActivePort', 'utf8').split('\n')[0]; } catch { return ''; } }, 20000);
    if (!port) throw new Error('The browser did not start');
    base = `http://127.0.0.1:${port}/json`;
    const targets = async () => (await fetch(base)).json();
    // Some browsers bring extensions of their own, so ask each worker for its name.
    const worker = await until(async () => {
      for (const t of (await targets()).filter((t) => t.url.endsWith('/' + ctx.worker))) {
        const w = await connect(t.webSocketDebuggerUrl).catch(() => null);
        const name = await w?.run(() => chrome.runtime.getManifest().short_name).catch(() => '');
        w?.close();
        if (name === NAME) return t;
      }
    }, 15000);
    if (!worker) throw new Error('The extension did not load');
    ctx.id = worker.url.split('/')[2];
    ctx.page = await connect((await targets()).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await ctx.page.cmd('Page.enable');
    const popup = await (await fetch(`${base}/new?chrome-extension://${ctx.id}/popup.html`, { method: 'PUT' })).json();
    ctx.popup = await connect(popup.webSocketDebuggerUrl);
    await until(() => ctx.popup.run(() => typeof DEFAULTS === 'object' && document.readyState === 'complete'), 10000);
    await ctx.page.cmd('Page.bringToFront');
  }
  await launch();

  ctx.get = (key) => ctx.popup.run((k) => chrome.storage.local.get(k).then((o) => o[k]), key);
  ctx.open = async (url) => {
    await ctx.page.cmd('Page.bringToFront');
    await ctx.page.cmd('Page.navigate', { url: 'https://www.youtube.com' + url });
    await until(() => ctx.page.run(() => document.readyState === 'complete' && location.host === 'www.youtube.com').catch(() => false));
  };
  ctx.visible = (id) => ctx.page.run((i) => {
    const el = document.getElementById(i);
    return !!el && el.getClientRects().length > 0;
  }, id);
  ctx.hidden = async (id, ms) => !!(await until(async () => !(await ctx.visible(id)), ms));
  ctx.reset = async (next = {}) => {
    ctx.world = Object.assign(fakeWorld(), next);
    await ctx.page.cmd('Page.navigate', { url: 'about:blank' });
    await sleep(300); // let the old page hand in its last counts
    await ctx.popup.run(async () => {
      await chrome.storage.sync.clear();
      await chrome.storage.local.clear();
    });
    await ctx.reloadExtension();
  };
  // Restarts the background worker so it forgets everything it held in memory.
  ctx.reloadExtension = async () => {
    const old = (await (await fetch(base)).json()).find((t) => t.url === `chrome-extension://${ctx.id}/${ctx.worker}`);
    if (old) await fetch(`${base}/close/${old.id}`);
    await ctx.popup.cmd('Page.reload').catch(() => {});
    await until(() => ctx.popup.run(() => typeof DEFAULTS === 'object' && document.readyState === 'complete').catch(() => false), 10000);
  };
  // Opens one of the extension's own pages in a new tab.
  ctx.extensionPage = async (name) => {
    const tab = await (await fetch(`${base}/new?chrome-extension://${ctx.id}/${name}`, { method: 'PUT' })).json();
    const p = await connect(tab.webSocketDebuggerUrl);
    await until(() => p.run(() => document.readyState === 'complete' && typeof DEFAULTS === 'object').catch(() => false), 10000);
    return { ...p, close: async () => { p.close(); await fetch(`${base}/close/${tab.id}`); } };
  };
  // Closes tabs a link opened, and says how many there were.
  ctx.closeTabs = async (part) => {
    const tabs = (await (await fetch(base)).json()).filter((t) => t.type === 'page' && t.url.includes(part));
    for (const t of tabs) await fetch(`${base}/close/${t.id}`);
    return tabs.length;
  };
  ctx.restartBrowser = async (whileClosed) => {
    await ctx.page.cmd('Browser.close').catch(() => {});
    await new Promise((r) => (browser.exitCode === null ? browser.once('exit', r) : r()));
    await whileClosed?.();
    await launch();
  };
  ctx.stop = async () => {
    browser.kill();
    await new Promise((r) => (browser.exitCode === null && browser.signalCode === null ? browser.once('exit', r) : r()));
    server.closeAllConnections();
    server.close();
    await sleep(100);
    // Windows can hold on to a closed browser's files for a moment. A leftover folder is not a failed test.
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { console.warn('Left behind: ' + tmp, e.code); }
  };
  return ctx;
}
