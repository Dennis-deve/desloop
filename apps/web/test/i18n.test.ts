import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translate, pickLang, LANGS } from '../lib/i18n.ts';

test('uses the chosen language and falls back to English for anything missing', () => {
  assert.equal(translate('fr', 'signin.title'), 'Se connecter');
  assert.equal(translate('tw', 'signin.title'), 'Kɔ mu');
  assert.equal(translate('tw', 'nav.alerts'), 'Alerts'); // not translated yet: English, never blank
  assert.equal(translate('en', 'lang.label'), 'Language');
});
test('picks a language from the browser list', () => {
  assert.equal(pickLang(['fr-FR', 'en']), 'fr');
  assert.equal(pickLang(['ak']), 'tw');
  assert.equal(pickLang(['de', 'es']), 'en');
  assert.equal(pickLang([]), 'en');
});
test('every language has a label and the beta one says so', () => {
  assert.ok(LANGS.every((l) => l.label.length > 0));
  assert.ok(LANGS.find((l) => l.code === 'tw')!.label.includes('beta'));
});
