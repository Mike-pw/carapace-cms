import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import Markdoc, { type Config } from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
import carapaceMarkdoc, { componentFile } from '../src/markdoc/index.js';
import { inlineTags, markdocOwnTags, tagSchemas } from '../src/markdoc/schema.js';
import { namedBlocks, registry } from '../src/registry/index.js';
import { isSafeLink, isSafeUrl, linkRule, urlRule } from '../src/url.js';

const tags = tagSchemas(registry);
// Markdoc only renders a tag that has `render`. Astro puts the component there.
const config: Config = {
  tags: Object.fromEntries(Object.entries(tags).map(([name, tag]) => [name, { ...tag, render: name }])),
};

/** Every problem Markdoc finds in a page, as `id: message`. */
const problems = (source: string, variables?: Record<string, unknown>): string[] =>
  Markdoc.validate(Markdoc.parse(source), { ...config, ...(variables && { variables }) }).map(
    ({ error }) => `${error.id}: ${error.message}`,
  );

const block = (opening: string, name = opening.split(' ')[0]): string =>
  `{% ${opening} %}\nText.\n{% /${name} %}\n`;

describe('the schema is the registry', () => {
  test('one tag per entry, with the same attributes', () => {
    expect(Object.keys(tags).sort()).toEqual(Object.keys(registry).sort());
    for (const [name, entry] of Object.entries(registry)) {
      // A block that lays the page out takes a name of the site's own as well, which no entry declares.
      expect(Object.keys(tags[name]?.attributes ?? {}), name).toEqual([...Object.keys(entry.attributes), ...(namedBlocks.includes(name) ? ['class'] : [])]);
      expect(tags[name]?.selfClosing, name).toBe(entry.children === 'none');
    }
  });

  test('an attribute keeps its type, values, default and whether it is required', () => {
    expect(tags.grid?.attributes?.columns).toEqual({
      type: Number,
      required: false,
      description: 'How many columns on a wide screen.',
      matches: [2, 3, 4],
      default: 3,
    });
    expect(tags.hero?.attributes?.decorative).toMatchObject({ type: Boolean, default: false });
    expect(tags.figure?.attributes?.caption).toMatchObject({ type: String, required: true });
    expect(tags.figure?.attributes?.caption).not.toHaveProperty('matches');
    expect(tags.figure?.attributes?.caption).not.toHaveProperty('default');
  });

  test.each(Object.keys(registry))('the %s example is valid', (name) => {
    expect(problems(registry[name]?.example ?? '')).toEqual([]);
  });

  test('defaults reach the component', () => {
    const page = Markdoc.transform(Markdoc.parse(block('card')), config);
    expect(JSON.parse(JSON.stringify(page)).children[0]).toMatchObject({
      name: 'card',
      attributes: { tone: 'plain', span: 1 },
    });
  });
});

