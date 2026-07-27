import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { z } from 'zod';
import { toolDefs } from '../mcp-server/tools.ts';
import {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOWED_CODE_LANGUAGE_CLASSES,
  ALLOWED_CALLOUT_CLASSES,
} from '../lib/sanitize.ts';
import { escapeHtml } from './html.ts';
import { getSiteInfo } from './site-info.ts';
import { renderBreadcrumb } from './breadcrumb.ts';
import { resolveOverridableModule } from './resolve-override.ts';
import type { layout as LayoutFn } from './templates/layout.default.ts';
import type { renderSidebar as RenderSidebarFn } from './templates/docs.default.ts';
import type { DocsNavSection } from './docs-nav.ts';

// Resolved the same way build.ts resolves these for the primary docs
// templates — an adopter who overrides site/templates/layout.ts or
// docs.ts gets that override reflected here too, so an auto-generated
// reference page (Tool Reference, Style Guide, etc.) still matches the
// rest of their docs section visually.
const { layout } = await resolveOverridableModule<{ layout: typeof LayoutFn }>(
  'site/templates/layout.ts',
  () => import('./templates/layout.default.ts'),
);
const { renderSidebar } = await resolveOverridableModule<{ renderSidebar: typeof RenderSidebarFn }>(
  'site/templates/docs.ts',
  () => import('./templates/docs.default.ts'),
);

export interface ReferencePage {
  html: string;
}

function wrapReferencePage(
  title: string,
  bodyHtml: string,
  canonicalUrl: string,
  nav: DocsNavSection[],
  currentSlug: string,
): ReferencePage {
  // Visual-only — matches docs.default.ts's Home > Docs > title breadcrumb
  // exactly, but these auto-generated reference pages carry no
  // structured-data (ReferencePage has no jsonLdContents field, unlike
  // RenderedDocsPage) at all yet, so there's no breadcrumbJsonLd call to
  // keep in sync here the way there is on a real docs page.
  const breadcrumbHtml = renderBreadcrumb([
    { label: getSiteInfo().name, href: '/' },
    { label: 'Docs', href: '/docs/' },
    { label: title },
  ]);
  const body = `<div class="docs-layout">
${renderSidebar(nav, currentSlug)}
<article class="docs-reference" id="main-content" data-pagefind-body>
${breadcrumbHtml}
<h1>${escapeHtml(title)}</h1>
${bodyHtml}
</article>
</div>`;
  return { html: layout({ title, body, extraStyles: ['/docs.css'], canonicalUrl }) };
}

/**
 * Reads mcp-server/tools.ts's own toolDefs export directly — the tool list
 * this renders is never a second copy that can drift, it's the exact data
 * structure registerTools() uses to wire up the live server.
 */
export function buildToolReference(): string {
  const rows = toolDefs
    .map((t) => {
      const params = t.inputSchema
        ? Object.entries(t.inputSchema)
            // ZodRawShape's value type is zod's core $ZodType, which doesn't
            // declare .isOptional() — the runtime objects are full ZodType
            // instances that genuinely have it (proven by the tests), so
            // narrow rather than restructure real working code.
            .map(([name, schema]) => `${name}${(schema as z.ZodType).isOptional() ? '?' : ''}`)
            .join(', ')
        : '(none)';
      return `<tr><td><code>${escapeHtml(t.name)}</code></td><td>${escapeHtml(t.description)}</td><td><code>${escapeHtml(params)}</code></td></tr>`;
    })
    .join('\n');

  return `<table>
<thead><tr><th scope="col">Tool</th><th scope="col">Description</th><th scope="col">Parameters</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
}

/**
 * Reads lib/sanitize.ts's own allowlist exports directly — same "no second
 * copy to drift" reasoning as the tool reference above.
 */
export function buildStyleGuideReference(): string {
  const list = (items: readonly string[]) => items.map((v) => `<code>${escapeHtml(v)}</code>`).join(', ');
  return `<h2>Allowed tags</h2>
<p>${list(ALLOWED_TAGS)}</p>
<h2>Allowed attributes</h2>
<p>${list(ALLOWED_ATTR)}</p>
<h2>Code block languages</h2>
<p>${list(ALLOWED_CODE_LANGUAGE_CLASSES)}</p>
<h2>Callout types</h2>
<p>${list(ALLOWED_CALLOUT_CLASSES)}</p>`;
}

export interface ConfigVar {
  name: string;
  description: string;
}

/**
 * .env.example is already one comment block per variable, kept current by
 * hand as the real source of truth for what's configurable — parsed here
 * rather than hand-duplicated into a second reference document.
 *
 * No Default column (removed 2026-07-27): most variables here have no
 * literal value written in .env.example at all — their real default lives
 * in application code and is only described in prose — so a column derived
 * solely from the file's own on-disk value showed "(unset)" for nearly
 * every row, conveying nothing. The prose description is the actual
 * source of truth for defaults; duplicating it into a second column just
 * ate space this page needed for the description itself.
 */
export function parseEnvExample(filePath = path.join(process.cwd(), '.env.example')): ConfigVar[] {
  const content = fs.readFileSync(filePath, 'utf8');
  const blocks = content.split(/\n\n+/);
  const vars: ConfigVar[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.length > 0);
    const varLine = lines.find((l) => /^[A-Z_]+=/.test(l));
    if (!varLine) continue;
    const eq = varLine.indexOf('=');
    const name = varLine.slice(0, eq);
    const description = lines
      .filter((l) => l.startsWith('#'))
      .map((l) => l.replace(/^#\s?/, ''))
      .join(' ');
    vars.push({ name, description });
  }

  return vars;
}

export function buildConfigReference(): string {
  const rows = parseEnvExample()
    .map((v) => `<tr><td><code>${escapeHtml(v.name)}</code></td><td>${escapeHtml(v.description)}</td></tr>`)
    .join('\n');

  return `<table>
<thead><tr><th scope="col">Variable</th><th scope="col">Description</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
}

