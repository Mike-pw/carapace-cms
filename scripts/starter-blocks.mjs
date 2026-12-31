// Writes the block list from the block registry, into the package's guides,
// so the list an agent reads can't drift from what the build accepts. Run it after the registry changes:
//   node scripts/starter-blocks.mjs
// `--check` writes nothing and exits 1 when a file is stale, missing or left over. A test runs it that way.
//
// Two levels, so an agent reads little: `blocks.md` holds one line for each block, and
// `blocks/<name>.md` holds the whole entry of one. An agent reads the list, then only the blocks a page uses.
//
// Node 24 reads the registry's TypeScript directly.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { currentBlocks, grouped, namedBlocks, registry as whole } from '../packages/astro/src/registry/index.ts';

// The blocks a page is written with. An old name still works, and no guide shows it.
const registry = currentBlocks(whole);

const folder = 'packages/astro/agents';
const at = (name) => fileURLToPath(new URL(`../${folder}/${name}`, import.meta.url));

const show = (value) => (typeof value === 'string' ? `"${value}"` : String(value));

const attributeLines = (attributes) => {
  const names = Object.keys(attributes);
  if (names.length === 0) return ['No attributes.'];
  return names.map((name) => {
    const a = attributes[name];
    const parts = [`- \`${name}\` (${a.type}, ${a.required ? 'required' : 'optional'}). ${a.description}`];
    if (a.values) parts.push(` One of ${a.values.map((v) => `\`${show(v)}\``).join(', ')}.`);
    if (a.alsoTrue !== undefined) parts.push(` Left out, it is off.`);
    if (a.default !== undefined) parts.push(` Default \`${show(a.default)}\`.`);
    return parts.join('');
  });
};

/** The whole entry of one block: what an agent reads once it has picked the block. */
const entry = (name, block) =>
  `${[
    `# ${name}`,
    '',
    `${block.description} ${block.useWhen}`,
    '',
    ...attributeLines(block.attributes),
    ...(namedBlocks.includes(name) ? [`- \`.name\` (optional). A name of the site's own, to style this one in \`custom.css\`: \`{% ${name} .intro %}\` is \`.intro\` there.`] : []),
    '',
    block.children === 'none' ? 'Self-closing. It takes no content.' : block.useWhen.includes('and nothing else') ? 'Holds only Markdown images.' : 'Holds Markdown and other blocks.',
    '',
    '```markdoc',
    block.example.trimEnd(),
    '```',
  ].join('\n')}\n`;

const names = Object.keys(registry);

/** A block's line in the list. That a block may still change is said in its own file, which is read before it is used. */
const inList = (useWhen) => useWhen.replace(' May change before 1.0.', '');

/** The list: one line for each block, and where its entry is. */
const list = `# Blocks

Pages are Markdown plus these ${names.length} blocks, and blocks of the site's own (\`own-blocks.md\`).

**Start here.** Most pages are plain Markdown inside \`hero\`, \`section\`, \`grid\`, \`card\` and \`button\`. Reach for another block when the page has what that block is for.

Find what the page wants to show in the lists, then read only the file of each block it uses: \`blocks/card.md\`, beside this file, holds card's attributes and an example.

${grouped(registry)
  .map(({ title, names: inGroup }) => `## ${title}\n\n${inGroup.map((name) => `- \`${name}\`: ${inList(registry[name].useWhen)}`).join('\n')}\n`)
  .join('\n')}
Put a block tag on its own line, with a blank line before and after its content. \`icon\`, \`badge\` and \`output\` go inside a line of text.

These files are written from Carapace's block registry, for the version of the package that is installed. Don't edit them.
`;

/** Every file, by its name in the guides' folder. Exported so a test can read them without running a process. */
export const pages = { 'blocks.md': list, ...Object.fromEntries(names.map((name) => [`blocks/${name}.md`, entry(name, registry[name])])) };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const written = existsSync(at('blocks')) ? readdirSync(at('blocks')).map((name) => `blocks/${name}`) : [];
  const leftOver = written.filter((name) => !Object.hasOwn(pages, name));
  if (process.argv.includes('--check')) {
    const stale = Object.keys(pages).filter((name) => !existsSync(at(name)) || readFileSync(at(name), 'utf8') !== pages[name]);
    if (stale.length + leftOver.length > 0) {
      console.error(`The block list is stale: ${[...stale, ...leftOver].map((name) => `${folder}/${name}`).join(', ')}. Run: node scripts/starter-blocks.mjs`);
      process.exit(1);
    }
    console.log(`The block list is up to date: ${folder}/blocks.md and ${names.length} files in ${folder}/blocks/.`);
  } else {
    mkdirSync(at('blocks'), { recursive: true });
    for (const name of leftOver) rmSync(at(name));
    for (const [name, text] of Object.entries(pages)) writeFileSync(at(name), text);
    console.log(`Wrote ${folder}/blocks.md and ${names.length} files in ${folder}/blocks/.`);
  }
}
