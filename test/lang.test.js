import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLang } from '../src/i18n/index.js';

test('a Hong Kong, Macau or Taiwan device opens in Traditional Chinese even with an English browser', () => {
  for (const tz of ['Asia/Hong_Kong', 'Asia/Macau', 'Asia/Taipei']) {
    assert.equal(detectLang(['en-US'], tz), 'zh-Hant');
    assert.equal(detectLang([], tz), 'zh-Hant');
    assert.equal(detectLang(['en-GB', 'en'], tz), 'zh-Hant');
  }
});

test('a mainland China device opens in Simplified Chinese, a Japan device in Japanese', () => {
  assert.equal(detectLang(['en-US'], 'Asia/Shanghai'), 'zh-Hans');
  assert.equal(detectLang(['en-US'], 'Asia/Urumqi'), 'zh-Hans');
  assert.equal(detectLang(['en-US'], 'Asia/Tokyo'), 'ja');
});

test('an explicit browser language wins over the region', () => {
  assert.equal(detectLang(['ja'], 'Asia/Hong_Kong'), 'ja');
  assert.equal(detectLang(['zh-CN'], 'Asia/Hong_Kong'), 'zh-Hans');
  assert.equal(detectLang(['zh-Hant-TW'], 'Asia/Shanghai'), 'zh-Hant');
  assert.equal(detectLang(['zh-HK', 'en-US'], 'America/New_York'), 'zh-Hant');
});

test('a bare "zh" takes its script from the region, and defaults to Simplified', () => {
  assert.equal(detectLang(['zh'], 'Asia/Hong_Kong'), 'zh-Hant');
  assert.equal(detectLang(['zh'], 'Asia/Shanghai'), 'zh-Hans');
  assert.equal(detectLang(['zh'], 'America/Los_Angeles'), 'zh-Hans');
});

test('elsewhere the answer is English, whatever unsupported languages come first', () => {
  assert.equal(detectLang(['en-US'], 'America/New_York'), 'en');
  assert.equal(detectLang(['fr-FR'], 'Europe/Paris'), 'en');
  assert.equal(detectLang(['fr-FR', 'en'], 'Asia/Hong_Kong'), 'zh-Hant');
  assert.equal(detectLang(undefined, undefined), 'en');
});