describe('what the schema refuses', () => {
  test('a tag outside the registry', () => {
    expect(problems(block('accordion'))).toEqual(["tag-undefined: Undefined tag: 'accordion'"]);
  });

  test('an attribute the entry does not declare', () => {
    expect(problems(block('card colour="red"', 'card'))).toEqual([
      "attribute-undefined: Invalid attribute: 'colour'",
    ]);
  });

  test('class and id, which Markdoc accepts on every tag', () => {
    const refused = [
      "attribute-undefined: Invalid attribute: 'class'",
      "attribute-undefined: Invalid attribute: 'id'",
    ];
    expect(problems(block('callout class="big" id="one"', 'callout'))).toEqual(refused);
    expect(problems(block('callout .big #one', 'callout'))).toEqual(refused);
    // A card lays the page out, so it takes a name. An id is still refused.
    expect(problems(block('card .big #one', 'card'))).toEqual(["attribute-undefined: Invalid attribute: 'id'"]);
  });

  test('a value outside the allowed ones', () => {
    expect(problems(block('grid columns=5', 'grid'))).toEqual([
      "attribute-value-invalid: Attribute 'columns' must match one of [2,3,4]. Got '5' instead.",
    ]);
    expect(problems(block('callout type="danger"', 'callout'))).toEqual([
      `attribute-value-invalid: Attribute 'type' must match one of ["note","tip","warning","error"]. Got 'danger' instead.`,
    ]);
  });

  test('a value of the wrong type', () => {
    expect(problems(block('grid columns="3"', 'grid'))[0]).toBe(
      "attribute-type-invalid: Attribute 'columns' must be type of 'Number'",
    );
  });

  test('a missing required attribute', () => {
    expect(problems('{% embed alt="A tour" /%}\n')).toEqual([
      "attribute-missing-required: Missing required attribute: 'src'",
    ]);
  });

  test('a block written on one line, which would sit inside a <p>', () => {
    expect(problems('{% card %}Text.{% /card %}\n')).toEqual([
      "tag-placement-invalid: 'card' tag should be block",
    ]);
    // An icon belongs inside text, and may also stand on its own line.
    expect(inlineTags).toEqual(['icon', 'badge', 'output']);
    expect(problems('Free {% icon name="check" /%} delivery.\n\n{% icon name="check" /%}\n')).toEqual([]);
  });

  test('content inside a block that takes none', () => {
    expect(problems(block('embed src="./tour.mp4" alt="A tour"', 'embed'))).toEqual([
      "tag-selfclosing-has-children: 'embed' tag should be self-closing",
    ]);
  });

  test('an icon Lucide does not have, with the closest name', () => {
    expect(problems('{% icon name="rocket-ship" /%}\n')).toEqual([
      "attribute-value-invalid: Attribute 'name' of icon must be a Lucide icon. " +
        "Got 'rocket-ship' instead. Did you mean 'rocket'?",
    ]);
    expect(problems('{% icon name="arow-right" /%}\n')[0]).toContain("Did you mean 'arrow-right'?");
    // Lucide's current names and its older names both work.
    expect(problems('{% icon name="house" /%}\n{% icon name="alert-circle" /%}\n')).toEqual([]);
  });
});

describe('the url type', () => {
  const safe = [
    '/pricing/',
    '/',
    './workshop.jpg',
    '../workshop.jpg',
    'workshop.jpg',
    './a (1).jpg',
    '#opening-hours',
    '?page=2',
    'https://example.com/a?b=c#d',
    'http://example.com',
    'HTTPS://EXAMPLE.COM/',
  ];
  const unsafe = [
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'data:image/png;base64,AAAA',
    'vbscript:msgbox(1)',
    'blob:https://example.com/1',
    'file:///etc/passwd',
    'mailto:someone@example.com',
    'https:example.com',
    'https://',
    '//example.com/a',
    '/\\example.com/a',
    '',
  ];

  test.each(safe)('allows %j', (value) => expect(isSafeUrl(value)).toBe(true));
  test.each(unsafe)('refuses %j', (value) => expect(isSafeUrl(value)).toBe(false));

  // A link also takes a phone number and an email address, whole and nothing after them.
  test.each(['tel:+15550100', 'tel:555-0100', 'tel:+44(0)20.7946.0000', 'mailto:hello@example.com', 'mailto:first.last+shop@mail.example.co.uk', 'mailto:hello@example.com?subject=Table%20for%20two', ...safe])(
    'a link allows %j',
    (value) => expect(isSafeLink(value)).toBe(true),
  );
  test.each([
    'tel:', 'tel:+', 'tel:call-me', 'tel:+1555 0100', 'tel:+15550100;javascript:alert(1)', 'TEL:+15550100',
    'mailto:', 'mailto:hello', 'mailto:hello@example', 'mailto:hello@example.com?body=Send%20money', 'mailto:hello@example.com?subject=Hi&body=Send', 'mailto:hello@example.com?subject=Hi%0ABcc:x@example.com', 'mailto:hello@example.com?subject=a b', 'mailto:hello@example.com?subject=', 'mailto:a@b.com,c@d.com', 'mailto:hello@example.com\n',
    'sms:+15550100', 'javascript:tel:+15550100', ' tel:+15550100',
    ...unsafe.filter((value) => value !== 'mailto:someone@example.com'),
  ])('a link refuses %j', (value) => expect(isSafeLink(value)).toBe(false));

  test('a source is never a phone number or an email address: only an attribute a visitor follows takes them', () => {
    expect(isSafeUrl('tel:+15550100')).toBe(false);
    expect(isSafeUrl('mailto:hello@example.com')).toBe(false);
    expect(registry.embed?.attributes.src?.type).toBe('url');
    expect(problems('{% embed src="tel:+15550100" alt="x" /%}\n').join('\n')).toContain(`Attribute 'src' must be ${urlRule}. Got 'tel:+15550100' instead.`);
    expect(problems('{% button href="tel:+15550100" label="Call us" /%}\n')).toEqual([]);
    expect(problems('{% card href="mailto:hello@example.com" %}\nWrite to us.\n{% /card %}\n')).toEqual([]);
  });

  test('every url attribute refuses javascript: and data: when the page is checked', () => {
    const urls = Object.entries(registry).flatMap(([name, entry]) =>
      Object.entries(entry.attributes)
        .filter(([, attribute]) => attribute.type === 'url' || attribute.type === 'link')
        .map(([attribute]) => [name, attribute] as const),
    );
    expect(urls).toEqual([
      ['section', 'image'],
      ['card', 'href'],
      ['embed', 'src'],
      ['embed', 'poster'],
      ['embed', 'captions'],
      ['button', 'href'],
      ['hero', 'image'],
      ['quote', 'image'],
      ['person', 'image'],
      ['plan', 'href'],
    ]);

    for (const [name, attribute] of urls) {
      for (const value of ['javascript:alert(1)', 'data:text/html,hello']) {
        // toContain: a block with another required attribute also says that one is missing.
        const rule = attribute === 'href' ? linkRule : urlRule;
        expect(problems(`{% ${name} ${attribute}="${value}" /%}\n`), `${name} ${attribute}`).toContain(
          `attribute-value-invalid: Attribute '${attribute}' must be ${rule}. Got '${value}' instead.`,
        );
      }
    }
  });

  test('a value from a variable passes the check, so rendering refuses it', () => {
    const source = block('card href=$link', 'card');
    const variables = { link: 'javascript:alert(1)' };

    // Markdoc can't know a variable's value when it checks the page.
    expect(problems(source, variables)).toEqual([]);
    expect(() => Markdoc.transform(Markdoc.parse(source), { ...config, variables })).toThrow(
      "Got 'javascript:alert(1)' instead.",
    );
    expect(() =>
      Markdoc.transform(Markdoc.parse(block('card href=default($none, "data:text/html,hello")', 'card')), config),
    ).toThrow("Got 'data:text/html,hello' instead.");

    const fine = Markdoc.transform(Markdoc.parse(source), { ...config, variables: { link: '/pricing/' } });
    expect(JSON.parse(JSON.stringify(fine)).children[0].attributes.href).toBe('/pricing/');
  });
});

