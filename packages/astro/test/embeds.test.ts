import { describe, expect, test } from 'vitest';
import { defaultEmbeds, embedAttributes, embedList, frameSrc, isEmbed, listed, withOwnFrames } from '../src/embeds.js';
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

describe('a built page may frame only what its own frames come from', () => {
  const meta = (frames: string): string => `<meta http-equiv="content-security-policy" content="object-src 'none';base-uri 'none';${frames};form-action 'self'; script-src 'self' 'strict-dynamic';">`;
  const whole = meta('frame-src https://www.youtube-nocookie.com https://player.vimeo.com');
  const frame = (src: string): string => `<iframe class="media media-embed" src="${src}" title="A film" loading="lazy"></iframe>`;

  test('a page with no frame can frame nothing', () => {
    expect(withOwnFrames(`${whole}<p>Words.</p>`, defaultEmbeds)).toBe(`${meta("frame-src 'none'")}<p>Words.</p>`);
  });

  test('a page with one keeps that host, and one with both keeps the list as it was', () => {
    const one = `${whole}${frame('https://player.vimeo.com/video/1?a=1&amp;b=2')}`;
    expect(withOwnFrames(one, defaultEmbeds)).toBe(`${meta('frame-src https://player.vimeo.com')}${frame('https://player.vimeo.com/video/1?a=1&amp;b=2')}`);
    const both = `${one}${frame('https://www.youtube-nocookie.com/embed/x')}`;
    expect(withOwnFrames(both, defaultEmbeds)).toBe(both);
  });

  test('a frame from a host that is not on the list adds nothing, and the check on the built page refuses it', () => {
    expect(withOwnFrames(`${whole}${frame('https://evil.example/x')}`, defaultEmbeds)).toContain("frame-src 'none';form-action");
  });

  test('a policy the build did not write is left alone', () => {
    const own = meta('frame-src https://maps.example');
    expect(withOwnFrames(own, defaultEmbeds)).toBe(own);
    // A longer list that starts the same way is another policy.
    const longer = meta('frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://maps.example');
    expect(withOwnFrames(longer, defaultEmbeds)).toBe(longer);
    expect(withOwnFrames('<p>No policy.</p>', defaultEmbeds)).toBe('<p>No policy.</p>');
  });

  test('a site with an empty list stays at none', () => {
    const none = meta("frame-src 'none'");
    expect(withOwnFrames(none, [])).toBe(none);
  });
});
