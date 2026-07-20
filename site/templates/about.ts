import { escapeHtml } from '../html.ts';
import { layout } from './layout.ts';
import { SITE_NAME } from '../config.ts';

// Placeholder content — a stand-in so the top nav has a real destination to
// preview against, not a filled-out About page. Replace with real copy
// whenever that's written.
export function renderAbout(canonicalUrl: string): string {
  const body = `<main class="home" id="main-content">
<h1>About</h1>
<p>This is placeholder copy for the About page — swap it out for the real thing whenever it's ready.</p>
<p>${escapeHtml(SITE_NAME)} is a git-native CMS: content lives in a git repo, edits happen through an MCP server, and the site itself is a static build with no database and no CMS server to run.</p>
</main>`;

  return layout({
    title: `About — ${SITE_NAME}`,
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
  });
}
