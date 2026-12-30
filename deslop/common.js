// Shared by the content script, the menu and the backup and recap pages.
// age: hide videos older than this many days, 0 = off. ask: may look videos up on YouTube.
const DEFAULTS = {
  shorts: true, ai: true, light: true, community: true, subscribed: true,
  dim: false, warn: true, skip: false, age: 0, ask: true,
};
const AGES = [0, 7, 30, 180, 365, 730, 1825];
const MAX_WORDS = 200;
const MAX_WORD_LENGTH = 60;

// AiSList's own form. Deslop only links to it: nothing about the channel is added to the address.
const REPORT_FORM = 'https://github.com/Override92/AiSList/issues/new?template=report-ai-channel.md';

// ---------- Texts, from _locales ----------

const say = (key, ...values) => chrome.i18n.getMessage(key, values.map(String));
const sayCount = (key, n, ...values) =>
  say(`${key}_${new Intl.PluralRules(say('lang')).select(n) === 'one' ? 'one' : 'other'}`, ...values);

function translatePage() {
  document.documentElement.lang = say('lang');
  for (const el of document.querySelectorAll('[data-say]')) el.textContent = say(el.dataset.say);
  for (const el of document.querySelectorAll('[data-say-label]')) el.setAttribute('aria-label', say(el.dataset.sayLabel));
  for (const el of document.querySelectorAll('[data-say-hint]')) el.placeholder = say(el.dataset.sayHint);
}

// ---------- Words ----------

const cleanWord = (word) => String(word).normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, MAX_WORD_LENGTH).trim();
const foldText = (text) => cleanSpaces(text).toLowerCase();
const cleanSpaces = (text) => String(text).normalize('NFKC').replace(/\s+/g, ' ');

// Whole words only, so "AI" does not match "rain". Scripts without spaces match anywhere.
function wordMatcher(words) {
  const tests = words.map((word) => {
    const escaped = foldText(word).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const spaceless = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word);
    return [word, new RegExp(spaceless ? escaped : `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u')];
  });
  return (title) => {
    const text = foldText(title);
    return tests.find(([, test]) => test.test(text))?.[0];
  };
}

// ---------- Days ----------

function dayKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const slopIn = (c = {}) => (c.ai || 0) + (c.community || 0) + (c.mine || 0) + (c.words || 0);
