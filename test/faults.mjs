// Breaks the extension on purpose, one fault at a time, and checks that the suite notices.
// `node test/faults.mjs 2/4` runs the second of four parts, so parts can run side by side.
// `node test/faults.mjs 1/1 instagram` does the same for the Instagram extension.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXT } from './harness.mjs';
import { run } from './run.mjs';
import { run as runInstagram, EXT as INSTAGRAM } from './instagram.mjs';

// [what breaks, file, original, replacement, which test should catch it]
const FAULTS = [
  ['YouTube badge ignored', 'content.js', "return BADGED;", "return NONE;", 'hides labelled'],
  ['description label ignored', 'content.js', '? DESCRIPTION_ONLY : NONE', '? NONE : NONE', 'hides labelled'],
  ['Shorts rule removed', 'hide.css', 'html[data-yd-shorts] :is(', 'html[data-broken] :is(', 'hides labelled'],
  ['subscriptions ignored', 'content.js', 'return settings.subscribed && isSubscribed(channelId, videoId);', 'return false;', 'subscriptions'],
  ['lookups carry your account', 'content.js', "credentials: 'omit'", "credentials: 'include'", 'anonymous'],
  ['failed lookups never retried', 'content.js', 'return retryLater(card, id);', 'return;', 'recovers'],
  ['no fallback for the light request', 'content.js', 'const info = await ask(id);', 'const info = null;', 'light lookups'],
  ['checked videos stay invisible', 'hide.css', 'animation: yd-wait 1.2s;', 'opacity: 0;', 'never stay blank'],
  ['new videos not held back', 'hide.css', 'animation: yd-wait 1.2s;', '', 'never stay blank'],
  ['card channel not read', 'page.js', "card.setAttribute('data-yd-src', source)", 'void 0', 'known channels'],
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
  ['words hide allowed channels', 'content.js', "if (!channel && word) {", "if (word) return { by: 'words', word }; if (0) {", 'words in'],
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
  ['broken backups accepted', 'backup.js', "!['block', 'allow'].includes(c?.state)", 'false', 'backup'],
];

const INSTAGRAM_FAULTS = [
  ['post label ignored', 'page.js', "if (label && !/^none$/i.test(label.gen_ai_detection_method || '')) return true;", '', 'in the feed'],
  ['account label ignored', 'page.js', 'user.aigm_account_label_info?.is_enabled === true', 'false', 'in the feed'],
  ['"NONE" taken for a label', 'page.js', "!/^none$/i.test(label.gen_ai_detection_method || '')", 'true', 'in the feed'],
  ['later posts not read', 'page.js', 'read(this.responseText)', 'void 0', 'in Explore'],
  ['several values per answer not read', 'page.js', "return t.split('\\n');", 'return [];', 'in Explore'],
  ['caught posts flash up', 'content.js', 'requestAnimationFrame(go);', '', 'never seen'],
  ['following ignored', 'content.js', 'if (settings.followed && post.followed) return null;', '', 'in the feed'],
  ['following cannot be switched off', 'content.js', 'settings.followed && post.followed', 'post.followed', 'accounts you follow'],
  ['Reels switch ignored', 'content.js', 'settings.reels && post.reel', 'false', 'Reels switch'],
  ['Reels player emptied', 'content.js', 'post.reel && !inReels()', 'post.reel', 'Reels player'],
  ['Reels player not filtered', 'content.js', 'if (inReels()) {', 'if (false) {', 'Reels player'],
  ['profiles filtered', 'content.js', "filtering = location.pathname === '/' ||", 'filtering = true ||', 'profiles'],
  ['opened post hidden', 'content.js', `!filtering || !!el.closest('[role="dialog"]')`, '!filtering', 'opening a post'],
  ['profiles not faded', 'hide.css', 'html [data-di-mark="fade"]', 'html [data-di-none]', 'profiles'],
  ['opened post without a reason', 'hide.css', 'html [data-di-mark] {', 'html [data-di-none] {', 'opening a post'],
  ['double click blocks twice', 'content.js', 'quietUntil = Date.now() + 1200;', '', 'double clicks'],
  ['own block loses to following', 'content.js', "if (mine === 'block') return { kind: 'mine' };", "if (mine === 'block' && !post.followed) return { kind: 'mine' };", 'your block'],
  ['words ignored', 'content.js', "if (word) return { kind: 'words', word };", '', 'words in'],
  ['dimmed without a reason', 'hide.css', 'content: attr(data-di-why);', "content: '';", 'dimming'],
  ['posts counted twice', 'worker.js', 'if (seen.ids[id] ||', 'if (', 'counts'],
  ['open tabs lose the reason after an update', 'content.js', "reason ? whyText(reason) : undefined", "reason ? say('whyAi') : undefined", 'survives'],
  ['no word that a tab is out of date', 'content.js', 'if (!chrome.runtime?.id) askToRefresh();', '', 'survives'],
  ['dimmed Reels clear under the pointer', 'hide.css', 'html:not([data-di-player]) &:is', '&:is', 'fading in'],
  ['reason not on the picture', 'content.js', '  placeReasons();', '', 'fading in'],
  ['cropped pictures ignored', 'content.js', 'top: Math.max(picture.top, outer.top)', 'top: picture.top', 'profiles'],
  ['Block slop covers the reason', 'content.js', '? 32 : 0', '? 0 : 0', 'fading in'],
  ['Dim only hides', 'popup.js', 'dim: { ai: true, dim: true }', 'dim: { ai: true, dim: false }', 'show, dim'],
  ['Show still hides', 'popup.js', 'show: { ai: false,', 'show: { ai: true,', 'show, dim'],
  ['the menu forgets Dim', 'popup.js', "settings.dim ? 'dim' : 'hide'", "'hide'", 'show, dim'],
  ['words dimmed instead of hidden', 'hide.css', 'html[data-di-on] [data-di-hide="words"],', '', 'words in'],
];

const [part, parts] = (process.argv[2] || '1/1').split('/').map(Number);
const instagram = process.argv[3] === 'instagram';
const chosen = (instagram ? INSTAGRAM_FAULTS : FAULTS).filter((_, i) => i % parts === part - 1);
if (!chosen.length) throw new Error('Nothing to run; use a part such as 2/4');
let missed = 0;
for (const [name, file, from, to, test] of chosen) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deslop-fault-'));
  fs.cpSync(instagram ? INSTAGRAM : EXT, dir, { recursive: true });
  const target = path.join(dir, file);
  const source = fs.readFileSync(target, 'utf8');
  if (source.split(from).length !== 2) throw new Error(`"${name}" no longer matches ${file}; update faults.mjs`);
  fs.writeFileSync(target, source.replace(from, () => to));
  const failures = await (instagram ? runInstagram : run)({ ext: dir, only: test, quiet: true });
  console.log(failures.length ? 'caught' : 'MISSED', name);
  if (!failures.length) missed++;
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${chosen.length - missed} of ${chosen.length} faults caught`);
process.exit(missed ? 1 : 0);
