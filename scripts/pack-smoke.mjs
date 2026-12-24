// Tests the path real users take: pack the published packages, install the
// tarballs into a fresh site in a temp folder with plain npm (no workspace
// links), check it and build it. Catches a missing file in `files`, a wrong
// `exports` or a `bin` that doesn't run.
// Once the real starter is built on the packages (v0.2), this copies the
// starter instead of writing a site by hand.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

const work = mkdtempSync(path.join(tmpdir(), 'carapace-pack-'));
const tarballs = path.join(work, 'tarballs');
mkdirSync(tarballs);

const packages = ['astro'];
for (const name of packages) {
  const dir = path.join(root, 'packages', name);
  run('pnpm', ['build'], dir);
  run('pnpm', ['pack', '--pack-destination', tarballs], dir);
}
const files = readdirSync(tarballs).filter((f) => f.endsWith('.tgz'));
if (files.length !== packages.length) throw new Error(`Expected ${packages.length} tarballs, got ${files.length}`);

// `tsc` doesn't compile .astro files or the stylesheet, so they ship as source.
// Every one of them has to be in the tarball.
const sources = ['components', 'routes', 'layouts', 'styles'].flatMap((folder) =>
  readdirSync(path.join(root, 'packages/astro', folder)).map((file) => `${folder}/${file}`),
);
const packed = execFileSync('tar', ['-tzf', path.join(tarballs, files[0])], { encoding: 'utf8' }).split('\n');