describe('the preset', () => {
  const preset = carapaceMarkdoc();
  const components = path.join(import.meta.dirname, '../components');

  test('gives every tag its own component file, and nothing is left over', () => {
    // `body` is a template's, and no block: it has no registry entry and no component.
    expect(Object.keys(preset.tags ?? {}).sort()).toEqual([...Object.keys(registry), 'body'].sort());
    const withComponent = Object.keys(registry).filter((name) => !(name in markdocOwnTags));
    for (const name of withComponent) {
      expect(preset.tags?.[name]?.render, name).toMatchObject({
        type: 'package',
        path: `@carapace-cms/astro/components/${componentFile(name)}`,
      });
      expect(existsSync(path.join(components, componentFile(name))), name).toBe(true);
    }
    // Seven files here are not blocks: the analytics loader, which the page route adds and content can't name,
    // the three scripts a block can bring (a form with a fallback, a carousel's buttons, a gallery's large pictures),
    // the one drawer of pictures every block uses, the Markdown image that goes through it, and the picture a block names.
    const notBlocks = ['Analytics.astro', 'NoticeUntil.astro', 'ColourSwitch.astro', 'CarouselMove.astro', 'FormSend.astro', 'LightboxMove.astro', 'MarkdownImage.astro', 'SectionLinkCopy.astro', 'CodeCopy.astro', 'ScrollWatch.astro', 'Typed.astro', 'SumsRun.astro', 'NoticeClose.astro', 'Filter.astro', 'TabsMove.astro', 'PagePic.astro', 'Pic.astro'];
    expect(readdirSync(components).sort()).toEqual([...new Set(withComponent.map(componentFile)), ...notBlocks].sort());
  });

  test('leaves table to Markdoc, which builds the rows and cells itself', () => {
    expect(Object.keys(markdocOwnTags)).toEqual(['table']);
    expect(preset.tags?.table).not.toHaveProperty('render');
    expect(preset.tags?.table?.children).toEqual(['table']);
  });

  test('does not wrap the page in an element', () => {
    expect(preset.nodes?.document).toBeDefined();
    expect(preset.nodes?.document).not.toHaveProperty('render');
    const page = Markdoc.transform(Markdoc.parse('Text.\n'), { nodes: preset.nodes } as Config);
    expect(JSON.parse(JSON.stringify(page))).toEqual([
      { $$mdtype: 'Tag', name: 'p', attributes: {}, children: ['Text.'] },
    ]);
  });
});

