// Breaks the extension on purpose, one fault at a time, and checks that the suite notices.
// `node test/faults.mjs 2/4` runs the second of four parts, so parts can run side by side.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXT } from './harness.mjs';
import { run } from './run.mjs';

// [what breaks, file, original, replacement, which test should catch it]
const FAULTS = [
  ['YouTube badge ignored', 'content.js', "return BADGED;", "return NONE;", 'hides labelled'],
  ['description label ignored', 'content.js', '? DESCRIPTION_ONLY : NONE', '? NONE : NONE', 'hides labelled'],
  ['Shorts rule removed', 'hide.css', 'html[data-yd-shorts] :is(', 'html[data-broken] :is(', 'hides labelled'],
  ['Shorts left in the narrow sidebar', 'hide.css', 'ytd-mini-guide-entry-renderer:has(', 'ytd-none:has(', 'hides labelled'],
  ['subscriptions ignored', 'content.js', 'return settings.subscribed && isSubscribed(channelId, videoId);', 'return false;', 'subscriptions'],
  ['lookups carry your account', 'content.js', "credentials: 'omit'", "credentials: 'include'", 'anonymous'],
  ['failed lookups never retried', 'content.js', 'return retryLater(card, id);', 'return;', 'recovers'],
  ['no fallback for the light request', 'content.js', 'const info = await ask(id);', 'const info = null;', 'light lookups'],
  ['checked videos stay invisible', 'hide.css', 'animation: yd-wait 1.2s;', 'opacity: 0;', 'never stay blank'],
  ['new videos not held back', 'hide.css', 'animation: yd-wait 1.2s;', '', 'never stay blank'],
  ['card channel not read', 'page.js', "card.setAttribute('data-yd-src', source)", 'void 0', 'known channels'],
  ['channel on the signed-in home page not read', 'page.js', 'dataOf(card)?.content?.lockupViewModel', 'undefined', 'known channels'],
  ['full storage not cleaned', 'worker.js', 'await tidy(2000);', '', 'storage is full'],
  ['double click opens a video', 'content.js', 'if (Date.now() > quietUntil || e.detail < 2) return;', 'return;', 'double clicks'],
  ['old checks overwrite new blocks', 'content.js', 'if (cardIds.get(card) !== id || latest.get(card) !== check) return;', 'if (cardIds.get(card) !== id) return;', 'not overwritten'],
  ['blocking contacts the submission service', 'worker.js', 'if (state) channels[id] =', "fetch('https://api.' + 'aisloplist.com', { method: 'POST', body: '{}' }).catch(() => {}); if (state) channels[id] =", 'double clicks'],
  ['old queue and history kept', 'worker.js', "chrome.storage.local.remove(['outbox', 'reports'])", 'undefined', 'upgrading'],
  ['old sending switch kept', 'worker.js', "chrome.storage.sync.remove(['autoReport', 'username'])", 'Promise.resolve()', 'upgrading'],
  ['the form link carries the channel', 'content.js', "say('openForm'), REPORT_FORM", "say('openForm'), REPORT_FORM + '&title=' + channel.handle", 'form opens'],
  ['blocking opens the form by itself', 'content.js', "  showToast(say('blocked', channel.name), ...actions);", "  showToast(say('blocked', channel.name), ...actions); toast.querySelector('a')?.click();", 'form opens'],
  ['videos counted repeatedly', 'worker.js', 'if (seen.ids[id] || ', 'if (', 'counts each'],
  ['music videos taken for playlists', 'content.js', "params.get('list') === 'RD' + id && knownChannel(card, id) ? id : null", 'null', 'music videos'],
  ['mixes taken for videos', 'content.js', "=== 'RD' + id && knownChannel(card, id) ?", "=== 'RD' + id ?", 'music videos'],
  ['words match inside other words', 'common.js', '(?<![\\\\p{L}\\\\p{N}])', '', 'words in'],
  ['words hide allowed channels', 'content.js', 'if (!channel && (word || ', "if (word) return { by: 'words', word }; if (!channel && (word || ", 'words in'],
  ['late titles ignored', 'content.js', 'if (hasWords && judged.has(el)', 'if (false && judged.has(el)', 'words in'],
  ['dates ignored', 'content.js', 'info.date < Date.now() - settings.age * DAY', 'false', 'only newer'],
  ['running streams treated as old', 'content.js', '/^started/i.test(text) ? null :', '', 'only newer'],
  ['answers without a date trusted', 'content.js', "(!settings.age || 'date' in hit)", 'true', 'only newer'],
  ['old videos hidden in search', 'content.js', "(location.pathname === '/' || location.pathname === '/watch')", 'true', 'only newer'],
  ['no reason on dimmed videos', 'hide.css', 'content: attr(data-yd-why);', 'content: "";', 'dimming'],
  ['note ignores its switch', 'content.js', 'settings.warn && slopKind(verdict)', 'slopKind(verdict)', 'a note on'],
  ['autoplay skips what you clicked', 'content.js', 'if (e.isTrusted) endedAt = 0;', '', 'skips AI'],
  ['autoplay skips in playlists', 'content.js', "&& !new URLSearchParams(location.search).has('list')", '', 'skips AI'],
  ['an old backup beats newer choices', 'worker.js', 'channels[id].at < c.at', 'true', 'backup'],
  ['asks although no filter needs it', 'content.js', 'if (settings.ai && !isKnownSubscription(channel)) await', 'await', 'asks only'],
  ['asks about channels you subscribe to', 'content.js', ' && knownSubs.has(channel?.id)', ' && false', 'asks only'],
  ['looks far ahead at once', 'content.js', "rootMargin: '100% 0px'", "rootMargin: '1500px 0px'", 'further ahead'],
  ['never looks further ahead', 'content.js', 'for (const card of ahead) checkCard(card);', '', 'further ahead'],
  ['late channels ignored', 'content.js', 'nameless.has(el) && knownChannel(el, id)', 'false', 'arrives late'],
  ['asks although switched off', 'content.js', 'if (!settings.ask) return null;', '', 'switched off'],
  ['no answer needed taken for a failure', 'content.js', 'failed = !info && settings.ask;', 'failed = !info;', 'switched off'],
  ['the open video is always looked up', 'page.js', "page.setAttribute('data-yd-watched'", "void ('data-yd-watched'", 'video page tells'],
  ['labels in the description missed on video pages', 'content.js', 'own.ai || !settings.light || !(settings.warn || settings.skip)', 'true', 'video page tells'],
  ['answers forgotten too soon', 'content.js', '? 30 * DAY : 3 * DAY', '? 3 * DAY : 3 * DAY', 'remembered'],
  ['new videos not checked again', 'content.js', '? 30 * DAY : 3 * DAY', '? 30 * DAY : 30 * DAY', 'remembered'],
  ['broken backups accepted', 'backup.js', "!['block', 'allow'].includes(c?.state)", 'false', 'backup'],
];

const [part, parts] = (process.argv[2] || '1/1').split('/').map(Number);
const chosen = FAULTS.filter((_, i) => i % parts === part - 1);
if (!chosen.length) throw new Error('Nothing to run; use a part such as 2/4');
let missed = 0;
for (const [name, file, from, to, test] of chosen) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deslop-fault-'));
  fs.cpSync(EXT, dir, { recursive: true });
  const target = path.join(dir, file);
  const source = fs.readFileSync(target, 'utf8');
  if (source.split(from).length !== 2) throw new Error(`"${name}" no longer matches ${file}; update faults.mjs`);
  fs.writeFileSync(target, source.replace(from, () => to));
  const failures = await run({ ext: dir, only: test, quiet: true });
  console.log(failures.length ? 'caught' : 'MISSED', name);
  if (!failures.length) missed++;
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${chosen.length - missed} of ${chosen.length} faults caught`);
process.exit(missed ? 1 : 0);
