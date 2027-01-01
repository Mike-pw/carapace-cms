// The site both smoke tests build: a fresh site in a folder of its own, with no page files,
// installed with plain npm (no workspace links), then checked and built.
// `pack-smoke.mjs` installs the packed tarball into it, before a release.
// `registry-smoke.mjs` installs the published version from npm, after one.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

/**
 * Writes the site into `site`, installs `packages` (tarball paths, or names with a version)
 * beside Astro and Markdoc, and throws on the first thing that is not as it should be.
 * `version` is the Carapace version the site says its content is at.
 */
export function smokeSite(site, packages, version) {
/* The body is not indented: its template strings hold page text that has to start at column 0. */
const write = (file, contents) => {
  mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
  writeFileSync(path.join(site, file), contents);
};

write('package.json', JSON.stringify({ name: 'pack-smoke-site', private: true, type: 'module' }, null, 2));
// Every site records the Carapace version its content is at. \`carapace check\` fails without it.
write('.carapace-version', `${version}\n`);
write(
  'astro.config.mjs',
  `import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';
// A plugin with a metadata field and a block. It is listed here and nowhere else, so the page
// builds only if markdoc.config.mjs and src/content.config.ts both get the list from this file.
const stickers = {
  name: 'stickers',
  schema: { owner: { type: 'string', description: 'Who keeps the page up to date.', example: 'owner: Dana' } },
  components: {
    sticker: {
      description: 'A short label.',
      useWhen: 'A word or two should stand out as a label.',
      attributes: { label: { type: 'string', description: 'The words on the sticker.', required: true } },
      children: 'none',
      example: '{% sticker label="New" /%}',
      markdown: ({ label }) => String(label),
      behaviour: null,
      component: './src/blocks/Sticker.astro',
    },
  },
};
export default defineConfig({
  integrations: [
    markdoc(),
    carapace({
      forms: { newsletter: { endpoint: 'https://forms.example.com/signup', fields: [{ name: 'email', label: 'Email', type: 'email', required: true }] } },
      // Not on the default embed list, so \`carapace check\` passes the page only if it reads this file.
      embeds: ['www.loom.com'],
      plugins: [stickers],
    }),
  ],
});
`,
);
write(
  'markdoc.config.mjs',
  `import carapaceMarkdoc from '@carapace-cms/astro/markdoc';
export default { extends: [carapaceMarkdoc()] };
`,
);
write(
  'src/content.config.ts',
  `import { pages } from '@carapace-cms/astro/content';
export const collections = { pages: pages() };
`,
);
write('src/blocks/Sticker.astro', '---\nconst { label } = Astro.props;\n---\n<p class="sticker">{label}</p>\n');
// What the default layout draws the header and the footer from.
// A new site: "setup" is true until its first build, and until then the check doesn't ask for its address.
write('content/site.json', JSON.stringify({ name: 'Smoke site', setup: true, nav: [{ label: 'Home', href: '/' }] }, null, 2));
// The site's own stylesheet, which loads after the package's.
// A colour for light and for dark: one set for light only is used in dark too, where the check fails it as unreadable.
write('src/styles/theme.css', ':root {\n  --accent: #b00020;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --accent: #ff8a9b;\n  }\n}\n');
write('src/styles/custom.css', '.smoke-rule {\n  margin: 0;\n}\n');
write(
  'content/index.mdoc',
  `---
title: Pack smoke
description: A site built from the packed package, with no page files.
owner: Dana
---

# Pack smoke

{% callout type="warning" %}
Built from the packed package.
{% /callout %}

An icon {% icon name="check" /%} reads the icon set from the package.

{% form name="newsletter" /%}

{% sticker label="From a plugin" /%}

![A picture next to the page](./workshop.png)

{% embed src="./bell.mp3" alt="The shop bell" /%}

{% embed
   src="https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184"
   alt="A walk through the settings" /%}
`,
);
write('content/bell.mp3', 'not a real sound, and the build never opens it');
copyFileSync(path.join(root, 'packages/astro/test/fixtures/basic/content/workshop.png'), path.join(site, 'content/workshop.png'));
run('npm', ['install', '--no-audit', '--no-fund', 'astro@^7.5.3', '@astrojs/markdoc@^2.1.7', ...packages], site);
// The `carapace` command comes from the package's `bin`, which npm links on install.
// In CI, `check` also asks GitHub whether main is protected. This script reads the exact output, so it runs as a person would.
const { GITHUB_ACTIONS: _ci, ...notCi } = process.env;
const check = () => {
  try {
    // The check ends with a line about the browser: the page was opened and nothing was found, or this machine has no browser.
    // Either is a pass here, so the line is taken off before the rest is read exactly. A finding would not be.
    const said = execFileSync('npx', ['carapace', 'check'], { cwd: site, encoding: 'utf8', env: notCi });
    return { code: 0, output: said.replace(/\n1 page (opened in a browser[^\n]* Nothing found\.[^\n]*|wasn’t opened in a browser[^\n]*)\n$/, '') };
  } catch (error) {
    return { code: error.status, output: `${error.stdout}${error.stderr}` };
  }
};
// The check builds the site too, with the site's own Astro, and checks the built page.
// A site's first run also starts its list of addresses, and says so.
const passes = 'No problems in 1 page.\n\nNo problems in 1 built page.\n';
const started = "\nStarted content/addresses.txt with the site's 1 address. Commit it: from now on the check fails when one of them stops answering.\n";
const first = check();
if (first.code !== 0 || first.output !== passes + started) {
  throw new Error(`carapace check should pass the fresh site and start its address list. Exit ${first.code}:\n${first.output}`);
}
if (!readFileSync(path.join(site, 'content/addresses.txt'), 'utf8').endsWith('\n/\n')) throw new Error('carapace check should write the home page into content/addresses.txt.');
const clean = check();
if (clean.code !== 0 || clean.output !== passes) {
  throw new Error(`carapace check should pass the fresh site. Exit ${clean.code}:\n${clean.output}`);
}
if (existsSync(path.join(site, 'dist'))) throw new Error('carapace check should build into a temporary folder, not dist/.');
console.log('\ncarapace check passes the fresh site and its built page, with the embed list from its Astro config.');

const formatted = execFileSync('npx', ['carapace', 'format'], { cwd: site, encoding: 'utf8' });
if (formatted !== 'All 1 page already formatted.\n') throw new Error(`carapace format should find the page formatted:\n${formatted}`);
console.log('carapace format runs from the installed package.');

run('npx', ['astro', 'build'], site);

write('content/bad.mdoc', '---\ntitle: Bad\ndescription: A page with a tag outside the registry.\n---\n\n# Bad\n\n{% lightbox %}\nPhotos.\n{% /lightbox %}\n');
const bad = check();
if (bad.code !== 1 || !bad.output.includes("content/bad.mdoc:8  error  'lightbox' is not a tag in the registry.")) {
  throw new Error(`carapace check should fail a page with an unknown tag. Exit ${bad.code}:\n${bad.output}`);
}
console.log('carapace check fails a page with an unknown tag, with its file and line.');

const page = path.join(site, 'dist/index.html');
if (!existsSync(page)) throw new Error('Build produced no dist/index.html');
const html = readFileSync(page, 'utf8');
// The page comes from the injected route and the default layout. callout is a
// plain component. icon imports the package's compiled code and Lucide, form
// reads the site's settings, and embed finds a file next to the page through
// import.meta.glob, so each proves a different kind of import.
const blocks = [
  '<div class="callout callout-warning" role="note"><p>Built from the packed package.</p></div>',
  '<svg class="icon icon-check"',
  '<form class="form" method="post" action="https://forms.example.com/signup">',
  '<audio class="media media-audio" src="/_astro/bell.',
  '<title>Pack smoke</title>',
  // The default layout, with the name and the menu from content/site.json.
  '<a class="brand" href="/" aria-label="Smoke site, home">Smoke site</a>',
  '<li><a href="/" aria-current="page">Home</a></li>',
  '<p class="footer-small">Built with <a href="https://carapace-cms.com">Carapace</a></p>',
  // The plugin's block, with the plugin's own component.
  '<p class="sticker">From a plugin</p>',
  // The embed list in the config reaches the page, and the policy is written from it.
  '<iframe class="media media-embed" src="https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184"',
  `<meta http-equiv="content-security-policy" content="object-src 'none';base-uri 'none';frame-src https://www.loom.com;`,
  `'strict-dynamic'; style-src 'self' ;">`,
];
// A picture next to the page: AVIF first with WebP behind it, its width and height, and loaded at once as the page's first.
const picture = html.match(/<picture><source srcset="\/_astro\/workshop\.[\w-]+\.avif[^"]*" type="image\/avif"[^>]*><img [^>]*>/)?.[0] ?? '';
if (!/src="\/_astro\/workshop\.[\w-]+\.webp"/.test(picture) || !['alt="A picture next to the page"', 'width="80"', 'height="60"', 'fetchpriority="high"'].every((part) => picture.includes(part)) || picture.includes('loading="lazy"')) {
  throw new Error(`The built page has no optimised image:\n${html}`);
}
for (const block of blocks) {
  if (!html.includes(block)) throw new Error(`The built page is missing a block. Expected ${block} in:\n${html}`);
}
// The package's stylesheet is one file on the page, with the site's theme after it and the site's own rules last.
const sheets = [...html.matchAll(/<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/g)].map((match) => match[1]);
if (sheets.length !== 1) throw new Error(`The built page should link one stylesheet. It links ${sheets.length}:\n${html}`);
const css = readFileSync(path.join(site, 'dist', sheets[0]), 'utf8');
const theirs = css.indexOf('--accent:#b00020');
if (!css.includes('.callout-warning') || theirs < 0 || theirs < css.indexOf('--accent:#2f5bd3') || css.indexOf('.smoke-rule') < theirs) {
  throw new Error(`The stylesheet should hold the blocks' styles, then the site's theme.css, then its custom.css:\n${css.slice(0, 600)}`);
}
if (html.includes('data-astro') || html.includes('<article')) {
  throw new Error(`The built page has a generated attribute or an <article>:\n${html}`);
}

}