describe('a code block', () => {
  const draw = (source: string): string => {
    const { fence } = carapaceMarkdoc().nodes ?? {};
    return Markdoc.renderers.html(Markdoc.transform(Markdoc.parse(source), { nodes: fence ? { fence } : {} } as Config));
  };

  test('is drawn with a class on each piece, and no style', () => {
    const html = draw('```json\n{ "name": "contact" }\n```\n');
    expect(html).toContain('<pre data-language="json"><code>');
    expect(html).toContain('<span class="code-string">&quot;contact&quot;</span>');
    expect(html).not.toContain('style=');
  });

  test('keeps its lines, and escapes what it holds', () => {
    const html = draw('```html\n<a href="/x/">Go</a>\n<b>&amp;</b>\n```\n');
    expect(html.match(/\n/g)?.length).toBe(1);
    expect(html).not.toContain('<a href');
    expect(html).toContain('&lt;');
  });

  test('with a language it doesn’t know, or none, is plain', () => {
    expect(draw('```klingon\nnuqneH\n```\n')).toBe('<article><pre data-language="klingon"><code>nuqneH</code></pre></article>');
    expect(draw('```\nplain\n```\n')).toBe('<article><pre><code>plain</code></pre></article>');
  });

  test('keeps an id and a class the fence was given', () => {
    expect(draw('```js {% process=false #myid .cls %}\nlet a;\n```\n')).toContain('<pre class="cls" id="myid" data-language="js">');
  });

  test('with a title, sits in a box with the title in a bar above the code', () => {
    expect(draw('```sh {% title="In your site’s folder" %}\nnpm run check\n```\n')).toBe(
      '<article><div class="code-block"><div class="code-head"><span class="code-title">In your site’s folder</span></div><pre data-language="sh"><code><span class="code-name">npm </span><span class="code-string">run check</span></code></pre></div></article>',
    );
    // The title is words above the code and never an attribute of it, and an empty one is no title.
    expect(draw('```sh {% title="  " %}\nls\n```\n')).not.toContain('code-block');
    expect(draw('```sh {% title="A" %}\nls\n```\n')).not.toContain('title=');
  });

  test('on a page that has the copy word, gets a hidden button, in a bar that is hidden when there is no title', () => {
    const { fence } = carapaceMarkdoc().nodes ?? {};
    const withCopy = (source: string): string => Markdoc.renderers.html(Markdoc.transform(Markdoc.parse(source), { nodes: fence ? { fence } : {}, variables: { carapaceCodeCopy: 'Copy' } } as Config));
    const plain = withCopy('```\nplain\n```\n');
    // The button is two pictures, two pages and a tick, and its name is its label.
    expect(plain).toContain('<div class="code-block"><div class="code-head" hidden="true"><button class="code-copy" type="button" hidden="true" aria-label="Copy" title="Copy"><svg class="code-copy-pages"');
    expect(plain).toContain('<svg class="code-copy-tick"');
    expect(plain).toContain('</svg></button></div><pre><code>plain</code></pre></div></article>');
    expect(withCopy('```js {% title="src/site.js" %}\nlet a;\n```\n')).toContain('<div class="code-head"><span class="code-title">src/site.js</span><button class="code-copy" type="button" hidden="true" aria-label="Copy" title="Copy"><svg');
  });

  test('without process=false, still holds a variable’s value', () => {
    const { fence } = carapaceMarkdoc().nodes ?? {};
    const html = Markdoc.renderers.html(Markdoc.transform(Markdoc.parse('```js\nv = {% $version %}\n```\n'), { nodes: fence ? { fence } : {}, variables: { version: '1.2' } } as Config));
    expect(html).toContain('1.2');
    expect(html).not.toContain('$version');
  });

  test('shows a Markdoc tag in colour when the fence says process=false', () => {
    const html = draw('```markdoc {% process=false %}\n{% card href="/pricing/" %}\n```\n');
    expect(html).toContain('<span class="code-name">card </span>');
    expect(html).toContain('<span class="code-attribute">href</span>');
  });
});
