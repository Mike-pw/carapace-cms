import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { serviceChanges, servicesIn } from '../src/services.js';
import { statement } from '../src/statement.js';

/** The settings file on the statement (step L5, point 6): every host a change adds or takes out, with what it is for. */

const site = (settings?: unknown): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-services-'));
  if (settings !== undefined) writeFileSync(path.join(root, 'carapace.settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings));
  return root;
};
const token = 'a'.repeat(32);

describe('what a settings file says about the services a site reaches', () => {
  test('a site with no file, or a broken one, has the two hosts every site starts with and no analytics', () => {
    const starts = { embeds: ['www.youtube-nocookie.com', 'player.vimeo.com'] };
    expect(servicesIn(site())).toEqual(starts);
    expect(servicesIn(site('{ not json'))).toEqual(starts);
    expect(servicesIn(site({ forms: {} }))).toEqual(starts);
  });

  test('its own list takes the place of the two, and the analytics token is read', () => {
    expect(servicesIn(site({ embeds: ['maps.example.com', 'maps.example.com'], analytics: { cloudflare: token } }))).toEqual({ embeds: ['maps.example.com'], analytics: token });
  });
});

describe('what a change does to them', () => {
  test('nothing changed says nothing', () => {
    expect(serviceChanges(servicesIn(site()), servicesIn(site({ embeds: ['player.vimeo.com', 'www.youtube-nocookie.com'] })))).toEqual([]);
  });

  test('a host added and a host taken out are each named, with what a frame is', () => {
    const lines = serviceChanges(servicesIn(site()), servicesIn(site({ embeds: ['player.vimeo.com', 'book.example.com'] })));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('**A page may now show a frame from `book.example.com`.**');
    expect(lines[0]).toContain('That site sees each visitor');
    expect(lines[1]).toContain('may no longer show a frame from `www.youtube-nocookie.com`');
  });

  test('analytics turned on names its two hosts and never the token', () => {
    const [line, ...rest] = serviceChanges(servicesIn(site()), servicesIn(site({ analytics: { cloudflare: token } })));
    expect(rest).toEqual([]);
    expect(line).toContain('**Every page now loads Cloudflare Web Analytics.**');
    expect(line).toContain('`static.cloudflareinsights.com` and `cloudflareinsights.com`');
    expect(line).not.toContain(token);
  });

  test('a changed token and analytics turned off are said too', () => {
    const on = servicesIn(site({ analytics: { cloudflare: token } }));
    expect(serviceChanges(on, servicesIn(site({ analytics: { cloudflare: 'b'.repeat(32) } })))[0]).toContain('**The token for Cloudflare Web Analytics changed.**');
    expect(serviceChanges(on, servicesIn(site()))[0]).toContain('no longer load Cloudflare Web Analytics');
  });
});

describe('on the statement', () => {
  test('the lines sit under a heading of their own, and a change with none has no such heading', () => {
    const input = { changed: ['carapace.settings.json'], pages: 3, errors: 0, warnings: 0, problems: [] };
    const text = statement({ ...input, services: ['- **A page may now show a frame from `book.example.com`.**'] });
    expect(text).toContain('### Other sites this one may reach\n\n- **A page may now show a frame from `book.example.com`.**');
    expect(text.indexOf('### Other sites')).toBeLessThan(text.indexOf('### What the checks found'));
    expect(statement(input)).not.toContain('Other sites this one may reach');
  });
});
