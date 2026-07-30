import type { Post } from '../../lib/posts.ts';
import { outputPath } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';

/**
 * A single docs_version's page listing (spec §10 item 11's version
 * switcher) — same plain-link-listing shape and `.docs-index` reuse as
 * renderDocsIndex in templates/docs.ts, since this is the same kind of page
 * (an index, not an article) just pre-filtered to one version. Plain
 * anchors, not a JS-driven <select> — this project's default is zero
 * client JS unless real interactivity earns its cost (search is the one
 * exception, built deliberately); a reader "switching" versions by
 * following a link satisfies the spec's "see and change it" without
 * introducing any.
 */
export function renderDocsVersionPage(version: string, docs: Post[], canonicalUrl: string): { html: string } {
  const items = docs
    .map((d) => `<li><a href="/docs/${outputPath(d)}/">${escapeHtml(d.title)}</a></li>`)
    .join('\n');

  const body = `<main class="docs-index" id="main-content">
<p><a href="/docs/">&larr; All docs</a></p>
<h1>Docs — version ${escapeHtml(version)}</h1>
<ul>
${items}
</ul>
</main>`;

  const html = layout({ title: `Docs — v${version}`, body, extraStyles: ['/docs.css'], canonicalUrl });
  return { html };
}
