// Writes two pages from the block registry, so neither can drift from what
// the build accepts. Run it after the registry changes:
//   node scripts/blocks-page.mjs
//
//   content/docs/blocks.mdoc   the reference: every block, attribute and value
//   content/demo/index.mdoc    every block rendered live, with its Markdoc
//
// Node 24 reads the registry's TypeScript directly.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { registry } from '../../../packages/astro/src/registry/index.ts';

// Markdoc belongs to the Carapace package, not to this site.
const Markdoc = createRequire(new URL('../../../packages/astro/package.json', import.meta.url))('@markdoc/markdoc');

/** Writes a page in canonical form, the way `carapace format` will. */
const write = (file, source) => {
  const out = fileURLToPath(new URL(`../content/${file}`, import.meta.url));
  writeFileSync(out, Markdoc.format(Markdoc.parse(source)));
  console.log(`Wrote ${out}`);
};

const fence = (markdoc) => ['```markdoc {% process=false %}', markdoc.trimEnd(), '```'].join('\n');

// ---------- The reference ----------

const show = (value) => (typeof value === 'string' ? `"${value}"` : String(value));

const attributeLines = (attributes) => {
  const names = Object.keys(attributes);
  if (names.length === 0) return ['No attributes.'];
  return names.map((name) => {
    const a = attributes[name];
    const parts = [`- \`${name}\` (${a.type}, ${a.required ? 'required' : 'optional'}). ${a.description}`];
    if (a.values) parts.push(` One of ${a.values.map((v) => `\`${show(v)}\``).join(', ')}.`);
    if (a.default !== undefined) parts.push(` Default \`${show(a.default)}\`.`);
    return parts.join('');
  });
};

const reference = Object.entries(registry).map(([name, block]) =>
  [
    `## ${name}`,
    '',
    `${block.description} ${block.useWhen}`,
    '',
    ...attributeLines(block.attributes),
    '',
    block.children === 'none' ? 'Self-closing. It takes no content.' : 'Holds Markdown and other blocks.',
    '',
    fence(block.example),
  ].join('\n'),
);

write(
  'docs/blocks.mdoc',
  `---
title: Blocks
description: Every Carapace block, its attributes and the values each one takes, with an example of each. Generated from the block registry.
---

# Blocks

Pages are Markdown plus these ${Object.keys(registry).length} blocks. Nothing else is accepted. An unknown tag, attribute or value stops the build with the file and what to change. See every block rendered on the [demo page](/demo/).

{% callout type="note" %}
This page is generated from the block registry, the same source the Markdoc schema comes from. If it says an attribute exists, the build accepts it.
{% /callout %}

Put a block tag on its own line, with a blank line before and after its content. \`icon\` is the one exception, because it sits inside a line of text. See [Writing content](/docs/writing-content/) for the rules around blocks.

${reference.join('\n\n')}
`,
);

// ---------- The demo ----------

/**
 * What the demo shows for each block. Each one is rendered and then printed,
 * from this one string, so the page can't show code that differs from what
 * it rendered. A block that isn't here uses its registry example.
 */
const demos = {
  section: `{% section tone="accent" %}
### A band with its own background

A section sets one part of a page apart. The home page is made of six of them.
{% /section %}`,

  grid: `{% grid columns=3 %}
{% card %}
### Plain

One idea in a box.
{% /card %}

{% card tone="accent" %}
### Accent

For the one you want noticed.
{% /card %}

{% card href="/docs/blocks/" %}
### Linked

The whole card is the link.
{% /card %}
{% /grid %}`,

  stack: `{% stack direction="row" gap="sm" %}
[Get started](/get-started/)

[Read the docs](/docs/)
{% /stack %}`,

  card: `{% grid columns=3 %}
{% card span=2 %}
### A card across two columns

Set span to let one card take more room than the others.
{% /card %}

{% card %}
### One column

The default.
{% /card %}
{% /grid %}`,

  media: `{% media
   src="./home.jpg"
   alt="The Carapace home page, with a dark hero and three buttons" /%}`,

  callout: `{% callout type="note" %}
**Note.** Something worth knowing.
{% /callout %}

{% callout type="tip" %}
**Tip.** A better way to do it.
{% /callout %}

{% callout type="warning" %}
**Warning.** Something that can go wrong.
{% /callout %}`,

  button: `{% stack direction="row" gap="sm" %}
{% button href="/get-started/" label="Get started" /%}

{% button href="/docs/" label="Read the docs" tone="plain" /%}
{% /stack %}`,

  icon: `Free delivery {% icon name="check" label="Included" /%} and no setup fee {% icon name="check" label="Included" /%}

{% icon name="rocket" /%} {% icon name="shield-check" /%} {% icon name="git-branch" /%} {% icon name="heart" /%}`,

  figure: `{% figure caption="From the Carapace spec." %}
> Content never holds logic.
{% /figure %}`,

  details: `{% details summary="Can I use my own domain?" %}
Yes. Point it at your host, the same as any site.
{% /details %}

{% details summary="Can I leave?" %}
Yes. Your content is Markdown files in your own repository.
{% /details %}`,

  aside: `{% aside %}
A carapace is the hard upper shell of a turtle or a crab. The name is about what protects the soft parts.
{% /aside %}`,
};

/** Blocks shown as Markdoc only, with the reason. */
const codeOnly = {
  form: 'A form posts to an address set in the site config, and this site has none. So this one is shown as Markdoc only.',
};

const demo = Object.entries(registry).map(([name, block]) => {
  const source = demos[name] ?? block.example.trimEnd();
  return [
    `## ${name}`,
    '',
    block.description,
    '',
    ...(codeOnly[name]
      ? [codeOnly[name], '', fence(source)]
      : [source, '', '{% details summary="Show the Markdoc" %}', fence(source), '{% /details %}']),
  ].join('\n');
});

write(
  'demo/index.mdoc',
  `---
title: Demo
description: Every Carapace block, rendered live with the Markdoc that made it. This is what a stock site can do before you add anything.
---

# Demo

Every block in a stock Carapace site, rendered live, with the Markdoc that made it underneath. Nothing here is custom. The styling is this site's own stylesheet, and the blocks themselves ship unstyled.

{% callout type="note" %}
This page is generated from the block registry. For every attribute and value, see the [Blocks reference](/docs/blocks/).
{% /callout %}

${demo.join('\n\n')}
`,
);
