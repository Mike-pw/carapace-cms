// Writes content/docs/blocks.mdoc from the block registry, so the reference
// can't drift from what the build accepts. Run it after the registry changes:
//   node scripts/blocks-page.mjs
// Node 24 reads the registry's TypeScript directly.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registry } from '../../../packages/astro/src/registry/index.ts';

const out = fileURLToPath(new URL('../content/docs/blocks.mdoc', import.meta.url));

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

const sections = Object.entries(registry).map(([name, block]) =>
  [
    `## ${name}`,
    '',
    `${block.description} ${block.useWhen}`,
    '',
    ...attributeLines(block.attributes),
    '',
    block.children === 'none' ? 'Self-closing. It takes no content.' : 'Holds Markdown and other blocks.',
    '',
    '```markdoc {% process=false %}',
    block.example.trimEnd(),
    '```',
  ].join('\n'),
);

const page = `---
title: Blocks
description: Every Carapace block, its attributes and the values each one takes, with an example of each. Generated from the block registry.
---

# Blocks

Pages are Markdown plus these ${Object.keys(registry).length} blocks. Nothing else is accepted. An unknown tag, attribute or value stops the build with the file and what to change.

{% callout type="note" %}
This page is generated from the block registry, the same source the Markdoc schema comes from. If it says an attribute exists, the build accepts it.
{% /callout %}

Put a block tag on its own line, with a blank line before and after its content. \`icon\` is the one exception, because it sits inside a line of text. See [Writing content](/docs/writing-content/) for the rules around blocks.

${sections.join('\n\n')}
`;

writeFileSync(out, page);
console.log(`Wrote ${out}`);
