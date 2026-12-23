import { expect, test } from 'vitest';
import { defaultEmbeds, embedAttributes, embedList, frameSrc, isEmbed, listed } from '../src/embeds.js';
import carapace from '../src/index.js';

test('the default embed list is the two hosts in YouTube’s and Vimeo’s embed code', () => {
  expect(defaultEmbeds).toEqual(['www.youtube-nocookie.com', 'player.vimeo.com']);
  expect(embedList()).toEqual(defaultEmbeds);
});

test('every embed gets the same fixed attributes', () => {
  expect(embedAttributes).toEqual({
    sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
    allow: 'fullscreen; picture-in-picture; encrypted-media',
    referrerpolicy: 'strict-origin-when-cross-origin',
  });
});

test.each([
  'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
  'https://player.vimeo.com/video/76979871',
])('allows %s', (src) => expect(isEmbed(src, defaultEmbeds)).toBe(true));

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
])('refuses %s', (src) => expect(isEmbed(src, defaultEmbeds)).toBe(false));

test('a site sets its own list, which replaces the default', () => {
  expect(carapace({ embeds: ['player.vimeo.com', 'www.loom.com'] }).settings.embeds).toEqual([
    'player.vimeo.com',
    'www.loom.com',
  ]);
  expect(carapace({ embeds: [] }).settings.embeds).toEqual([]);
  expect(carapace().settings.embeds).toEqual(defaultEmbeds);
});

test.each([
  // A wildcard can come later, and it would have to be written out. Today an entry is one host.
  '*.example.com',
  'https://player.vimeo.com',
  'player.vimeo.com/video',
  'player.vimeo.com:8443',
  'Player.Vimeo.com',
  'localhost',
  '',
])('the integration refuses %s as an embed host', (host) => {
  expect(() => carapace({ embeds: [host] })).toThrow(
    `An entry in the embed list is one exact host, in lower case, such as 'player.vimeo.com'. Got '${host}' instead.`,
  );
});

test('frame-src is written from the list', () => {
  expect(frameSrc(defaultEmbeds)).toBe('frame-src https://www.youtube-nocookie.com https://player.vimeo.com');
  expect(frameSrc(['www.loom.com'])).toBe('frame-src https://www.loom.com');
  expect(frameSrc([])).toBe("frame-src 'none'");
});

test('a message lists the hosts the way a sentence does', () => {
  expect(listed([])).toBe('no host');
  expect(listed(['a.example'])).toBe('a.example');
  expect(listed(defaultEmbeds)).toBe('www.youtube-nocookie.com and player.vimeo.com');
  expect(listed(['a.example', 'b.example', 'c.example'])).toBe('a.example, b.example and c.example');
});
