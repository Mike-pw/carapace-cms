import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { organizationJsonLd } from '../structured-data.ts';
import { loadAdopterConfig } from '../resolve-override.ts';
import { getSiteInfo } from '../site-info.ts';

const { SITE_NAME } = await loadAdopterConfig();

export interface RenderedHome {
  html: string;
  jsonLdContents: string[];
}

/**
 * Repurposed 2026-07-24 — this used to be the post listing (moved to
 * blog-index.default.ts, now at /blog/). A brand-new site's homepage
 * showing a bare list of demo posts read as unfinished, not welcoming;
 * this is the actual front door instead, with the post list one click
 * away via the nav.
 */
export function renderHome(canonicalUrl: string): RenderedHome {
  const docsLandingPath = getSiteInfo().docsLandingPath ?? '/docs/';
  const body = `<main class="home" id="main-content">
<h1>Welcome to ${escapeHtml(SITE_NAME)}</h1>
<p>Your Carapace site is up and running. This is a git-native CMS: your content lives in a git repo, edits happen through an MCP server, and the site itself is a static build — no database, no CMS server to run.</p>
<p>From here:</p>
<ul>
<li><a href="/blog/">Read the blog</a> — a few posts to get you started, replace them with your own whenever you're ready.</li>
<li><a href="${escapeHtml(docsLandingPath)}">Browse the docs</a> — how the pieces fit together, plus reference material for every MCP tool.</li>
<li><a href="/about/">Read the About page</a> — what Carapace is and how content gets published.</li>
</ul>
</main>`;

  const jsonLdContents = [JSON.stringify(organizationJsonLd())];
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: SITE_NAME,
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
