import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { toMarkdown } from '../src/markdown.js';
import { croppedHeight, sizesFor } from '../src/pictures.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';
import { drawnBusiness, mapLink, siteDetails } from '../src/site.js';

/** The first batch of the core's own blocks (step C7): hero, steps, stats and business. */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const said = (body: string, site?: { business: boolean }, find: FindFile = there): string[] =>
  checkPage(page(body), 'content/index.mdoc', settingsFrom(), find, site).filter(({ level }) => level === 'error').map(({ message }) => message);

describe('section, in the check', () => {
  const section = (attributes: string): string => `# A page\n\n{% section ${attributes} %}\nWords in a band.\n{% /section %}`;

  test('each tone, a middle and a picture behind the words pass, and the picture takes no alt', () => {
    for (const tone of ['plain', 'soft', 'accent', 'dark', 'solid']) expect(said(section(`tone="${tone}" align="center"`)), tone).toEqual([]);
    expect(said(section('image="./shop.jpg" focus="top"'))).toEqual([]);
  });

  test('its image is a picture file, and one that is there', () => {
    expect(said(section('image="./film.mp4"'))).toEqual([`'section' takes a picture as its image. Got './film.mp4'.`]);
    const missing = said(section('image="./shop.jpg"'), undefined, (name) => ({ path: `content/${name}`, exists: false }));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('shop.jpg');
  });

  test('a tone it doesn’t have is refused with the ones it has', () => {
    expect(said(section('tone="navy"'))).toHaveLength(1);
  });
});

describe('hero, in the check', () => {
  const hero = (attributes: string): string => `{% hero ${attributes} %}\n# Bikes fixed while you wait\n\nSince 1987.\n{% /hero %}`;

  test('a hero with words and no picture passes', () => {
    expect(said('{% hero %}\n# Bikes fixed while you wait\n\nSince 1987.\n{% /hero %}')).toEqual([]);
  });

  test('a picture needs alt text, or to be marked as decoration', () => {
    expect(said(hero('image="./shop.jpg"'))).toEqual([`'hero' has a picture with no alt text.`]);
    expect(said(hero('image="./shop.jpg" alt="The shop front"'))).toEqual([]);
    expect(said(hero('image="./shop.jpg" decorative=true'))).toEqual([]);
  });

  test('its image is a picture file, and one that is there', () => {
    expect(said(hero('image="./film.mp4" alt="A film"'))).toEqual([`'hero' takes a picture as its image. Got './film.mp4'.`]);
    const missing = said(hero('image="./shop.jpg" alt="The shop front"'), undefined, (name) => ({ path: `content/${name}`, exists: false }));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('shop.jpg');
  });

  test('a picture in public/ is a warning, as it is for media', () => {
    const warnings = checkPage(page(hero('image="/shop.jpg" alt="The shop front"')), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'warn');
    expect(warnings.map(({ message }) => message)).toEqual([expect.stringContaining(`'/shop.jpg' is a picture in public/`)]);
  });

  test('a layout or a focus it doesn’t have is refused', () => {
    expect(said(hero('layout="behind"'))).toHaveLength(1);
    expect(said(hero('focus="middle"'))).toHaveLength(1);
  });

  test('a page has one hero', () => {
    expect(said('{% hero %}\n# One\n{% /hero %}\n\n{% hero %}\nTwo\n{% /hero %}')).toEqual(['The page has a second hero.']);
    // A cover is a picture behind the words, so it needs the picture.
    expect(said('{% hero layout="cover" %}\n# One\n{% /hero %}')).toEqual([`'hero' has layout="cover" and no picture to put behind the words.`]);
    expect(said('# One\n\n{% section width="wide" %}\nWords.\n{% /section %}')).toHaveLength(1);
  });
});

