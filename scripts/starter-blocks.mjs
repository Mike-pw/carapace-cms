// Writes the block list from the block registry, into the package's guides and into the starter,
// so the list an agent reads can't drift from what the build accepts. Run it after the registry changes:
//   node scripts/starter-blocks.mjs
// `--check` writes nothing and exits 1 when the file is stale. A test runs it that way.
//
// Node 24 reads the registry's TypeScript directly.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registry } from '../packages/astro/src/registry/index.ts';

// The starter's copy goes when the starter moves to a release whose package holds the guides.
const files = ['packages/astro/agents/blocks.md', 'starter/docs/blocks.md'];
const at = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));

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

const blocks = Object.entries(registry).map(([name, block]) =>
  [
    `## ${name}`,
    '',
    `${block.description} ${block.useWhen}`,
    '',
    ...attributeLines(block.attributes),
    '',
    block.children === 'none' ? 'Self-closing. It takes no content.' : 'Holds Markdown and other blocks.',
    '',
    '```markdoc',
    block.example.trimEnd(),
    '```',
  ].join('\n'),
);

/** The whole file. Exported so the test can compare without running a process. */
export const page = `# Blocks

Pages are Markdown plus these ${Object.keys(registry).length} blocks: ${Object.keys(registry).join(', ')}. Nothing else is accepted. An unknown tag, attribute or value fails \`npm run check\` with the file, the line and what to change.

Put a block tag on its own line, with a blank line before and after its content. \`icon\` is the one exception, because it sits inside a line of text.

This file is written from Carapace's block registry by \`scripts/starter-blocks.mjs\` in the Carapace repo. Don't edit it. It holds the blocks of the version in \`.carapace-version\`.

${blocks.join('\n\n')}
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const stale = files.filter((name) => {
      try {
        return readFileSync(at(name), 'utf8') !== page;
      } catch {
        // No file yet counts as stale.
        return true;
      }
    });
    if (stale.length > 0) {
      console.error(`${stale.join(' and ')} ${stale.length === 1 ? 'is' : 'are'} stale. Run: node scripts/starter-blocks.mjs`);
      process.exit(1);
    }
    console.log(`${files.join(' and ')} are up to date.`);
  } else {
    for (const name of files) writeFileSync(at(name), page);
    console.log(`Wrote ${files.join(' and ')}`);
  }
}