export interface ChangelogEntry {
  hash: string;
  date: string;
  subject: string;
}

/**
 * Reads carapace-cms's OWN real commit history — real correction,
 * 2026-07-27: this used to run `git log` against `process.cwd()`, which
 * at an adopter's build time is *their* site repo, not this package's.
 * That's a genuinely different, much sparser history (confirmed live:
 * an adopter's own repo might have a handful of dependency-bump/config
 * commits total), and confirmed wrong directly against the real intent —
 * always "what changed in the engine this site runs on," not "what
 * changed in this one site's own repo."
 *
 * scripts/generate-changelog.ts bakes this package's own git log (scoped
 * to `packages/core` specifically, not the whole monorepo) into
 * dist/CHANGELOG.json at build/publish time — so every published version
 * carries its own history up to that point, with zero git access needed
 * at an adopter's build (an installed npm package has no .git directory
 * at all). Falls back to a live `git log` only when that bundled file
 * doesn't exist yet — local core-repo dev/testing, before a build has
 * run — never at a real adopter's build, where the bundled file is
 * always present.
 */
const BUNDLED_CHANGELOG_PATH = path.join(import.meta.dirname, '..', 'CHANGELOG.json');

export function getChangelogEntries(limit = 200): ChangelogEntry[] {
  if (fs.existsSync(BUNDLED_CHANGELOG_PATH)) {
    const entries = JSON.parse(fs.readFileSync(BUNDLED_CHANGELOG_PATH, 'utf8')) as ChangelogEntry[];
    return entries.slice(0, limit);
  }

  // Local core-repo dev/testing fallback only — see this function's own
  // comment. Scoped to `packages/core`'s own path (`-- .` run from this
  // package's directory), not the whole monorepo, matching exactly what
  // generate-changelog.ts bakes in for real.
  const output = execFileSync(
    'git',
    ['log', '--pretty=format:%h|%ad|%s', '--date=short', '-n', String(limit), '--', '.'],
    { encoding: 'utf8', cwd: path.join(import.meta.dirname, '..') },
  );

  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, date, ...subjectParts] = line.split('|');
      return { hash, date, subject: subjectParts.join('|') };
    });
}

export function buildChangelog(limit = 200): string {
  const items = getChangelogEntries(limit)
    .map(
      (e) =>
        `<li><code>${escapeHtml(e.hash)}</code> <time datetime="${escapeHtml(e.date)}">${escapeHtml(e.date)}</time> — ${escapeHtml(e.subject)}</li>`,
    )
    .join('\n');

  return `<ul class="changelog">
${items}
</ul>`;
}

export function renderToolReferencePage(canonicalUrl: string, nav: DocsNavSection[]): ReferencePage {
  return wrapReferencePage('MCP Tool List', buildToolReference(), canonicalUrl, nav, 'reference/tools');
}

export function renderStyleGuideReferencePage(canonicalUrl: string, nav: DocsNavSection[]): ReferencePage {
  return wrapReferencePage('Style Guide', buildStyleGuideReference(), canonicalUrl, nav, 'reference/style-guide');
}

export function renderConfigReferencePage(canonicalUrl: string, nav: DocsNavSection[]): ReferencePage {
  return wrapReferencePage('Configuration', buildConfigReference(), canonicalUrl, nav, 'reference/config');
}

export function renderChangelogPage(canonicalUrl: string, nav: DocsNavSection[]): ReferencePage {
  return wrapReferencePage('Changelog', buildChangelog(), canonicalUrl, nav, 'reference/changelog');
}
