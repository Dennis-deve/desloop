import { test } from 'node:test';
import assert from 'node:assert/strict';
import { videoEmbed } from '../lib/video.ts';

test('uses the privacy-friendly YouTube host', () => {
  assert.deepEqual(videoEmbed('https://youtu.be/abc123'), { kind: 'iframe', src: 'https://www.youtube-nocookie.com/embed/abc123' });
  assert.equal(videoEmbed('https://www.youtube.com/watch?v=abc123')?.src, 'https://www.youtube-nocookie.com/embed/abc123');
});
test('handles Vimeo and files, refuses the rest', () => {
  assert.equal(videoEmbed('https://vimeo.com/987')?.src, 'https://player.vimeo.com/video/987');
  assert.equal(videoEmbed('https://x.org/a.mp4')?.kind, 'file');
  assert.equal(videoEmbed('http://youtu.be/abc'), null);
  assert.equal(videoEmbed('https://evil.com/page'), null);
});