// Nothing from this repo but the package itself reaches a site: no research notes, tests,
// fixtures or website. Each entry's top folder or file has to be one of these.
const allowedFolders = ['bin', 'dist', 'components', 'routes', 'layouts', 'styles'];
const allowedFiles = ['README.md', 'LICENSE', 'package.json'];
const outside = (entries) =>
  entries
    .filter(Boolean)
    .map((entry) => entry.replace(/^package\//, ''))
    .filter((entry) => {
      const [top, ...rest] = entry.split('/');
      return rest.length > 0 ? !allowedFolders.includes(top) : !allowedFiles.includes(top);
    });
// The rule itself, on a list that breaks it, so it can't quietly pass everything.
if (outside(['package/dist/index.js', 'package/test/check.test.ts', 'package/SPEC.md', 'package/dist']).join() !== 'test/check.test.ts,SPEC.md,dist') {
  throw new Error('The tarball rule should refuse a file outside the allowed folders and files.');
}
const extra = outside(packed);
if (extra.length > 0) throw new Error(`The tarball holds files outside ${[...allowedFolders, ...allowedFiles].join(', ')}:\n${extra.join('\n')}`);
const absent = allowedFiles.filter((file) => !packed.includes(`package/${file}`));
if (absent.length > 0) throw new Error(`The tarball is missing ${absent.join(', ')}.`);
console.log(`\nTarball holds only ${[...allowedFolders, ...allowedFiles].join(', ')}.`);
const missing = sources.filter((file) => !packed.includes(`package/${file}`));
if (missing.length > 0) throw new Error(`The tarball is missing source files: ${missing.join(', ')}`);
console.log(`\nTarball holds all ${sources.length} .astro files and stylesheets.`);

const site = path.join(work, 'site');
const write = (file, contents) => {
  mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
  writeFileSync(path.join(site, file), contents);
};

write('package.json', JSON.stringify({ name: 'pack-smoke-site', private: true, type: 'module' }, null, 2));
// Every site records the Carapace version its content is at. \`carapace check\` fails without it.
const { version } = JSON.parse(readFileSync(path.join(root, 'packages/astro/package.json'), 'utf8'));
write('.carapace-version', `${version}\n`);
write(
  'astro.config.mjs',
  `import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';
// A plugin with a metadata field and a block. It is listed here and nowhere else, so the page
// builds only if markdoc.config.mjs and src/content.config.ts both get the list from this file.
const badges = {
  name: 'badges',
  schema: { owner: { type: 'string', description: 'Who keeps the page up to date.', example: 'owner: Dana' } },
  components: {
    badge: {
      description: 'A short label.',
      useWhen: 'A word or two should stand out as a label.',
      attributes: { label: { type: 'string', description: 'The words on the badge.', required: true } },
      children: 'none',
      example: '{% badge label="New" /%}',
      markdown: ({ label }) => String(label),
      behaviour: null,
      component: './src/blocks/Badge.astro',
    },
  },
};
export default defineConfig({
  integrations: [
    markdoc(),
    carapace({
      forms: { newsletter: { endpoint: 'https://forms.example.com/signup' } },
      // Not on the default embed list, so \`carapace check\` passes the page only if it reads this file.
      embeds: ['www.loom.com'],
      plugins: [badges],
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
write('src/blocks/Badge.astro', '---\nconst { label } = Astro.props;\n---\n<p class="badge">{label}</p>\n');
// What the default layout draws the header and the footer from.
write('content/site.json', JSON.stringify({ name: 'Smoke site', nav: [{ label: 'Home', href: '/' }] }, null, 2));
// The site's own stylesheet, which loads after the package's.
write('src/styles/custom.css', ':root {\n  --accent: #b00020;\n}\n');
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

{% form name="newsletter" type="signup" /%}

{% badge label="From a plugin" /%}

{% media src="./workshop.png" alt="A picture next to the page" /%}

{% media
   type="embed"
   src="https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184"
   alt="A walk through the settings" /%}
`,
);
copyFileSync(path.join(root, 'packages/astro/test/fixtures/basic/content/workshop.png'), path.join(site, 'content/workshop.png'));
run(
  'npm',
  ['install', '--no-audit', '--no-fund', 'astro@^7.5.3', '@astrojs/markdoc@^2.1.7', ...files.map((f) => path.join(tarballs, f))],
  site,
);
// The `carapace` command comes from the package's `bin`, which npm links on install.
const check = () => {
  try {
    return { code: 0, output: execFileSync('npx', ['carapace', 'check'], { cwd: site, encoding: 'utf8' }) };
  } catch (error) {
    return { code: error.status, output: `${error.stdout}${error.stderr}` };
  }
};
// The check builds the site too, with the site's own Astro, and checks the built page.
const clean = check();
if (clean.code !== 0 || clean.output !== 'No problems in 1 page.\n\nNo problems in 1 built page.\n') {
  throw new Error(`carapace check should pass the fresh site. Exit ${clean.code}:\n${clean.output}`);
}
if (existsSync(path.join(site, 'dist'))) throw new Error('carapace check should build into a temporary folder, not dist/.');
console.log('\ncarapace check passes the fresh site and its built page, with the embed list from its Astro config.');

const formatted = execFileSync('npx', ['carapace', 'format'], { cwd: site, encoding: 'utf8' });
if (formatted !== 'All 1 page already formatted.\n') throw new Error(`carapace format should find the page formatted:\n${formatted}`);
console.log('carapace format runs from the packed package.');

run('npx', ['astro', 'build'], site);

write('content/bad.mdoc', '---\ntitle: Bad\ndescription: A page with a tag outside the registry.\n---\n\n# Bad\n\n{% gallery %}\nPhotos.\n{% /gallery %}\n');
const bad = check();
if (bad.code !== 1 || !bad.output.includes("content/bad.mdoc:8  error  'gallery' is not a tag in the registry.")) {
  throw new Error(`carapace check should fail a page with an unknown tag. Exit ${bad.code}:\n${bad.output}`);
}
console.log('carapace check fails a page with an unknown tag, with its file and line.');

const page = path.join(site, 'dist/index.html');
if (!existsSync(page)) throw new Error('Build produced no dist/index.html');
const html = readFileSync(page, 'utf8');
// The page comes from the injected route and the default layout. callout is a
// plain component. icon imports the package's compiled code and Lucide, form
// reads the site's settings, and media finds a file next to the page through
// import.meta.glob, so each proves a different kind of import.
const blocks = [
  '<aside class="callout callout-warning"><p>Built from the packed package.</p></aside>',
  '<svg class="icon icon-check"',
  '<form class="form form-signup" method="post" action="https://forms.example.com/signup">',
  '<title>Pack smoke</title>',
  // The default layout, with the name and the menu from content/site.json.
  '<a class="brand" href="/" aria-label="Smoke site, home">Smoke site</a>',
  '<li><a href="/" aria-current="page">Home</a></li>',
  '<p class="footer-small">Built with <a href="https://carapace-cms.com">Carapace</a></p>',
  // The plugin's block, with the plugin's own component.
  '<p class="badge">From a plugin</p>',
  // The embed list in the config reaches the page, and the policy is written from it.
  '<iframe class="media media-embed" src="https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184"',
  `<meta http-equiv="content-security-policy" content="object-src 'none';base-uri 'none';frame-src https://www.loom.com;`,
  `'strict-dynamic'; style-src 'self' ;">`,
];
if (!/<img src="\/_astro\/workshop\.[\w-]+\.webp" alt="A picture next to the page"[^>]* width="80" height="60"/.test(html)) {
  throw new Error(`The built page has no optimised media image:\n${html}`);
}
for (const block of blocks) {
  if (!html.includes(block)) throw new Error(`The built page is missing a block. Expected ${block} in:\n${html}`);
}
// The package's stylesheet is one file on the page, with the site's own after it.
const sheets = [...html.matchAll(/<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/g)].map((match) => match[1]);
if (sheets.length !== 1) throw new Error(`The built page should link one stylesheet. It links ${sheets.length}:\n${html}`);
const css = readFileSync(path.join(site, 'dist', sheets[0]), 'utf8');
const theirs = css.indexOf('--accent:#b00020');
if (!css.includes('.callout-warning') || theirs < 0 || theirs < css.indexOf('--accent:#2f5bd3')) {
  throw new Error(`The stylesheet should hold the blocks' styles, then the site's own custom.css:\n${css.slice(0, 600)}`);
}
if (html.includes('data-astro') || html.includes('<article')) {
  throw new Error(`The built page has a generated attribute or an <article>:\n${html}`);
}

rmSync(work, { recursive: true, force: true });
console.log('\nInstall path OK: packed packages installed, `carapace check` ran, and a fresh site with no page files built a page with the default layout, one stylesheet, five blocks, one block from a plugin and a Content Security Policy.');
