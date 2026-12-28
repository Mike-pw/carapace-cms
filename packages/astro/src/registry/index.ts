import type { Registry } from './types.js';

export type {
  AttributeType,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './types.js';

const blocks = (children: readonly string[]): string => children.filter(Boolean).join('\n\n');

/** Attribute values are plain text, so Markdown characters in them are escaped. */
const text = (value: unknown): string => String(value ?? '').replace(/[\\`*_[\]<>]/g, '\\$&');

const link = (label: unknown, url: unknown): string => {
  const target = String(url);
  return `[${text(label)}](${/[\s()]/.test(target) ? `<${target}>` : target})`;
};

const listItem = (child: string): string => `- ${child.replace(/\n(?=[^\n])/g, '\n  ')}`;

const quote = (markdown: string): string => markdown.replace(/^/gm, '> ').replace(/ +$/gm, '');

const calloutLabels: Record<string, string> = { note: 'Note', tip: 'Tip', warning: 'Warning' };

/** The core set: 9 blocks and the 4 semantic tags. It is the whole grammar: a tag that isn't here fails. Everything else is an add-on. */
export const registry: Registry = {
  section: {
    description: 'A full-width band of the page.',
    useWhen: 'A page has distinct parts and one needs its own background or breathing room.',
    attributes: {
      tone: {
        type: 'string',
        description: 'The background of the band. `accent` is a pale wash of the site’s accent colour.',
        required: false,
        values: ['plain', 'accent'],
        default: 'plain',
      },
    },
    children: 'flow',
    example: `{% section tone="accent" %}
## Opening hours

We are open Monday to Friday, 9 to 5.
{% /section %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
  },

  grid: {
    description: 'Columns of equal or spanned items.',
    useWhen: 'Several items of the same kind sit side by side, such as plans, features or people.',
    attributes: {
      columns: {
        type: 'number',
        description: 'How many columns on a wide screen.',
        required: false,
        values: [2, 3, 4],
        default: 3,
      },
    },
    children: 'flow',
    example: `{% grid columns=2 %}
{% card %}
**Starter.** For one site.
{% /card %}

{% card %}
**Team.** For a few people.
{% /card %}
{% /grid %}
`,
    markdown: (_, children) => children.filter(Boolean).map(listItem).join('\n'),
    behaviour: null,
  },

  stack: {
    description: 'Items in a row or column, with even spacing.',
    useWhen: 'A few unlike items belong together in a line. For matching items in columns, use grid.',
    attributes: {
      direction: {
        type: 'string',
        description: 'Which way the items run.',
        required: false,
        values: ['column', 'row'],
        default: 'column',
      },
      gap: {
        type: 'string',
        description: 'The space between items.',
        required: false,
        values: ['sm', 'md', 'lg'],
        default: 'md',
      },
    },
    children: 'flow',
    example: `{% stack direction="row" gap="sm" %}
{% button href="/pricing/" label="See the plans" /%}

{% button href="/contact/" label="Talk to us" tone="plain" /%}
{% /stack %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
  },

  card: {
    description: 'A bordered box for one idea: title, text, optional link.',
    useWhen: 'One idea should stand apart from the text around it. Put several in a grid.',
    attributes: {
      href: {
        type: 'link',
        description: 'Where the card goes when clicked.',
        required: false,
      },
      tone: {
        type: 'string',
        description: 'Use accent to make one card stand out from the others.',
        required: false,
        values: ['plain', 'accent'],
        default: 'plain',
      },
      span: {
        type: 'number',
        description: 'How many grid columns the card takes up. Only matters inside a grid.',
        required: false,
        values: [1, 2, 3, 4],
        default: 1,
      },
    },
    children: 'flow',
    example: `{% card href="/pricing/" tone="accent" %}
### Pricing

Simple plans for small sites.
{% /card %}
`,
    markdown: ({ href }, children) =>
      blocks(href === undefined ? children : [...children, link(href, href)]),
    behaviour: null,
  },

  media: {
    description: 'An image, video, audio clip or embed, by reference.',
    useWhen: 'The page shows a picture, plays something or embeds a page. Wrap it in figure for a caption.',
    attributes: {
      src: {
        type: 'url',
        description: 'The file next to the page, or the address on the video, audio or embed host.',
        required: true,
      },
      type: {
        type: 'string',
        description: 'What the source is.',
        required: false,
        values: ['image', 'video', 'audio', 'embed'],
        default: 'image',
      },
      alt: {
        type: 'string',
        description: 'What it shows, for people who cannot see it. Needed unless decorative is true.',
        required: false,
      },
      decorative: {
        type: 'boolean',
        description: 'True for an image that adds nothing to the meaning. Then leave alt out.',
        required: false,
        default: false,
      },
      poster: {
        type: 'url',
        description: 'For a video: the picture shown before it plays, a file next to the page. With one, nothing of the video is downloaded until a visitor presses play.',
        required: false,
      },
      captions: {
        type: 'url',
        description: 'For a video: its captions, a .vtt file next to the page.',
        required: false,
      },
    },
    children: 'none',
    example: `{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
`,
    markdown: ({ src, type, alt, decorative }) => {
      if (decorative === true) return '';
      return type === 'image' ? `!${link(alt, src)}` : link(alt ?? src, src);
    },
    behaviour: null,
  },

  callout: {
    description: 'A note, warning or tip.',
    useWhen: 'The reader must not miss one short point. Use sparingly, or none of them stand out.',
    attributes: {
      type: {
        type: 'string',
        description: 'What kind of point it is.',
        required: false,
        values: ['note', 'tip', 'warning'],
        default: 'note',
      },
    },
    children: 'flow',
    example: `{% callout type="warning" %}
We are closed on public holidays.
{% /callout %}
`,
    markdown: ({ type }, children, { words = {} } = { forms: {} }) =>
      quote(blocks([`**${words[String(type)] ?? calloutLabels[String(type)] ?? 'Note'}**`, ...children])),
    behaviour: null,
  },

  button: {
    description: 'A link drawn as a button.',
    useWhen: 'The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.',
    attributes: {
      href: {
        type: 'link',
        description: 'Where the button goes.',
        required: true,
      },
      label: {
        type: 'string',
        description: 'The words on the button. Say what happens, such as Book a table.',
        required: true,
      },
      tone: {
        type: 'string',
        description: 'Use plain for a second, quieter button beside the main one.',
        required: false,
        values: ['accent', 'plain'],
        default: 'accent',
      },
    },
    children: 'none',
    example: `{% button href="/pricing/" label="See the plans" /%}
`,
    markdown: ({ href, label }) => link(label, href),
    behaviour: null,
  },
  icon: {
    description: 'An icon from the Lucide set.',
    useWhen: 'A small symbol helps people scan, such as next to a feature. Never as the only label.',
    attributes: {
      name: {
        type: 'string',
        description: 'The name of a Lucide icon, such as check or arrow-right (lucide.dev/icons).',
        required: true,
      },
      label: {
        type: 'string',
        description: 'What it means, when the text next to it does not say. Leave out if decorative.',
        required: false,
      },
    },
    children: 'none',
    example: `{% icon name="check" label="Included" /%}
`,
    markdown: ({ label }) => text(label),
    behaviour: null,
  },

  form: {
    description: 'A form a visitor fills in and sends. Its fields and where it goes are in the site’s settings, under its name.',
    useWhen: 'Visitors should send a message or join a list from the page itself.',
    attributes: {
      name: {
        type: 'string',
        description:
          'Which form in carapace.settings.json, such as contact. Its fields, its button and the address it posts to are set there, never in the page.',
        required: true,
      },
      submit: {
        type: 'string',
        description: 'The words on the button, when this page wants other words than the settings give.',
        required: false,
      },
    },
    children: 'flow',
    example: `{% form name="contact" %}
We reply within two working days.
{% /form %}
`,
    // The copy says what the form asks for, in the visitor's words. Where it posts is no part of the page.
    markdown: ({ name, submit }, children, { forms, words = {} } = { forms: {} }) => {
      // The site's word for each of Carapace's, or the English one. The names are the ones in words.ts.
      const word = (key: string, english: string): string => words[key] ?? english;
      const form = typeof name === 'string' && Object.hasOwn(forms, name) ? forms[name] : undefined;
      const asked = (form?.fields ?? [])
        .filter((field) => field.type !== 'hidden')
        .map(({ label, required, options }) => `- ${label}${options.length > 0 ? `, ${word('oneOf', 'one of')} ${options.map((option) => option.label).join(', ')}` : ''}${required ? ` (${word('required', 'required')})` : ''}`);
      return blocks([...children, asked.length > 0 ? `*${word('formAsks', 'A form on this page asks for:')}*` : `*${word('formHere', 'This page has a form.')}*`, asked.join('\n'), `*${word('formButton', 'Its button says')} “${text(submit) || form?.submit || word('send', 'Send')}”.*`]);
    },
    behaviour: null,
  },

  figure: {
    description: 'A picture, quote or table with a caption.',
    useWhen: 'Something needs a caption or credit that stays attached to it.',
    attributes: {
      caption: {
        type: 'string',
        description: 'The caption. Adds to the alt text, never repeats it.',
        required: true,
      },
    },
    children: 'flow',
    example: `{% figure caption="Our workshop in 2026." %}
{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
{% /figure %}
`,
    markdown: ({ caption }, children) => blocks([...children, `*${text(caption)}*`]),
    behaviour: null,
  },

  details: {
    description: 'Text that opens when the reader clicks its summary.',
    useWhen: 'Only some readers need the detail, such as an answer in a list of questions.',
    attributes: {
      summary: {
        type: 'string',
        description: 'The line that is always visible.',
        required: true,
      },
    },
    children: 'flow',
    example: `{% details summary="Can I change my booking?" %}
Yes, up to a day before.
{% /details %}
`,
    markdown: ({ summary }, children) => blocks([`**${text(summary)}**`, ...children]),
    behaviour: null,
  },

  aside: {
    description: 'Related content that is not part of the main text.',
    useWhen: 'Background or a side story the page still makes sense without. For a warning or tip, use callout.',
    attributes: {},
    children: 'flow',
    example: `{% aside %}
The shop opened in 1987 in a converted stable.
{% /aside %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
  },

  table: {
    description: 'Rows and columns of data, with a header row.',
    useWhen: 'Every item has the same fields, such as prices or opening hours. Not for layout: use grid for that.',
    attributes: {},
    children: 'flow',
    // Markdoc's own syntax: a list per row, an item per cell, `---` between rows. The first row is the header.
    example: `{% table %}
- Day
- Hours
---
- Monday to Friday
- 9 to 5
---
- Saturday
- 10 to 2
{% /table %}
`,
    // Each child is a row, with a line per cell.
    markdown: (_, rows) => {
      const [header = '', ...body] = rows.map(
        (row) => `| ${row.split('\n').map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`,
      );
      const rule = `|${' --- |'.repeat((rows[0] ?? '').split('\n').length)}`;
      return [header, rule, ...body].join('\n');
    },
    behaviour: null,
  },
};
