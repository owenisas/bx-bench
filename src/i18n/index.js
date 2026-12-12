// Tiny i18n layer: dotted-key lookup with English fallback, number formatting,
// plural forms, localized part text and the static-text applier for index.html.
import { BLADES, RATCHETS, BITS, modeOf } from '../sim/parts.js';
import en from './en.js';

export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'zh-Hant', name: '繁體中文' },
  { id: 'zh-Hans', name: '简体中文' },
  { id: 'ja', name: '日本語' },
];
// English ships with the app; the others are fetched the first time they are chosen
const DICT = { en };
const LOADERS = { 'zh-Hant': () => import('./zh-Hant.js'), 'zh-Hans': () => import('./zh-Hans.js'), ja: () => import('./ja.js') };
const load = (id) => (DICT[id] ? Promise.resolve() : LOADERS[id]().then((m) => { DICT[id] = m.default; }));
const LOCALE = { en: 'en-US', 'zh-Hant': 'zh-Hant', 'zh-Hans': 'zh-Hans', ja: 'ja' };
const STORE = 'bxbench.lang';
const valid = (id) => LANGS.some((l) => l.id === id);

// Region from the device's time zone: no network call and no location prompt.
const REGION_LANG = {
  'Asia/Hong_Kong': 'zh-Hant', 'Asia/Macau': 'zh-Hant', 'Asia/Taipei': 'zh-Hant',
  'Asia/Shanghai': 'zh-Hans', 'Asia/Chongqing': 'zh-Hans', 'Asia/Harbin': 'zh-Hans', 'Asia/Urumqi': 'zh-Hans',
  'Asia/Tokyo': 'ja',
};
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };

// A saved choice wins elsewhere. Otherwise: an explicit Chinese or Japanese browser language wins; a bare "zh" takes
// its script from the region; English (or nothing) yields to the region, so a Hong Kong browser set to en-US opens in
// Traditional Chinese. Outside those regions the answer is English.
export function detectLang(prefs, tz) {
  const region = REGION_LANG[tz];
  for (const raw of prefs || []) {
    const l = String(raw || '').toLowerCase();
    if (l.startsWith('zh')) {
      if (/hant|-tw|-hk|-mo/.test(l)) return 'zh-Hant';
      if (/hans|-cn|-sg/.test(l)) return 'zh-Hans';
      return region === 'zh-Hant' || region === 'zh-Hans' ? region : 'zh-Hans';
    }
    if (l.startsWith('ja')) return 'ja';
    if (l.startsWith('en')) return region || 'en';
  }
  return region || 'en';
}
const detect = () => detectLang((typeof navigator !== 'undefined' && (navigator.languages?.length ? navigator.languages : [navigator.language])) || [], zone());

let current = (() => {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch { /* storage unavailable */ }
  return valid(saved) ? saved : detect();
})();
if (typeof document !== 'undefined') document.documentElement.lang = current;
const listeners = new Set();

export const getLang = () => current;
export function setLang(id) {
  if (!valid(id) || id === current) return Promise.resolve();
  return load(id).then(() => {
    current = id;
    try { localStorage.setItem(STORE, id); } catch { /* storage unavailable */ }
    if (typeof document !== 'undefined') document.documentElement.lang = id;
    for (const fn of listeners) fn(id);
  }, () => { /* offline: stay on the current language */ });
}
// the language to start in is ready before anything is drawn
if (current !== 'en') await load(current).catch(() => { current = 'en'; if (typeof document !== 'undefined') document.documentElement.lang = 'en'; });
export const onLangChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

function find(lang, key) {
  let o = DICT[lang];
  for (const k of key.split('.')) { if (o == null || typeof o !== 'object') return undefined; o = o[k]; }
  return typeof o === 'string' ? o : undefined;
}
const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

// t('deck.player', { n: 1 }). Missing in this language: English. Missing there too: `fallback`, else the key.
export function t(key, vars, fallback) {
  const s = find(current, key) ?? find('en', key);
  return s === undefined ? (fallback ?? key) : fill(s, vars);
}
// Escape a string for use inside a double-quoted HTML attribute.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const ta = (key, vars, fallback) => esc(t(key, vars, fallback));

const nf = new Map();
export function num(n, digits = 0) {
  const k = `${current}:${digits}`;
  let f = nf.get(k);
  if (!f) nf.set(k, f = new Intl.NumberFormat(LOCALE[current], { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return f.format(n);
}
// A number with its unit, from the `unit.*` templates: unit('mm', 12.3, 1) -> "12.3 mm"
export const unit = (u, n, digits = 0) => t(`unit.${u}`, { n: num(n, digits) });

// plural('verdict.takes', 2, { name, points }): key.one / key.other by the language's plural rules.
export function plural(key, n, vars) {
  for (const lang of current === 'en' ? ['en'] : [current, 'en']) {
    const cat = new Intl.PluralRules(LOCALE[lang]).select(n);
    const s = find(lang, `${key}.${cat}`) ?? find(lang, `${key}.other`);
    if (s !== undefined) return fill(s, { n, ...vars });
  }
  return key;
}

// Part text: this language's `parts.<kind>.<id>.name|note|rule`, else the English on the part itself.
const partText = (kind, part, field) => find(current, `parts.${kind}.${part.id}.${field}`) ?? part[field];
export const partName = (kind, part) => partText(kind, part, 'name');
export const partNote = (kind, part) => partText(kind, part, 'note');
export const partRule = (part) => partText('blade', part, 'rule');
export const partGimmick = (part) => partText('blade', part, 'gimmick');
export const typeName = (type) => find(current, `types.${type}`) ?? type;

// Same format as buildName() in sim/parts.js, with the localized blade name.
export function buildLabel(build) {
  const blade = BLADES[build.blade], bladeName = partName('blade', blade), bit = BITS[build.bit];
  const name = blade.integrated ? `${bladeName} ${bit.short}` : `${bladeName} ${blade.cx || ''}${RATCHETS[build.ratchet].name}${bit.short}`;
  // a blade set by hand to other than its usual setting says so (Hells Nether with its ring low)
  const mode = modeOf(build);
  return mode ? t(`mode.${blade.id}.inName.${mode}`, { name }, name) : name;
}

// Static text: data-i18n="key" sets textContent, data-i18n-attr="aria-label:key;title:key2" sets attributes,
// data-i18n-vars='{"n":1}' supplies placeholders. With the whole document it also sets title and meta description.
export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n, vars(el));
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const i = pair.indexOf(':');
      if (i > 0) el.setAttribute(pair.slice(0, i).trim(), t(pair.slice(i + 1).trim(), vars(el)));
    }
  }
  if (root === document) {
    document.title = t('page.title');
    const m = document.querySelector('meta[name="description"]');
    if (m) m.setAttribute('content', t('page.description'));
  }
}
function vars(el) { try { return el.dataset.i18nVars ? JSON.parse(el.dataset.i18nVars) : undefined; } catch { return undefined; } }
