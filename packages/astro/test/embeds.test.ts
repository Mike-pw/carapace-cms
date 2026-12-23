import { expect, test } from 'vitest';
import { embedFor, embeds } from '../src/embeds.js';

const player = {
  sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
  allow: 'fullscreen; picture-in-picture; encrypted-media',
  referrerpolicy: 'strict-origin-when-cross-origin',
};

test('the embed list is the two default hosts, each with the fixed attributes', () => {
  expect(embeds).toEqual({ 'www.youtube-nocookie.com': player, 'player.vimeo.com': player });
});

test.each([
  'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
  'https://player.vimeo.com/video/76979871',
])('allows %s', (src) => expect(embedFor(src)).toEqual(player));

test.each([
  // An entry is an exact host. It never covers a subdomain or a parent.
  'https://youtube-nocookie.com/embed/M7lc1UVf-VE',
  'https://evil.player.vimeo.com/video/1',
  'https://www.youtube.com/embed/M7lc1UVf-VE',
  'https://player.vimeo.com.example.com/video/1',
  // Only https, and only a whole address.
  'http://player.vimeo.com/video/1',
  'https://player.vimeo.com:8443/video/1',
  '/embed/1',
  'javascript:alert(1)',
])('refuses %s', (src) => expect(embedFor(src)).toBeUndefined());