describe('steps and stats, in the check', () => {
  test('steps holds one numbered list', () => {
    expect(said('# How it works\n\n{% steps %}\n1. **Book.** Online.\n1. **Ride.** Home.\n{% /steps %}')).toEqual([]);
    expect(said('# How it works\n\n{% steps %}\n- **Book.** Online.\n- **Ride.** Home.\n{% /steps %}')).toEqual([`'steps' holds one numbered list and nothing else.`]);
    expect(said('# How it works\n\n{% steps %}\nBook online, then ride home.\n{% /steps %}')).toEqual([`'steps' holds one numbered list and nothing else.`]);
  });

  test('stats holds one list, each item a figure in bold and then its label', () => {
    expect(said('# How it works\n\n{% stats %}\n- **38** years on Mill Lane\n- **4.9** out of 5\n{% /stats %}')).toEqual([]);
    expect(said('# How it works\n\n{% stats %}\n1. **38** years on Mill Lane\n{% /stats %}')).toEqual([`'stats' holds one list and nothing else.`]);
    expect(said('# How it works\n\n{% stats %}\n- **38** years on Mill Lane\n- years of work\n{% /stats %}')).toEqual([`An item in 'stats' doesn't start with its figure in bold.`]);
  });
});

describe('business', () => {
  const details = { phone: '+1 555 0100', email: 'hello@example.com', address: { street: '4 Mill Lane', city: 'Riverside', postcode: 'R1 2AB' }, hours: [{ days: ['Mon', 'Tue', 'Wed'], opens: '09:00', closes: '17:00' }] };

  test('the check refuses the block on a site whose settings have nothing for it to draw', () => {
    expect(said('# Find us\n\n{% business /%}', { business: false })).toEqual([`'business' draws the business's details, and content/site.json has none.`]);
    expect(said('# Find us\n\n{% business /%}', { business: true })).toEqual([]);
  });

  test('the link to a map is a search for the address, unless the owner names one', () => {
    const { business } = siteDetails({ business: details });
    expect(mapLink(business ?? {})).toBe('https://www.google.com/maps/search/?api=1&query=4%20Mill%20Lane%2C%20Riverside%20R1%202AB');
    expect(mapLink(siteDetails({ business: { ...details, map: 'https://maps.apple.com/?q=Riverside+Bikes' } }).business ?? {})).toBe('https://maps.apple.com/?q=Riverside+Bikes');
    expect(mapLink({ phone: '+1 555 0100' })).toBeUndefined();
  });

  test('a map that isn’t an https address stops the build in plain words', () => {
    expect(() => siteDetails({ business: { map: 'javascript:alert(1)' } })).toThrow('"map" in "business" must be an https address');
    expect(() => siteDetails({ business: { map: 'http://maps.example/x' } })).toThrow('"map" in "business" must be an https address');
  });

  test('what it draws is the same on the page and in the Markdown copy', () => {
    const drawn = drawnBusiness(siteDetails({ business: details }).business);
    expect(drawn).toEqual({
      address: ['4 Mill Lane', 'Riverside R1 2AB'],
      phone: { label: '+1 555 0100', href: 'tel:+15550100' },
      email: { label: 'hello@example.com', href: 'mailto:hello@example.com' },
      hours: ['Mon to Wed, 09:00 to 17:00'],
      map: 'https://www.google.com/maps/search/?api=1&query=4%20Mill%20Lane%2C%20Riverside%20R1%202AB',
    });
    const copy = toMarkdown(page('{% business /%}'), registry, { forms: {}, business: drawn });
    expect(copy).toContain('4 Mill Lane, Riverside R1 2AB');
    expect(copy).toContain('[+1 555 0100](tel:+15550100), [hello@example.com](mailto:hello@example.com)');
    expect(copy).toContain('- Mon to Wed, 09:00 to 17:00');
    expect(copy).toContain('[Get directions](https://www.google.com/maps/search/');
    expect(toMarkdown(page('{% business map=false /%}'), registry, { forms: {}, business: drawn })).not.toContain('Get directions');
  });

  test('a business with only a type or a profile has nothing to draw', () => {
    expect(drawnBusiness(siteDetails({ business: { type: 'BikeStore', profiles: ['https://www.instagram.com/x'] } }).business)).toBeUndefined();
    expect(drawnBusiness(undefined)).toBeUndefined();
  });
});

