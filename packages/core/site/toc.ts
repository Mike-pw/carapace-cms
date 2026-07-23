import { JSDOM } from 'jsdom';

/**
 * Table-of-contents generation (spec §10 item 11) — build-time only,
 * Node-only (jsdom), deliberately never imported by site/templates/docs.ts
 * itself: that file is imported directly by workers/preview/index.ts, a
 * real deployed Worker, and jsdom can't run there (same class of mistake
 * as the sharp/Buffer/git-CLI bugs found earlier building the remote MCP
 * server — caught here proactively instead of via a failed build). Only
 * site/build.ts (Node-only, never bundled into a Worker) calls this;
 * draft previews render without heading ids or a TOC, the same
 * deliberately-simpler-subset precedent already covering images and
 * search there.
 */

export interface TocEntry {
  id: string;
  text: string;
  level: number;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Injects a stable id onto every heading and returns the extracted TOC in
 * one pass, so the anchors and the TOC's links can never disagree with
 * each other. Ids are deduplicated (heading-2, heading-3, ...) since two
 * headings can have identical text.
 */
export function addHeadingIdsAndBuildToc(html: string): { html: string; toc: TocEntry[] } {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const headings = Array.from(dom.window.document.querySelectorAll('h1, h2, h3, h4'));
  const toc: TocEntry[] = [];
  const usedIds = new Set<string>();

  for (const heading of headings) {
    const text = heading.textContent?.trim() ?? '';
    if (!text) continue;

    let id = slugify(text);
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix++;
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);

    heading.setAttribute('id', id);
    toc.push({ id, text, level: Number(heading.tagName[1]) });
  }

  return { html: dom.window.document.body.innerHTML, toc };
}
