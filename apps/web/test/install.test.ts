import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseAction, detectOs } from '../lib/install.ts';

test('detects the system', () => {
  assert.equal(detectOs('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'ios');
  assert.equal(detectOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5), 'ios'); // iPad
  assert.equal(detectOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0), 'mac');
  assert.equal(detectOs('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'android');
  assert.equal(detectOs('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectOs('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
});
test('a hosted https installer becomes a one-click download', () => {
  const a = chooseAction('windows', false, { windows: 'https://files.example.com/desloop-setup.exe' });
  assert.equal(a.kind, 'file');
  assert.equal(chooseAction('windows', false, { windows: 'http://insecure.example.com/x.exe' }).kind, 'none');
});
test('otherwise the browser install prompt, iPhone steps, or nothing', () => {
  assert.equal(chooseAction('android', true, {}).kind, 'prompt');
  assert.equal(chooseAction('android', false, {}).kind, 'none');
  assert.equal(chooseAction('ios', false, {}).kind, 'ios-steps');
});