describe('the sizes of a picture a block crops', () => {
  test('a picture beside the words: as wide as the screen on a phone, half the row on a wide screen', () => {
    expect(sizesFor(2400, 560, 832)).toEqual({ width: 560, widths: [480, 800, 1200, 1600], sizes: '(min-width: 832px) 560px, 100vw' });
  });

  test('a file is never made bigger, and its own width is the last size', () => {
    expect(sizesFor(1000, 560, 832).widths).toEqual([480, 800, 1000]);
    expect(sizesFor(400, 560, 832)).toEqual({ width: 400, widths: [400], sizes: '(min-width: 832px) 400px, 100vw' });
  });

  test('the height follows the shape', () => {
    expect(croppedHeight(560, '4:3')).toBe(420);
    expect(croppedHeight(1152, '16:9')).toBe(648);
    expect(croppedHeight(300, '1:1')).toBe(300);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the four blocks in a built site', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-first-blocks/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const pictures = (file: string): string[] => built(file).match(/<picture>.*?<\/picture>|<img[^>]*>/g) ?? [];
  const write = (name: string, body: string): void =>
    writeFileSync(path.join(root, 'content', `${name}.mdoc`), `---\ntitle: The page named ${name}\ndescription: A page that draws the first blocks of the core, to read what the build writes for each of them.\n---\n\n${body}\n`);

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    for (const name of ['hills.jpg', 'small.jpg']) cpSync(path.join(import.meta.dirname, 'pictures', name), path.join(root, 'content', name));
    write(
      'split',
      '{% hero image="./hills.jpg" alt="Green hills" focus="top" %}\n# Bikes fixed while you wait\n\nSince 1987.\n\n{% button href="/contact/" label="Book a repair" /%}\n{% /hero %}\n\n![The same hills, further down](./hills.jpg)\n\n{% stats %}\n- **1,200** bikes a year\n- **38** years on Mill Lane\n{% /stats %}\n\n{% steps %}\n1. **Book a time.** Online or by phone.\n1. **Ride home.** Within the hour.\n{% /steps %}\n\n{% business /%}',
    );
    write('stacked', '{% hero image="./hills.jpg" alt="Green hills" layout="stacked" %}\n# Bikes fixed while you wait\n{% /hero %}');
    write('cover', '{% hero image="./hills.jpg" alt="Green hills" layout="cover" %}\n# Bikes fixed while you wait\n{% /hero %}\n\n{% section tone="accent" width="full" %}\n## Opening hours\n\nMonday to Friday.\n{% /section %}\n\n{% section %}\n## Prices\n\nFair ones.\n{% /section %}');
    write('short', '{% hero image="./small.jpg" decorative=true %}\n# Bikes fixed while you wait\n{% /hero %}');
    write('plain', '{% hero %}\n# Bikes fixed while you wait\n\nSince 1987.\n{% /hero %}');
    write('tabbed', '# Ways to book\n\n{% tab label="By phone" %}\nCall the workshop.\n{% /tab %}\n\n{% tab label="Online" %}\nPick a day.\n{% /tab %}\n\nOr drop in.\n\n{% section %}\n{% tab label="Cash" %}\nAt the desk.\n{% /tab %}\n\n{% tab label="Card" %}\nAt the desk too.\n{% /tab %}\n{% /section %}');
    write('notice', '# A notice\n\n{% callout close=true %}\nWe are closed on Monday.\n{% /callout %}');
    write(
      'sums',
      '# A party\n\n{% input name="guests" label="Guests" value=10 min=1 /%}\n\n{% calc name="cost" formula="pizzas * 14" /%}\n\n{% calc name="pizzas" formula="roundup(guests * 3 / 8)" /%}\n\nYou need {% output value="pizzas" /%} pizzas, {% output value="cost" /%} dollars.\n\n{% callout visible="guests > 20" %}\nOrder a day ahead.\n{% /callout %}\n\n{% card visible="guests <= 20" %}\nNo notice needed.\n{% /card %}\n\n{% input\n   name="size"\n   label="Size"\n   type="select"\n   options="Small: 8, Large: 12"\n   value=12 /%}\n\n{% input name="wrap" label="Gift wrap" type="checkbox" value=1 /%}\n\n{% input name="level" label="Level" type="range" value=2 min=1 max=10 /%}',
    );
    write('swirl', '# Bikes fixed while you wait\n\n![](./small.jpg){% decorative=true %}\n\nSince 1987.');
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with the first blocks didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('a page’s sums are built with their answers, their steps and one script', () => {
    const html = built('sums/index.html');
    // The field is drawn off, holding its start, and the script turns it on.
    expect(html).toMatch(/<p class="input"><label>Guests <input type="number" inputmode="decimal" value="10" min="1" step="1" data-sum="guests" disabled><\/label><\/p>/);
    // Each formula's steps wait in a template, numbered in the order to work them: pizzas, then cost.
    expect(html).toContain('<template data-calc="cost" data-steps="pizzas 14 *" data-order="1"></template>');
    expect(html).toContain('<template data-calc="pizzas" data-steps="guests 3 * 8 / roundup" data-order="0"></template>');
    expect(html).toContain('You need <output class="output" data-value="pizzas" data-format="number">4</output> pizzas, <output class="output" data-value="cost" data-format="number">56</output> dollars.');
    // What doesn't show at the start is hidden in the page itself.
    expect(html).toMatch(/<div class="callout callout-note" role="note" data-visible="guests 20 >" hidden>/);
    expect(html).toMatch(/<div class="card card-plain card-span-1" data-visible="guests 20 (?:<|&lt;)=">/);
    expect(html.match(/<script type="module"/g)).toHaveLength(1);
    // A choice, a tick box and a slider are the browser's own, each off and at its start.
    expect(html).toMatch(/<p class="input"><label>Size <select data-sum="size" disabled><option value="8">Small<\/option><option value="12" selected>Large<\/option><\/select><\/label><\/p>/);
    expect(html).toMatch(/<p class="input input-check"><label><input type="checkbox" checked data-sum="wrap" disabled> Gift wrap<\/label><\/p>/);
    expect(html).toMatch(/<p class="input"><label>Level <input type="range" value="2" min="1" max="10" step="1" data-sum="level" disabled><output class="input-value" aria-hidden="true">2<\/output><\/label><\/p>/);
    const copy = built('sums/index.md');
    expect(copy).toContain('You need 4 pizzas, 56 dollars.');
    expect(copy).toContain('No notice needed.');
    expect(copy).not.toContain('Order a day ahead.');
  });

  test('tabs written one after another are drawn as one set, each run in its own holder, with one script', () => {
    const html = built('tabbed/index.html');
    expect(html).toContain('<div class="tabs"><section class="tab"><p class="tab-label">By phone</p><p>Call the workshop.</p></section><section class="tab"><p class="tab-label">Online</p><p>Pick a day.</p></section></div>');
    expect(html).toContain('<div class="tabs"><section class="tab"><p class="tab-label">Cash</p>');
    expect(html.match(/<div class="tabs">/g)).toHaveLength(2);
    expect(html.match(/<script type="module"/g)).toHaveLength(1);
    expect(built('tabbed/index.md')).toContain('**By phone**\n\nCall the workshop.\n\n**Online**\n\nPick a day.');
  });

  test('a callout with close is drawn whole, with a hidden button named in the site’s word and one script', () => {
    const html = built('notice/index.html');
    expect(html).toMatch(/<div class="callout callout-note" role="note" data-close(="")?><p>We are closed on Monday\.<\/p><button class="callout-close" type="button" aria-label="Close" hidden><\/button><\/div>/);
    expect(html.match(/<script type="module"/g)).toHaveLength(1);
    // A page with a plain callout sends none.
    expect(built('sums/index.html')).not.toContain('callout-close');
  });

  test('a decorative picture in the page builds with an empty alt, and its word is not drawn', () => {
    const html = built('swirl/index.html');
    expect(html).toMatch(/<p><picture>.*?<img[^>]* alt(=""|(?= ))[^>]*>.*?<\/picture><\/p>/s);
    expect(html).not.toContain('decorative');
    expect(built('swirl/index.md')).not.toContain('small.jpg');
  });

  test('a hero holds the page’s heading, its words, and the picture after them', () => {
    const html = built('split/index.html');
    expect(html).toMatch(/<div class="hero hero-split"><div class="hero-words"><h1 id="[^"]+">Bikes fixed while you wait<\/h1><p>Since 1987\.<\/p><a class="button button-accent" href="\/contact\/">Book a repair<\/a><\/div><picture>/);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  test('the picture beside the words is cut to four by three by the build, in the sizes a phone and a wide screen need', () => {
    const [hero = ''] = pictures('split/index.html');
    expect(hero).toMatch(/^<picture><source srcset="[^"]+\.avif 480w, [^"]+\.avif 800w, [^"]+\.avif 1200w, [^"]+\.avif 1600w" type="image\/avif" sizes="\(min-width: 832px\) 560px, 100vw">/);
    expect(hero).toContain(' width="560" height="420"');
    expect(hero).toContain('class="hero-picture pic-4x3 pic-top"');
    expect(hero).toContain('alt="Green hills"');
    expect(hero).not.toContain('data-astro');
  });

  test('a hero’s picture is the page’s first, so it loads at once and the next one waits', () => {
    const [hero = '', next = ''] = pictures('split/index.html');
    expect(hero).toContain('fetchpriority="high"');
    expect(hero).not.toContain('loading="lazy"');
    expect(next).toContain('loading="lazy"');
    expect(next).not.toContain('fetchpriority="high"');
  });

  test('the picture under the words is sixteen by nine, as wide as the page’s widest row', () => {
    const [hero = ''] = pictures('stacked/index.html');
    expect(built('stacked/index.html')).toContain('<div class="hero hero-stacked">');
    expect(hero).toContain(' width="1152" height="648"');
    expect(hero).toContain('sizes="(min-width: 1192px) 1152px, 100vw"');
    expect(hero).toContain('class="hero-picture pic-16x9 pic-center"');
  });

  test('a cover draws the picture behind the words, as wide as the screen, and a full band says so', () => {
    const html = built('cover/index.html');
    const [hero = ''] = pictures('cover/index.html');
    expect(html).toContain('<div class="hero hero-cover">');
    expect(hero).toContain('sizes="100vw"');
    expect(hero).toContain('alt="Green hills"');
    expect(hero).toContain('fetchpriority="high"');
    expect(html).toContain('<section class="section section-accent section-full">');
    expect(html).toContain('<section class="section section-plain">');
  });

  test('a file too short for the shape is drawn narrower, never made bigger, and a decorative one has empty alt text', () => {
    const [hero = ''] = pictures('short/index.html');
    // 600 by 400, cut to four by three: 533 by 400.
    expect(hero).toContain(' width="533" height="400"');
    // Astro writes an empty alt as the attribute's name alone, which a browser reads as empty.
    expect(hero).toMatch(/ alt(?:="")?[ >]/);
    expect(hero).not.toMatch(/ alt="[^"]/);
  });

  test('a hero with no picture is its words', () => {
    expect(built('plain/index.html')).toContain('<div class="hero hero-split hero-plain"><div class="hero-words"><h1');
    expect(pictures('plain/index.html')).toEqual([]);
  });

  test('stats and steps are the page’s own lists, in a box of their own', () => {
    const html = built('split/index.html');
    expect(html).toContain('<div class="stats"><ul><li><strong>1,200</strong> bikes a year</li><li><strong>38</strong> years on Mill Lane</li></ul></div>');
    expect(html).toContain('<div class="steps"><ol><li><strong>Book a time.</strong> Online or by phone.</li><li><strong>Ride home.</strong> Within the hour.</li></ol></div>');
  });

  test('business draws the address, the phone, the email, the hours and a link to a map, from content/site.json', () => {
    const html = built('split/index.html');
    expect(html).toContain(
      '<div class="business"><address>4 Mill Lane<br>Riverside R1 2AB</address><p><a href="tel:+15550100">+1 555 0100</a><br><a href="mailto:hello@riversidebikes.example">hello@riversidebikes.example</a></p>' +
        '<ul class="business-hours"><li>Tue to Sat, 9:00 AM to 5:00 PM</li></ul><p><a class="business-map" href="https://www.google.com/maps/search/?api=1&amp;query=4%20Mill%20Lane%2C%20Riverside%20R1%202AB">Get directions</a></p></div>',
    );
    // A link and no frame: nothing of a map is loaded with the page.
    expect(html).not.toContain('<iframe');
  });

  test('the Markdown copy holds the hero’s words and picture, the lists, and the business’s details', () => {
    const copy = built('split/index.md');
    for (const line of ['# Bikes fixed while you wait', '[Book a repair](/contact/)', '- **1,200** bikes a year', '1. **Book a time.** Online or by phone.', '4 Mill Lane, Riverside R1 2AB', '- Tue to Sat, 9:00 AM to 5:00 PM', '[Get directions](']) {
      expect(copy).toContain(line);
    }
    // The hero's picture is at the address of the one the page shows. The file beside the page has no address on the built site.
    expect(copy).toMatch(/!\[Green hills\]\(\/_astro\/hills\.[\w-]+\.webp\)/);
    expect(copy).not.toContain('./hills.jpg');
    // A decorative picture says nothing, so it isn't in the copy.
    expect(built('short/index.md')).not.toContain('small.jpg');
  });
});
