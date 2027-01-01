import type { BlockGroup, Registry, RegistryEntry } from './types.js';

/** The part of a picture to keep in view when a block crops it. */
const focuses = ['center', 'top', 'bottom', 'left', 'right'] as const;

/** The ways a block with `reveal` comes in. `up` is what `reveal=true` has always done. */
export const revealWays = ['up', 'fade', 'left', 'right', 'zoom'] as const;

export type {
  AttributeType,
  BlockGroup,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './types.js';

const blocks = (children: readonly string[]): string => children.filter(Boolean).join('\n\n');

/**
 * The choices of an `input` with `type="select"`, as content writes them: `options="Small: 8, Large: 12"`.
 * Each is the words a visitor reads and the number the page's formulas get. Read by the check, the build
 * and the Markdown copy, and never by the browser. They are here because this file is read with no build.
 */
export interface Choice {
  label: string;
  value: number;
}

/** The kinds of `input`. Each is the browser's own word for it. */
export const inputTypes = ['number', 'range', 'checkbox', 'select'] as const;

const numberWritten = /^-?\d+(\.\d+)?$/;

/** The choices, in the order written. Nothing when any of them isn't words, a colon and a number. */
export function choices(written: unknown): Choice[] | undefined {
  if (typeof written !== 'string' || written.trim() === '') return undefined;
  const found: Choice[] = [];
  for (const piece of written.split(',')) {
    const at = piece.lastIndexOf(':');
    if (at < 0) return undefined;
    const label = piece.slice(0, at).trim();
    const value = piece.slice(at + 1).trim();
    if (label === '' || !numberWritten.test(value)) return undefined;
    found.push({ label, value: Number(value) });
  }
  return found;
}

/** Where a select starts: the first choice with the number written in `value`, or the first of all when none is written. -1 when no choice has that number. */
export function startsAt(options: readonly Choice[], value: unknown): number {
  if (typeof value !== 'number') return options.length > 0 ? 0 : -1;
  return options.findIndex((option) => option.value === value);
}

/** Attribute values are plain text, so Markdown characters in them are escaped. */
const text = (value: unknown): string => String(value ?? '').replace(/[\\`*_[\]<>]/g, '\\$&');

const link = (label: unknown, url: unknown): string => {
  const target = String(url);
  return `[${text(label)}](${/[\s()]/.test(target) ? `<${target}>` : target})`;
};

/**
 * A picture a block names in an option, such as a hero's `image`. A file beside the page has no such address
 * on the built site, so the copy gives the address of the picture the page shows, or the picture's words when
 * it shows none: the same as for a Markdown image (`markdown.ts`).
 */
const pictured = (alt: unknown, src: unknown, site?: { picture?: (src: string) => string | undefined }): string => {
  const written = String(src);
  if (!site?.picture || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(written)) return `!${link(alt, written)}`;
  const shown = site.picture(written);
  return shown ? `!${link(alt, shown)}` : text(alt);
};

const listItem = (child: string): string => `- ${child.replace(/\n(?=[^\n])/g, '\n  ')}`;

const quote = (markdown: string): string => markdown.replace(/^/gm, '> ').replace(/ +$/gm, '');

const calloutLabels: Record<string, string> = { note: 'Note', tip: 'Tip', warning: 'Warning', error: 'Important' };

/**
 * The groups a block can be in, in the order they are listed everywhere: the list an agent
 * reads, the page that shows every block, and the library on carapace-cms.com. The names are the
 * ones other libraries use, so nobody has to learn ours. Each group lists Carapace's blocks from
 * the most used to the least, and a group is listed in that order.
 */
export const blockGroups: readonly { id: BlockGroup; title: string; blocks: readonly string[] }[] = [
  { id: 'layout', title: 'Layout', blocks: ['hero', 'section', 'grid', 'stack', 'aside'] },
  { id: 'input', title: 'Input', blocks: ['button', 'form', 'input', 'calc', 'output'] },
  { id: 'text', title: 'Text', blocks: ['card', 'callout', 'details', 'tab', 'steps', 'badge', 'icon'] },
  { id: 'media', title: 'Media', blocks: ['figure', 'gallery', 'carousel', 'embed', 'logos'] },
  { id: 'data', title: 'Data', blocks: ['table', 'stat', 'plan', 'timeline', 'collection', 'business'] },
  { id: 'social', title: 'Social', blocks: ['person', 'quote'] },
];

/** What a block with no group is listed under: a site's own block, or a plugin's, that names none. */
export const ownGroup = 'This site’s own';

/**
 * The blocks a page is written with today: every one but the old names (`replacedBy`). It is what a person
 * or an agent is shown. The whole registry is what a page may still hold.
 */
export const currentBlocks = (blocks: Registry): Registry => Object.fromEntries(Object.entries(blocks).filter(([, entry]) => entry.replacedBy === undefined));

/** An old name that is the same block under a new one, so both are drawn by one component. */
export const renamedTags: Readonly<Record<string, string>> = { entries: 'collection' };

/** The blocks of a registry under their groups, in the groups' order, without the old names. Inside a group, Carapace's blocks come in the group's own order, then any other in the registry's. A group with no block is left out. */
export function grouped(blocks: Registry): { title: string; names: string[] }[] {
  const names = Object.keys(currentBlocks(blocks));
  const place = (order: readonly string[], name: string): number => (order.includes(name) ? order.indexOf(name) : order.length);
  return [
    ...blockGroups.map(({ id, title, blocks: order }) => ({
      title,
      // A sort keeps the registry's order for two blocks the group doesn't place.
      names: names.filter((name) => blocks[name]?.group === id).sort((a, b) => place(order, a) - place(order, b)),
    })),
    { title: ownGroup, names: names.filter((name) => !blockGroups.some(({ id }) => id === blocks[name]?.group)) },
  ].filter((group) => group.names.length > 0);
}

/** The core set, as a page is written today. */
const core: Registry = {
  section: {
    description: 'A full-width band of the page.',
    useWhen: 'One part of a page needs its own background or room.',
    attributes: {
      tone: {
        type: 'string',
        description: 'The band’s background: `soft` a quiet grey, `accent` a pale wash of the accent colour, `dark` the site’s dark band, `solid` the accent colour itself, for one call to action.',
        required: false,
        values: ['plain', 'soft', 'accent', 'dark', 'solid'],
        default: 'plain',
      },
      width: {
        type: 'string',
        description: '`full` runs the band from edge to edge of the screen. What it holds keeps to the page’s width.',
        required: false,
        values: ['default', 'full'],
        default: 'default',
      },
      align: {
        type: 'string',
        description: '`center` centres what the band holds, for a few lines and a button.',
        required: false,
        values: ['start', 'center'],
        default: 'start',
      },
      image: {
        type: 'url',
        description: 'A picture behind the words, under a dark layer: a file next to the page. It takes no alt.',
        required: false,
      },
      focus: {
        type: 'string',
        description: 'With image: the part of the picture the crop keeps.',
        required: false,
        values: [...focuses],
        default: 'center',
      },
      reveal: {
        type: 'string',
        description: 'Brings the section in as a visitor scrolls to it: `up` fades and lifts (as `true` does), `fade` fades, `left` and `right` slide in, `zoom` grows a little. Only when the person asks.',
        required: false,
        values: revealWays,
        alsoTrue: 'up',
      },
      visible: {
        type: 'string',
        description: 'A formula, such as "guests > 20". The section shows only while it is true. See input.',
        required: false,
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
    group: 'layout',
  },

  grid: {
    description: 'Columns of equal or spanned items.',
    useWhen: 'Several items of the same kind sit side by side, such as cards, plans, people or stats. For a picture beside words, two columns with `align="center"`: the picture, then a stack of the words.',
    attributes: {
      columns: {
        type: 'number',
        description: 'How many columns on a wide screen.',
        required: false,
        values: [2, 3, 4],
        default: 3,
      },
      align: {
        type: 'string',
        description: '`center` lines the items up by their middles, such as a picture beside a few lines. `stretch` makes them one height.',
        required: false,
        values: ['stretch', 'center'],
        default: 'stretch',
      },
      filter: {
        type: 'string',
        description: 'A search box above the items, with this as its label, such as "Search the questions".',
        required: false,
      },
      reveal: {
        type: 'string',
        description: 'Brings the items, one after the other, in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks.',
        required: false,
        values: revealWays,
        alsoTrue: 'up',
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
    group: 'layout',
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
      filter: {
        type: 'string',
        description: 'A search box above the items, with this as its label, such as "Search the questions".',
        required: false,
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
    group: 'layout',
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
        description: 'Use dark to make one card stand out from the others. `accent` is the old name for dark and still works.',
        required: false,
        values: ['plain', 'dark', 'accent'],
        default: 'plain',
      },
      border: {
        type: 'string',
        description: 'On a plain card: `top` draws one rule above the words and no box, `none` draws nothing round them.',
        required: false,
        values: ['all', 'top', 'none'],
        default: 'all',
      },
      span: {
        type: 'number',
        description: 'How many grid columns the card takes up. Only matters inside a grid.',
        required: false,
        values: [1, 2, 3, 4],
        default: 1,
      },
      visible: {
        type: 'string',
        description: 'A formula, such as "guests > 20". The card shows only while it is true. See input.',
        required: false,
      },
    },
    children: 'flow',
    example: `{% card href="/pricing/" tone="dark" %}
### Pricing

Simple plans for small sites.
{% /card %}
`,
    markdown: ({ href }, children) =>
      blocks(href === undefined ? children : [...children, link(href, href)]),
    behaviour: null,
    group: 'text',
  },

  embed: {
    description: 'A video, an audio clip, or a page of another site such as a map.',
    useWhen: 'The page plays something, or shows a page from its host. A picture is plain Markdown, `![alt](./file.jpg)`.',
    attributes: {
      src: {
        type: 'url',
        description: 'What to show. A file next to the page, or an address ending in mp4 or webm, is a video. Ending in mp3, m4a, ogg or wav, audio. Anything else is an embedded page, at an https address on the site’s `embeds` list, which starts with YouTube and Vimeo. For another host, write the whole list in `carapace.settings.json`, such as `"embeds": ["www.youtube-nocookie.com", "www.google.com"]`. It needs the owner’s OK.',
        required: true,
      },
      alt: {
        type: 'string',
        description: 'What it is, for people who cannot see it. A screen reader reads it as the player’s name.',
        required: true,
      },
      poster: {
        type: 'url',
        description: 'For a video: the picture shown before it plays, a file next to the page. The video then loads only when a visitor presses play.',
        required: false,
      },
      captions: {
        type: 'url',
        description: 'For a video: its captions, a .vtt file next to the page.',
        required: false,
      },
      ratio: {
        type: 'string',
        description: 'For an embedded page: its shape.',
        required: false,
        values: ['16:9', '4:3', '1:1', '9:16'],
        default: '16:9',
      },
      height: {
        type: 'number',
        description: 'For an embedded page that needs room, such as a booking form: its height in pixels, 120 to 2000. Not with `ratio`.',
        required: false,
      },
    },
    children: 'none',
    example: `{% embed
   src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"
   alt="A tour of the workshop" /%}
`,
    markdown: ({ src, alt }) => link(alt ?? src, src),
    behaviour: null,
    group: 'media',
  },

  callout: {
    description: 'A note, tip, warning or error in a coloured box.',
    useWhen: 'The reader must not miss one short point, so it gets a coloured box. Use sparingly, or none of them stand out. For a quiet side remark, use aside.',
    attributes: {
      type: {
        type: 'string',
        description: 'What kind of point it is. `error` is for what is wrong or must not be done.',
        required: false,
        values: ['note', 'tip', 'warning', 'error'],
        default: 'note',
      },
      visible: {
        type: 'string',
        description: 'A formula, such as "guests > 20". The callout shows only while it is true. See input.',
        required: false,
      },
      close: {
        type: 'boolean',
        description: 'Adds a button that closes it. It stays closed for that visitor until its words change.',
        required: false,
        default: false,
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
    group: 'text',
  },

  button: {
    description: 'A link drawn as a button. Or, with `set`, a button that changes a value on the page.',
    useWhen: 'The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.',
    attributes: {
      href: {
        type: 'link',
        description: 'Where the button goes. Needed, unless the button has set.',
        required: false,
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
      set: {
        type: 'string',
        description: 'The name of an `input` on the page that a press changes, in place of href. With `visible` on other blocks this makes steps, "show more" and a switch.',
        required: false,
      },
      to: {
        type: 'string',
        description: 'The formula for the new value, such as `step + 1`. Needed with set. The input’s min and max hold.',
        required: false,
      },
    },
    children: 'none',
    example: `{% button href="/pricing/" label="See the plans" /%}
`,
    // A button that sets a value does nothing in a copy of the page, so the copy leaves it out.
    markdown: ({ href, label, set }) => (set === undefined ? link(label, href) : ''),
    behaviour: null,
    group: 'input',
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
    group: 'text',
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
    group: 'input',
  },

  input: {
    description: 'A number, a slider, a tick box or a choice the visitor sets, for the page’s sums.',
    useWhen: 'A visitor sets a value and the page works something out, such as a quote. Nothing is sent.',
    attributes: {
      name: {
        type: 'string',
        description: 'What formulas call it: lower-case letters, digits and _.',
        required: true,
      },
      label: {
        type: 'string',
        description: 'The words beside the field.',
        required: true,
      },
      type: {
        type: 'string',
        description: '`checkbox` gives 1 or 0. `select` needs `options`.',
        required: false,
        values: inputTypes,
        default: 'number',
      },
      options: {
        type: 'string',
        description: 'A select’s choices: "Small: 8, Large: 12".',
        required: false,
      },
      value: {
        type: 'number',
        description: 'Where it starts. With none, 0 or the first choice.',
        required: false,
      },
      min: {
        type: 'number',
        description: 'The least.',
        required: false,
      },
      max: {
        type: 'number',
        description: 'The most.',
        required: false,
      },
      step: {
        type: 'number',
        description: 'The size of one step.',
        required: false,
        default: 1,
      },
    },
    children: 'none',
    example: `{% input name="guests" label="Guests" value=10 min=1 /%}

{% calc name="pizzas" formula="roundup(guests * 3 / 8)" /%}

You need {% output value="pizzas" /%} pizzas.

{% callout visible="guests > 20" %}
Order a day ahead.
{% /callout %}
`,
    markdown: ({ label, type, value, options }) => {
      if (type === 'checkbox') return `[${value === 1 ? 'x' : ' '}] ${text(label)}`;
      const list = type === 'select' ? choices(options) : undefined;
      if (!list) return `${text(label)}: ${text(value ?? 0)}`;
      return `${text(label)}: ${text(list[startsAt(list, value)]?.label)} (${list.map((option) => text(option.label)).join(', ')})`;
    },
    behaviour: 'sums-run',
    group: 'input',
  },

  figure: {
    description: 'A picture, quote or table with a caption.',
    useWhen: 'Something needs a caption or credit that stays attached to it. A picture with none is plain Markdown.',
    attributes: {
      caption: {
        type: 'string',
        description: 'The caption. Adds to the alt text, never repeats it.',
        required: true,
      },
      reveal: {
        type: 'string',
        description: 'Brings the figure in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks.',
        required: false,
        values: revealWays,
        alsoTrue: 'up',
      },
    },
    children: 'flow',
    example: `{% figure caption="Our workshop in 2026." %}
![Two people repairing a bicycle](./workshop.jpg)
{% /figure %}
`,
    markdown: ({ caption }, children) => blocks([...children, `*${text(caption)}*`]),
    behaviour: null,
    group: 'media',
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
    group: 'text',
  },

  tab: {
    description: 'One of a few sections of which a visitor wants one, as tabs.',
    useWhen: 'A visitor wants one of a few ways to do a thing, such as by phone or online. Write two or more, one after another: together they are one set of tabs.',
    attributes: {
      label: {
        type: 'string',
        description: 'The words on the tab. Short: one to three words.',
        required: true,
      },
    },
    children: 'flow',
    example: `{% tab label="By phone" %}
Call the workshop between 9 and 5.
{% /tab %}

{% tab label="Online" %}
Pick a day on the booking page.
{% /tab %}
`,
    markdown: ({ label }, children) => blocks([`**${text(label).trim()}**`, ...children]),
    behaviour: 'tabs-move',
    group: 'text',
  },

  aside: {
    description: 'A quiet side remark, set apart from the main text with no colour.',
    useWhen: 'A quiet side remark the page still makes sense without. For a point the reader must not miss, use callout.',
    attributes: {},
    children: 'flow',
    example: `{% aside %}
The shop opened in 1987 in a converted stable.
{% /aside %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'layout',
  },

  hero: {
    description: 'The opening of a page: its heading, a line or two, a button and a picture.',
    useWhen: 'A page, most often the home page, opens with what the site is for and the one thing to do next. Once a page, at its top, holding the page’s `# Heading`.',
    attributes: {
      image: {
        type: 'url',
        description: 'The picture: a file next to the page, cropped to a fixed shape.',
        required: false,
      },
      alt: {
        type: 'string',
        description: 'What the picture shows. Needed with image, unless decorative is true.',
        required: false,
      },
      decorative: {
        type: 'boolean',
        description: 'True for a picture that adds no meaning. Then leave alt out.',
        required: false,
        default: false,
      },
      layout: {
        type: 'string',
        description: 'The picture is beside the words with `split`, under them with `stacked`, behind them and edge to edge with `cover`.',
        required: false,
        values: ['split', 'stacked', 'cover'],
        default: 'split',
      },
      focus: {
        type: 'string',
        description: 'The part of the picture the crop keeps.',
        required: false,
        values: [...focuses],
        default: 'center',
      },
      typed: {
        type: 'boolean',
        description: 'Writes the heading out letter by letter, once. Decoration: only when asked.',
        required: false,
        default: false,
      },
    },
    children: 'flow',
    example: `{% hero image="./workshop.jpg" alt="Two people repairing a bicycle" %}
# Bikes fixed while you wait

Repairs, parts and honest advice since 1987.

{% button href="/contact/" label="Book a repair" /%}
{% /hero %}
`,
    markdown: ({ image, alt, decorative }, children, site) =>
      blocks([...children, image !== undefined && decorative !== true ? pictured(alt, image, site) : '']),
    behaviour: null,
    group: 'layout',
  },

  steps: {
    description: 'A numbered list drawn as steps, each with its number in a circle.',
    useWhen: 'A visitor does things in order: how to book, how an order works, what happens next. Holds one numbered list. `carapace format` writes each number as `1.`, and the page counts them.',
    attributes: {
      direction: {
        type: 'string',
        description: 'Which way the steps run. `row` sets them side by side on a wide screen, for three or four short ones.',
        required: false,
        values: ['column', 'row'],
        default: 'column',
      },
    },
    children: 'flow',
    example: `{% steps %}
1. **Book a time.** Online or by phone.
1. **Bring your bike in.** We look it over while you wait.
1. **Ride home.** Most repairs take under an hour.
{% /steps %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'text',
  },

  stat: {
    description: 'One figure: a large number over a short label.',
    useWhen: 'A number makes the case: years open, jobs done, a rating. Put two to four in a grid. Never invent one.',
    attributes: {
      value: {
        type: 'string',
        description: 'The figure as it should read, such as "1,200", "4.9" or "38%".',
        required: true,
      },
      label: {
        type: 'string',
        description: 'What the figure counts, in a few words.',
        required: true,
      },
      count: {
        type: 'boolean',
        description: 'Counts the figure up from 0 when a visitor scrolls to it. Decoration: leave it out unless the person asks for motion.',
        required: false,
        default: false,
      },
    },
    children: 'none',
    example: `{% grid columns=3 %}
{% stat value="1,200" label="bikes repaired a year" /%}

{% stat value="38" label="years on Mill Lane" /%}

{% stat value="4.9" label="out of 5 from our customers" /%}
{% /grid %}
`,
    markdown: ({ value, label }) => `**${text(value)}** ${text(label)}`,
    behaviour: null,
    group: 'data',
  },

  calc: {
    description: 'A value worked out by a formula. It draws nothing.',
    useWhen: 'A number worked out from others, or written once and used twice. See input.',
    attributes: {
      name: {
        type: 'string',
        description: 'What other formulas call it: lower-case letters, digits and _.',
        required: true,
      },
      formula: {
        type: 'string',
        description: 'A spreadsheet’s sum over the page’s values: + - * /, brackets, comparisons, and, or, not, round, roundup, rounddown, min, max. `total(basket)` adds every value named `basket_…`, and `count(basket)` counts those not 0.',
        required: true,
      },
    },
    children: 'none',
    example: `{% calc name="price" formula="14" /%}

{% calc name="dozen" formula="price * 12" /%}

A dozen costs {% output value="dozen" /%} dollars.
`,
    markdown: () => '',
    behaviour: null,
    group: 'input',
  },

  output: {
    description: 'A value shown in a sentence.',
    useWhen: 'A sentence shows that number. See input.',
    attributes: {
      value: {
        type: 'string',
        description: 'The name of the input or the calc to show.',
        required: true,
      },
      format: {
        type: 'string',
        description: 'How it is written. `percent` shows 0.25 as 25%.',
        required: false,
        values: ['number', 'percent'],
        default: 'number',
      },
    },
    children: 'none',
    example: `We have fixed bikes for {% output value="years" /%} years.

{% calc name="years" formula="2026 - 1987" /%}
`,
    // The build hands over the answer for the starting values, which is what a visitor with no script reads.
    markdown: ({ answer }) => text(answer),
    behaviour: null,
    group: 'input',
  },

  collection: {
    description: 'The entries of one of the site’s collections, each as a card: recipes, events, people, posts.',
    useWhen: 'A page shows every entry of a collection, or the newest few. Read the `collections.md` guide first.',
    attributes: {
      from: {
        type: 'string',
        description: 'The collection’s folder in `content/`.',
        required: true,
      },
      show: {
        type: 'string',
        description: 'The collection’s fields to show on each card: `show="serves, minutes"`. The title, description, picture and date are always shown.',
        required: false,
      },
      sort: {
        type: 'string',
        description: 'By title, newest first by `date`, or by `order`, low numbers first.',
        required: false,
        values: ['title', 'newest', 'order'],
        default: 'title',
      },
      limit: {
        type: 'number',
        description: 'Show only this many, from the top.',
        required: false,
      },
      perPage: {
        type: 'number',
        description: 'Split the collection over pages, this many to each: `/drinks/`, then `/drinks/2/`. One such collection to a page, and not with `limit`.',
        required: false,
      },
      columns: {
        type: 'number',
        description: 'How many columns on a wide screen.',
        required: false,
        values: [2, 3, 4],
        default: 3,
      },
      heading: {
        type: 'number',
        description: 'The level of each entry’s title: 3 under a `##`.',
        required: false,
        values: [2, 3],
        default: 2,
      },
      filter: {
        type: 'string',
        description: 'A search box above the entries, with this as its label. Not with `perPage`.',
        required: false,
      },
    },
    children: 'none',
    example: `{% collection from="drinks" show="serves, minutes" /%}
`,
    // What a collection holds is the site's, so the site's data writes it. This file imports nothing, since the guides are written from it as it stands.
    markdown: (attributes, _children, site) => site?.entries?.(attributes) ?? '',
    behaviour: null,
    group: 'data',
  },
  business: {
    description: 'The business’s address, phone, email and opening hours, from `content/site.json`, with a link to a map.',
    useWhen: 'A contact or visit page says where the business is and when it is open. The details are typed once, in `content/site.json`, so they can’t differ from the footer.',
    attributes: {
      map: {
        type: 'boolean',
        description: 'False leaves out the link to a map.',
        required: false,
        default: true,
      },
    },
    children: 'none',
    example: `{% business /%}
`,
    markdown: ({ map }, _children, site) => {
      const drawn = site?.business;
      if (!drawn) return '';
      const directions = site?.words?.directions ?? 'Get directions';
      return blocks([
        drawn.address.map(text).join(', '),
        [drawn.phone ? link(drawn.phone.label, drawn.phone.href) : '', drawn.email ? link(drawn.email.label, drawn.email.href) : ''].filter(Boolean).join(', '),
        drawn.hours.map((line) => `- ${text(line)}`).join('\n'),
        map !== false && drawn.map ? link(directions, drawn.map) : '',
      ]);
    },
    behaviour: null,
    group: 'data',
  },

  quote: {
    description: 'What someone said about the business, with their name under it.',
    useWhen: 'A customer’s own words make the case. The words go between the tags. Never invent one: use only what the person gave you.',
    attributes: {
      by: {
        type: 'string',
        description: 'Who said it.',
        required: true,
      },
      role: {
        type: 'string',
        description: 'Who they are to the business, such as "Customer since 2019" or their job and company.',
        required: false,
      },
      image: {
        type: 'url',
        description: 'A small picture of the person: a file next to the page. It needs no alt text, since the name is beside it.',
        required: false,
      },
    },
    children: 'flow',
    example: `{% quote by="Maya Okafor" role="Customer since 2019" %}
They had my bike back on the road the same day.
{% /quote %}
`,
    markdown: ({ by, role }, children) => blocks([quote(blocks(children)), `— ${text(by)}${role ? `, ${text(role)}` : ''}`]),
    behaviour: null,
    group: 'social',
  },

  badge: {
    description: 'A word or two in a small pill, inside a line of text or a heading.',
    useWhen: 'One item needs a short label, such as New, Popular or Sold out. Goes inside a line, like icon.',
    attributes: {
      label: {
        type: 'string',
        description: 'The words in the pill. One or two.',
        required: true,
      },
      tone: {
        type: 'string',
        description: 'The colour: plain, the accent colour, or the colour of a tip, a warning or an error.',
        required: false,
        values: ['plain', 'accent', 'success', 'warning', 'error'],
        default: 'plain',
      },
    },
    children: 'none',
    example: `### Tune-up {% badge label="Popular" tone="accent" /%}
`,
    markdown: ({ label }) => `(${text(label)})`,
    behaviour: null,
    group: 'text',
  },

  gallery: {
    description: 'Pictures in a grid, each cropped to the same shape, or in columns with each in its own shape.',
    useWhen: 'Several pictures of the same kind are shown together, such as finished work or the premises. Holds Markdown images and nothing else.',
    attributes: {
      columns: {
        type: 'number',
        description: 'How many columns on a wide screen. A phone gets two.',
        required: false,
        values: [2, 3, 4],
        default: 3,
      },
      crop: {
        type: 'boolean',
        description: 'Whether each picture is cropped to the same shape. Set it to false for pictures of mixed shapes, tall and wide, such as a photographer’s: each keeps its own shape and they fill the columns.',
        required: false,
        default: true,
      },
      lightbox: {
        type: 'boolean',
        description: 'Whether a picture opens large, over the page, when it is pressed. A lightbox. No script: a browser too old for it leaves the gallery as it is.',
        required: false,
        default: false,
      },
      focus: {
        type: 'string',
        description: 'The part of each picture the crop keeps. `top` keeps faces in photos of people. Not with `crop=false`.',
        required: false,
        values: [...focuses],
        default: 'center',
      },
    },
    children: 'flow',
    example: `{% gallery columns=2 %}
![Two people repairing a bicycle](./workshop.jpg)
![The same bicycle, repaired](./workshop.jpg)
{% /gallery %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'media',
  },

  carousel: {
    description: 'A row that scrolls sideways and stops at each item. Every item is in the page, and nothing moves by itself.',
    useWhen: 'More items of one kind than fit in a row, where the first few matter most: pictures, cards or quotes. Each picture, block or paragraph between the tags is one item. For a few items, use grid.',
    attributes: {
      label: {
        type: 'string',
        description: 'What the row holds, for a screen reader, such as "Photos of the workshop".',
        required: true,
      },
      focus: {
        type: 'string',
        description: 'The part of each picture the crop keeps. `top` keeps faces in photos of people.',
        required: false,
        values: [...focuses],
        default: 'center',
      },
    },
    children: 'flow',
    example: `{% carousel label="What customers say" %}
{% quote by="Maya Okafor" %}
Back on the road the same day.
{% /quote %}

{% quote by="Sam Reyes" %}
Honest advice, and a fair price.
{% /quote %}
{% /carousel %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: 'carousel-move',
    group: 'media',
  },

  person: {
    description: 'One person: a picture, a name, what they do and a line about them.',
    useWhen: 'A page introduces a team or a few people. One for each, in a grid. Never invent someone.',
    attributes: {
      name: {
        type: 'string',
        description: 'The person’s name.',
        required: true,
      },
      role: {
        type: 'string',
        description: 'What they do.',
        required: false,
      },
      image: {
        type: 'url',
        description: 'A picture of the person: a file next to the page, cropped square. It needs no alt text, since the name is beside it.',
        required: false,
      },
    },
    children: 'flow',
    example: `{% grid columns=2 %}
{% person name="Ana Ruiz" role="Head mechanic" %}
Twenty years of building wheels.
{% /person %}

{% person name="Tom Becker" role="Front of shop" %}
Knows every part number by heart.
{% /person %}
{% /grid %}
`,
    markdown: ({ name, role }, children) => blocks([`**${text(name)}**${role ? `, ${text(role)}` : ''}`, ...children]),
    behaviour: null,
    group: 'social',
  },

  timeline: {
    description: 'Dated moments in order, down a line.',
    useWhen: 'A story has dates: the history of the business, or what happens when. Holds one list, each item a date or a label in bold and then what happened.',
    attributes: {},
    children: 'flow',
    example: `{% timeline %}
- **1987** The shop opens in a converted stable.
- **2004** We start building wheels to order.
- **2026** The workshop doubles in size.
{% /timeline %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'data',
  },

  plan: {
    description: 'One thing to buy or book: its name, its price, what it includes and a button.',
    useWhen: 'A page shows a price, or compares two to four in a grid. What it includes goes between the tags, as a list. Never invent a price.',
    attributes: {
      name: {
        type: 'string',
        description: 'What the plan is called.',
        required: true,
      },
      price: {
        type: 'string',
        description: 'The price as it should read, with its currency, such as "$60" or "Free".',
        required: true,
      },
      per: {
        type: 'string',
        description: 'What the price is for, such as "per month" or "per bike".',
        required: false,
      },
      href: {
        type: 'link',
        description: 'Where the plan’s button goes. With no href there is no button.',
        required: false,
      },
      action: {
        type: 'string',
        description: 'The words on the button. Needed with href.',
        required: false,
      },
      featured: {
        type: 'boolean',
        description: 'True for the one plan to draw the eye to.',
        required: false,
        default: false,
      },
    },
    children: 'flow',
    example: `{% grid columns=2 %}
{% plan name="Tune-up" price="$60" per="per bike" %}
- Gears and brakes adjusted
{% /plan %}

{% plan
   name="Full service"
   price="$140"
   per="per bike"
   href="/contact/"
   action="Book a service"
   featured=true %}
- Everything in a tune-up
{% /plan %}
{% /grid %}
`,
    markdown: ({ name, price, per, href, action }, children) =>
      blocks([`**${text(name)}**: ${text(price)}${per ? ` ${text(per)}` : ''}`, ...children, href !== undefined && action ? link(action, href) : '']),
    behaviour: null,
    group: 'data',
  },

  logos: {
    description: 'A row of small logos, all the same height.',
    useWhen: 'A page names the brands a business stocks, its clients or where it has been written about. Holds Markdown images and nothing else, each with the name as its alt text. Use only logos the person has the right to show.',
    attributes: {},
    children: 'flow',
    example: `{% logos %}
![Shimano](./workshop.jpg)
![Brompton](./workshop.jpg)
{% /logos %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'media',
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
    group: 'data',
  },
};

/**
 * The names a block had before 2026-12-29. A page that uses one is still drawn as it was, and the check warns
 * with what to write. None is in the guides. They stop working in 1.0.
 */
const replaced: Registry = {
  media: {
    description: 'An image, video, audio clip or embed, by reference.',
    useWhen: 'Never on a new page.',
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
    markdown: ({ src, type, alt, decorative }, _children, site) => {
      if (decorative === true) return '';
      return type === 'image' ? pictured(alt, src, site) : link(alt ?? src, src);
    },
    behaviour: null,
    group: 'media',
    replacedBy: 'For a picture write ![alt](./file.jpg), and for one that was decorative write ![](./file.jpg){% decorative=true %} on a line of its own. For a video, audio or an embedded page use embed, such as {% embed src="./tour.mp4" alt="A tour of the workshop" /%}. It takes no type.',
  },

  stats: {
    description: 'A few figures in a row, each a large number over a short label.',
    useWhen: 'Never on a new page.',
    attributes: {
      count: {
        type: 'boolean',
        description: 'Counts each figure up from 0 when a visitor scrolls to it. Decoration: leave it out unless the person asks for motion.',
        required: false,
        default: false,
      },
    },
    children: 'flow',
    example: `{% stats %}
- **1,200** bikes repaired a year
- **38** years on Mill Lane
- **4.9** out of 5 from our customers
{% /stats %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: null,
    group: 'data',
    replacedBy: 'Write one {% stat value="38" label="years on Mill Lane" /%} for each figure, between {% grid columns=3 %} and {% /grid %}. To count up, set count=true on each stat.',
  },

  people: {
    description: 'The people behind the business, in a grid: a picture, a name, what they do and a line about them.',
    useWhen: 'Never on a new page.',
    attributes: {},
    children: 'flow',
    example: `{% people %}
{% person name="Ana Ruiz" role="Head mechanic" %}
Twenty years of building wheels.
{% /person %}

{% person name="Tom Becker" role="Front of shop" %}
Knows every part number by heart.
{% /person %}
{% /people %}
`,
    markdown: (_, children) => children.filter(Boolean).map(listItem).join('\n'),
    behaviour: null,
    group: 'social',
    replacedBy: 'Write {% grid columns=3 %} in place of {% people %}, and {% /grid %} in place of {% /people %}. The person blocks inside stay as they are.',
  },

  plans: {
    description: 'Prices side by side: each plan’s name, its price, what it includes and a button.',
    useWhen: 'Never on a new page.',
    attributes: {},
    children: 'flow',
    example: `{% plans %}
{% plan
   name="Tune-up"
   price="$60"
   per="per bike"
   href="/contact/"
   action="Book a tune-up" %}
- Gears and brakes adjusted
- Chain cleaned and oiled
{% /plan %}

{% plan
   name="Full service"
   price="$140"
   per="per bike"
   href="/contact/"
   action="Book a service"
   featured=true %}
- Everything in a tune-up
- Bearings stripped and regreased
{% /plan %}
{% /plans %}
`,
    markdown: (_, children) => children.filter(Boolean).map(listItem).join('\n'),
    behaviour: null,
    group: 'data',
    replacedBy: 'Write {% grid columns=3 %} in place of {% plans %}, and {% /grid %} in place of {% /plans %}. The plan blocks inside stay as they are.',
  },

  tabs: {
    description: 'A few sections of which a visitor wants one, as tabs.',
    useWhen: 'Never on a new page.',
    attributes: {
      label: {
        type: 'string',
        description: 'What the tabs are a choice of, for a screen reader, such as "Ways to install".',
        required: false,
      },
    },
    children: 'flow',
    example: `{% tabs label="Ways to book" %}
{% tab label="By phone" %}
Call the workshop between 9 and 5.
{% /tab %}

{% tab label="Online" %}
Pick a day on the booking page.
{% /tab %}
{% /tabs %}
`,
    markdown: (_, children) => blocks(children),
    behaviour: 'tabs-move',
    group: 'text',
    replacedBy: 'Take {% tabs %} and {% /tabs %} out. The tab blocks stay as they are, one after another, and make one set of tabs by themselves.',
  },

  entries: {
    ...(core.collection as RegistryEntry),
    example: `{% entries from="drinks" show="serves, minutes" /%}
`,
    replacedBy: 'Write {% collection from="..." /%} in its place. It takes the same attributes.',
  },
};

/**
 * The blocks that take a name of the site's own, so its stylesheet can style one of them and not the rest:
 * `{% section .intro %}` is `.intro` in `src/styles/custom.css`. It is Markdoc's own shorthand for a class.
 * These are the blocks that lay a page out. A name on a line of text or a picture would be a way round the registry.
 */
export const namedBlocks: readonly string[] = ['section', 'grid', 'stack', 'card', 'hero'];

/** Every block a page may hold. It is the whole grammar: a tag that isn't here fails. Everything else is a site's own block or an add-on. */
export const registry: Registry = { ...core, ...replaced };
