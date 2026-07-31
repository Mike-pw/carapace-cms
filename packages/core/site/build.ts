import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pagefind from 'pagefind';
import { getAllPosts, getRelatedPosts, outputPath } from '../lib/posts.ts';
import { COLLECTION_SCHEMAS, postShapedCollectionNames, collectionNamesOfShape } from '../lib/schema-registry.ts';
import type { PostGroup } from './seo.ts';
import type { renderHome as RenderHome } from './templates/home.default.ts';
import type { renderBlogIndex as RenderBlogIndex } from './templates/blog-index.default.ts';
import type { renderCategoryPage as RenderCategoryPage } from './templates/category.default.ts';
import type { renderAbout as RenderAbout } from './templates/about.default.ts';
import type { renderPost as RenderPost } from './templates/post.default.ts';
import type { renderNotFound as RenderNotFound } from './templates/notfound.default.ts';
import type { renderDocsPage as RenderDocsPage, renderDocsIndex as RenderDocsIndex } from './templates/docs.default.ts';
import type { renderDocsVersionPage as RenderDocsVersionPage } from './templates/docs-version.default.ts';
import {
  renderToolReferencePage,
  renderStyleGuideReferencePage,
  renderConfigReferencePage,
  renderChangelogPage,
} from './docs-reference.ts';
import { buildDocsNav, flattenDocsNav, getPrevNext, getAllDocsVersions, REFERENCE_PAGES } from './docs-nav.ts';
import { addHeadingIdsAndBuildToc } from './toc.ts';
import { processPostImages } from './images.ts';
import { processVideoEmbeds, extractVideoEmbeds } from './embeds.ts';
import { processImageCompare } from './image-compare.ts';
import { processAvatar } from './avatar.ts';
import { processSectionBackground } from './section-background.ts';
import { processContactForm } from './contact-form.ts';
import { processIcons } from './icons.ts';
import { pullImageCache, pushImageCache, pruneImageCache } from './image-cache-remote.ts';
import { generateSitemap, generateRobotsTxt, generateLlmsTxt, generateRssFeed } from './seo.ts';
import { videoObjectJsonLd } from './structured-data.ts';
import { htmlToMarkdown } from './markdown.ts';
import { generateOgImage } from './og-image.ts';
import { writeTokensCss } from './tokens-css.ts';
import { buildHeadersFile, scriptHash, type PathScriptHashes } from './headers.ts';
import { checkInternalLinks } from './link-check.ts';
import { SPECULATION_RULES_CONTENT } from './speculation-rules.ts';
import { loadAdopterConfig, resolveOverridableModule, resolveOverridableDir, resolveOverridableFile } from './resolve-override.ts';
import { configureSiteInfo } from './site-info.ts';
import { configureNav } from './nav-info.ts';
import { readNav, readCollections, readSite } from '../lib/content-ops.ts';

const { SITE_URL, SITE_NAME, SITE_DESCRIPTION } = await loadAdopterConfig();
// The site single (lib/site.ts) overrides these env-var-sourced
// defaults field by field when set — the real fix for a live incident
// where SITE_NAME/SITE_URL sat silently wrong in Cloudflare dashboard env
// vars with no git history of the change (see lib/site.ts's own
// docstring). Read once, reused by both configureSiteInfo calls below.
const site = readSite();
// layout.default.ts and structured-data.ts read site name/description/url
// from here rather than resolving config.ts themselves — they're also
// bundled directly into workers/preview (via post.default.ts/docs.default.ts),
// where fs-based config resolution is structurally impossible. See
// site-info.ts's own comment for the full reasoning.
configureSiteInfo({
  name: site.siteName ?? SITE_NAME,
  description: site.description ?? SITE_DESCRIPTION,
  url: site.siteUrl ?? SITE_URL,
  sameAs: site.sameAs,
  ogImage: site.ogImage,
});

// This package's own default site/styles/ dir, for when the consumer has
// no site/styles/ override at all (carapace-cms.com's own dogfooded state
// today — spec item 18a's "real proof").
const PACKAGE_DEFAULT_STYLES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'styles');
// Same idea, one file instead of a directory — see resolveOverridableFile's
// own comment for why public/ needs file-granularity, not
// resolveOverridableDir's whole-directory swap.
const PACKAGE_DEFAULT_SEARCH_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'search.js');
const PACKAGE_DEFAULT_CODE_COPY_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'code-copy.js');
const PACKAGE_DEFAULT_IN_VIEW_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'in-view.js');
const PACKAGE_DEFAULT_REVEAL_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'reveal.js');
const PACKAGE_DEFAULT_COUNTER_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'counter.js');
const PACKAGE_DEFAULT_TOGGLE_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'toggle.js');
const PACKAGE_DEFAULT_SELECT_GROUP_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'select-group.js');
const PACKAGE_DEFAULT_BACK_TO_TOP_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'back-to-top.js');
const PACKAGE_DEFAULT_SCROLLSPY_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'scrollspy.js');
const PACKAGE_DEFAULT_MARQUEE_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'marquee.js');
const PACKAGE_DEFAULT_IMAGE_COMPARE_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'image-compare.js');
const PACKAGE_DEFAULT_CONTACT_FORM_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'contact-form.js');
const PACKAGE_DEFAULT_FILTER_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'filter.js');

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const STYLES_DIR = resolveOverridableDir('site/styles', PACKAGE_DEFAULT_STYLES_DIR);
const PUBLIC_DIR = path.join(ROOT, 'public');
const SEARCH_JS_PATH = resolveOverridableFile('public/search.js', PACKAGE_DEFAULT_SEARCH_JS);
const CODE_COPY_JS_PATH = resolveOverridableFile('public/code-copy.js', PACKAGE_DEFAULT_CODE_COPY_JS);
const IN_VIEW_JS_PATH = resolveOverridableFile('public/in-view.js', PACKAGE_DEFAULT_IN_VIEW_JS);
const REVEAL_JS_PATH = resolveOverridableFile('public/reveal.js', PACKAGE_DEFAULT_REVEAL_JS);
const COUNTER_JS_PATH = resolveOverridableFile('public/counter.js', PACKAGE_DEFAULT_COUNTER_JS);
const TOGGLE_JS_PATH = resolveOverridableFile('public/toggle.js', PACKAGE_DEFAULT_TOGGLE_JS);
const SELECT_GROUP_JS_PATH = resolveOverridableFile('public/select-group.js', PACKAGE_DEFAULT_SELECT_GROUP_JS);
const BACK_TO_TOP_JS_PATH = resolveOverridableFile('public/back-to-top.js', PACKAGE_DEFAULT_BACK_TO_TOP_JS);
const SCROLLSPY_JS_PATH = resolveOverridableFile('public/scrollspy.js', PACKAGE_DEFAULT_SCROLLSPY_JS);
const MARQUEE_JS_PATH = resolveOverridableFile('public/marquee.js', PACKAGE_DEFAULT_MARQUEE_JS);
const IMAGE_COMPARE_JS_PATH = resolveOverridableFile('public/image-compare.js', PACKAGE_DEFAULT_IMAGE_COMPARE_JS);
const CONTACT_FORM_JS_PATH = resolveOverridableFile('public/contact-form.js', PACKAGE_DEFAULT_CONTACT_FORM_JS);
const FILTER_JS_PATH = resolveOverridableFile('public/filter.js', PACKAGE_DEFAULT_FILTER_JS);

const { renderHome } = await resolveOverridableModule<{ renderHome: typeof RenderHome }>(
  'site/templates/home.ts',
  () => import('./templates/home.default.ts'),
);
const { renderBlogIndex } = await resolveOverridableModule<{ renderBlogIndex: typeof RenderBlogIndex }>(
  'site/templates/blog-index.ts',
  () => import('./templates/blog-index.default.ts'),
);
const { renderCategoryPage } = await resolveOverridableModule<{ renderCategoryPage: typeof RenderCategoryPage }>(
  'site/templates/category.ts',
  () => import('./templates/category.default.ts'),
);
const { renderAbout } = await resolveOverridableModule<{ renderAbout: typeof RenderAbout }>(
  'site/templates/about.ts',
  () => import('./templates/about.default.ts'),
);
const { renderPost } = await resolveOverridableModule<{ renderPost: typeof RenderPost }>(
  'site/templates/post.ts',
  () => import('./templates/post.default.ts'),
);
const { renderNotFound } = await resolveOverridableModule<{ renderNotFound: typeof RenderNotFound }>(
  'site/templates/notfound.ts',
  () => import('./templates/notfound.default.ts'),
);
const { renderDocsPage, renderDocsIndex } = await resolveOverridableModule<{
  renderDocsPage: typeof RenderDocsPage;
  renderDocsIndex: typeof RenderDocsIndex;
}>('site/templates/docs.ts', () => import('./templates/docs.default.ts'));
const { renderDocsVersionPage } = await resolveOverridableModule<{
  renderDocsVersionPage: typeof RenderDocsVersionPage;
}>('site/templates/docs-version.ts', () => import('./templates/docs-version.default.ts'));

function copyDir(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function write(relPath: string, contents: string | Buffer): void {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

/**
 * htmlToMarkdown runs on pre-image-processing HTML (a plain <img>, not the
 * <picture> processPostImages() rewrites it into), so a local image src is
 * still the original filename. processPostImages() has already written the
 * real AVIF/WebP/fallback variant files to distDir by the time this runs —
 * find the largest same-format fallback variant on disk rather than
 * guessing a filename.
 */
function resolveLocalImageSrc(distDir: string, originalSrc: string): string {
  const dot = originalSrc.lastIndexOf('.');
  const stem = originalSrc.slice(0, dot);
  const ext = originalSrc.slice(dot + 1).toLowerCase();
  const fallbackExt = ext === 'png' ? 'png' : 'jpg';
  if (!fs.existsSync(distDir)) return originalSrc;

  const variants = fs
    .readdirSync(distDir)
    .map((f) => f.match(new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)w\\.${fallbackExt}$`)))
    .filter((m): m is RegExpMatchArray => m !== null)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

  return variants[0]?.[0] ?? originalSrc;
}

export async function build(): Promise<void> {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // Before any image processing — a cold CI checkout has no local
  // .image-cache/ at all; this is what makes "one post edited" mean "one
  // post's images re-encoded," not the whole site's, even from scratch.
  await pullImageCache();

  copyDir(STYLES_DIR, DIST);
  copyDir(PUBLIC_DIR, DIST);
  // search.js is real package logic (the Pagefind search UI), not adopter
  // content like the rest of public/ — copyDir above already copied the
  // adopter's own public/search.js if they have one; this fills in the
  // package default when they don't, same override precedence as
  // site/templates/site/styles.
  fs.copyFileSync(SEARCH_JS_PATH, path.join(DIST, 'search.js'));
  fs.copyFileSync(CODE_COPY_JS_PATH, path.join(DIST, 'code-copy.js'));
  fs.copyFileSync(IN_VIEW_JS_PATH, path.join(DIST, 'in-view.js'));
  fs.copyFileSync(REVEAL_JS_PATH, path.join(DIST, 'reveal.js'));
  fs.copyFileSync(COUNTER_JS_PATH, path.join(DIST, 'counter.js'));
  fs.copyFileSync(TOGGLE_JS_PATH, path.join(DIST, 'toggle.js'));
  fs.copyFileSync(SELECT_GROUP_JS_PATH, path.join(DIST, 'select-group.js'));
  fs.copyFileSync(BACK_TO_TOP_JS_PATH, path.join(DIST, 'back-to-top.js'));
  fs.copyFileSync(SCROLLSPY_JS_PATH, path.join(DIST, 'scrollspy.js'));
  fs.copyFileSync(MARQUEE_JS_PATH, path.join(DIST, 'marquee.js'));
  fs.copyFileSync(IMAGE_COMPARE_JS_PATH, path.join(DIST, 'image-compare.js'));
  fs.copyFileSync(CONTACT_FORM_JS_PATH, path.join(DIST, 'contact-form.js'));
  fs.copyFileSync(FILTER_JS_PATH, path.join(DIST, 'filter.js'));
  writeTokensCss(DIST);

  const pageHashes: PathScriptHashes[] = [];
  const usedCacheKeys = new Set<string>();
  // Keyed by each entry's own sitemap <loc> — built up as each entry's
  // images are actually resolved to real on-disk variant filenames below
  // (resolveLocalImageSrc), then handed to generateSitemap wholesale at
  // the end. Doing the resolution here (not inside seo.ts) is what keeps
  // seo.ts a pure, filesystem-free module — see its own module comment.
  //
  // Keyed against the *same* siteUrl generateSitemap itself resolves
  // (site.siteUrl ?? SITE_URL, exactly what `seoOverrides` below passes
  // it) — not plain SITE_URL the way every page's own canonicalUrl in
  // this file is built, so a key mismatch can't silently drop every
  // image tag when the site single overrides siteUrl.
  const imagesByPageUrl = new Map<string, string[]>();
  const sitemapSiteUrl = site.siteUrl ?? SITE_URL;
  // Every registered "post"-shaped collection (schema-registry.ts) — blog
  // and comparisons today, any future one automatically once registered
  // there, no changes needed here. getRelatedPosts/getPostsByCategory
  // still default to 'blog' internally, and most of the rest of this file
  // (og-image, markdown sibling, category pages) is post-shape-generic
  // already, so nothing here needs its own separate 'blog'-only binding.
  //
  // Merged with user-registered dynamic collections (lib/collections.ts,
  // 2026-07-27) — the answer to "can an adopter add a new page type at a
  // new path without a developer": a Writer/Designer calls update_single (name: "collections")
  // once, and it gets a real route here with zero code changes, same
  // generic create_entry/update_entry tools blog/comparisons already use.
  const dynamicCollections = readCollections().collections;
  const postGroups: PostGroup[] = [
    ...postShapedCollectionNames().map((name) => ({
      urlPrefix: name,
      displayName: COLLECTION_SCHEMAS[name].displayName,
      posts: getAllPosts(name),
    })),
    // "page"-shaped collections (ROADMAP.md Long-term item 3, 2026-07-29) —
    // flat marketing/about-style entries riding this exact same per-post
    // pipeline (images, markdown sibling, OG image, JSON-LD). `flat: true`
    // is what suppresses the group index page and category clustering
    // below, and excludes these from the RSS feed (seo.ts).
    ...collectionNamesOfShape('page').map((name) => ({
      urlPrefix: name,
      displayName: COLLECTION_SCHEMAS[name].displayName,
      posts: getAllPosts(name),
      flat: true,
    })),
    ...dynamicCollections.map((dc) => ({
      urlPrefix: dc.name,
      displayName: dc.displayName,
      posts: getAllPosts(dc.name),
      flat: dc.shape === 'page',
    })),
  ];
  const docs = getAllPosts('docs');

  const brokenLinks = checkInternalLinks([
    ...postGroups.map((group) => ({ prefix: group.urlPrefix, posts: group.posts })),
    { prefix: 'docs', posts: docs, extraPaths: REFERENCE_PAGES.map((page) => page.path) },
  ]);
  if (brokenLinks.length > 0) {
    throw new Error(`Broken internal link(s) found:\n${brokenLinks.map((l) => `  - ${l}`).join('\n')}`);
  }

  // Sidebar nav + next/previous (spec §10 item 11) — computed once from
  // the full docs set, reused across every docs-area page below rather
  // than each page recomputing its own view of the same structure.
  // Computed before any layout() call (home/blog included, right below)
  // so the nav's "Docs" link can point at the first real docs page —
  // reconfiguring site-info.ts's docsLandingPath needs to happen before
  // anything reads it, not just before docs pages themselves render.
  const docsNav = buildDocsNav(docs);
  const docsFlat = flattenDocsNav(docsNav);
  const docsVersions = getAllDocsVersions(docs);
  configureSiteInfo({
    name: site.siteName ?? SITE_NAME,
    description: site.description ?? SITE_DESCRIPTION,
    url: site.siteUrl ?? SITE_URL,
    sameAs: site.sameAs,
    ogImage: site.ogImage,
    docsLandingPath: docsFlat[0] ? `/docs/${docsFlat[0].path}/` : undefined,
  });
  configureNav(readNav());

  const home = renderHome(`${SITE_URL}/`);
  write('index.html', home.html);
  if (home.jsonLdContents.length > 0) {
    pageHashes.push({ path: '/', hashes: home.jsonLdContents.map(scriptHash) });
  }

  for (const group of postGroups) {
    const { urlPrefix, displayName, posts: groupPosts, flat } = group;

    if (!flat) {
      const index = renderBlogIndex(groupPosts, `${SITE_URL}/${urlPrefix}/`, urlPrefix, displayName);
      write(`${urlPrefix}/index.html`, index.html);
      if (index.jsonLdContents.length > 0) {
        pageHashes.push({ path: `/${urlPrefix}/`, hashes: index.jsonLdContents.map(scriptHash) });
      }
    }

    for (const post of groupPosts) {
      const postPath = outputPath(post);
      const distDir = path.join(DIST, urlPrefix, postPath);
      const distUrlPrefix = `/${urlPrefix}/${postPath}`;
      const canonicalUrl = `${SITE_URL}${distUrlPrefix}/`;

      const processed = await processPostImages(processSectionBackground(processAvatar(processImageCompare(post.html))), {
        collection: urlPrefix,
        slug: post.slug,
        distDir,
        distUrlPrefix,
      });
      processed.html = processIcons(processContactForm(processVideoEmbeds(processed.html), site.web3formsAccessKey, site.turnstileSiteKey));
      for (const key of processed.usedCacheKeys) usedCacheKeys.add(key);

      const imageFilenames = Object.keys(post.images ?? {});
      if (imageFilenames.length > 0) {
        const sitemapUrl = `${sitemapSiteUrl}/${urlPrefix}/${postPath}/`;
        imagesByPageUrl.set(
          sitemapUrl,
          imageFilenames.map((filename) => `${sitemapUrl}${resolveLocalImageSrc(distDir, filename)}`),
        );
      }

      // seoMetadata.ogImage (a real uploaded image) beats the generated
      // title card when set — but the card is still generated either way
      // as og.png, since nothing else uses that path and generating it
      // unconditionally is simpler than threading a skip flag through.
      const ogImage = await generateOgImage(post.title);
      write(`${urlPrefix}/${postPath}/og.png`, ogImage);
      const ogImageUrl = post.seoMetadata?.ogImage ? `${canonicalUrl}${post.seoMetadata.ogImage}` : `${canonicalUrl}og.png`;

      const markdown = htmlToMarkdown(post.html, (src) => resolveLocalImageSrc(distDir, src));
      write(`${urlPrefix}/${postPath}/index.md`, markdown);

      // Read from post.html (the original authored markup), not
      // processed.html — by this point processVideoEmbeds has already
      // replaced <video-embed> with a real <iframe>, losing the
      // provider/id semantics VideoObject needs.
      const videoJsonLd = extractVideoEmbeds(post.html).map((embed) => videoObjectJsonLd(embed, post.date));

      const rendered = renderPost(
        { ...post, html: processed.html },
        {
          canonicalUrl: post.seoMetadata?.canonical ?? canonicalUrl,
          ogImageUrl,
          markdownUrl: `${canonicalUrl}index.md`,
          related: getRelatedPosts(post.slug, 3, urlPrefix),
          urlPrefix,
          extraJsonLd: videoJsonLd,
        },
      );
      write(`${urlPrefix}/${postPath}/index.html`, rendered.html);

      if (rendered.jsonLdContents.length > 0) {
        pageHashes.push({ path: `${distUrlPrefix}/`, hashes: rendered.jsonLdContents.map(scriptHash) });
      }
    }

    // Category cluster pages (spec §10 item 11, renamed from "pillar"
    // 2026-07-26/27, done-criterion: "a category page lists its cluster
    // via query"). Filters the already-loaded posts array directly rather
    // than calling getPostsByCategory/getAllCategories (both correct, but
    // each re-reads and re-sanitizes the whole collection from disk —
    // real cost this build already paid once above). Skipped for flat
    // (page-shaped) groups — no category field, nothing to cluster.
    if (!flat) {
      const categories = [...new Set(groupPosts.map((p) => p.category).filter((c): c is string => !!c))].sort();
      for (const category of categories) {
        const categoryPosts = groupPosts.filter((p) => p.category === category);
        const distUrlPrefix = `/${urlPrefix}/category/${category}`;
        const canonicalUrl = `${SITE_URL}${distUrlPrefix}/`;
        write(
          `${urlPrefix}/category/${category}/index.html`,
          renderCategoryPage(category, categoryPosts, canonicalUrl, urlPrefix, displayName).html,
        );
      }
    }
  }

  // Human-authored docs entries — same collection-generic content-ops
  // pipeline as blog posts, a simpler template (no related-posts/tags, no
  // OG image or markdown sibling — reference-style content isn't
  // chronological, so those don't earn their cost here).
  for (const doc of docs) {
    const docPath = outputPath(doc);
    const distDir = path.join(DIST, 'docs', docPath);
    const distUrlPrefix = `/docs/${docPath}`;
    const canonicalUrl = `${SITE_URL}${distUrlPrefix}/`;

    const processed = await processPostImages(processSectionBackground(processAvatar(processImageCompare(doc.html))), {
      collection: 'docs',
      slug: doc.slug,
      distDir,
      distUrlPrefix,
    });
    processed.html = processIcons(processContactForm(processVideoEmbeds(processed.html), site.web3formsAccessKey, site.turnstileSiteKey));
    for (const key of processed.usedCacheKeys) usedCacheKeys.add(key);

    const docImageFilenames = Object.keys(doc.images ?? {});
    if (docImageFilenames.length > 0) {
      const sitemapUrl = `${sitemapSiteUrl}/docs/${docPath}/`;
      imagesByPageUrl.set(
        sitemapUrl,
        docImageFilenames.map((filename) => `${sitemapUrl}${resolveLocalImageSrc(distDir, filename)}`),
      );
    }

    const { html: htmlWithHeadingIds, toc } = addHeadingIdsAndBuildToc(processed.html);

    // Read from doc.html (original authored markup) — see the matching
    // comment in the post-shaped loop above for why, same reasoning.
    const videoJsonLd = extractVideoEmbeds(doc.html).map((embed) => videoObjectJsonLd(embed, doc.date));

    const { prev, next } = getPrevNext(docsFlat, doc.slug);
    const rendered = renderDocsPage(
      { ...doc, html: htmlWithHeadingIds },
      {
        canonicalUrl: doc.seoMetadata?.canonical ?? canonicalUrl,
        ogImageUrl: doc.seoMetadata?.ogImage ? `${canonicalUrl}${doc.seoMetadata.ogImage}` : undefined,
        nav: docsNav,
        prev,
        next,
        toc,
        allVersions: docsVersions,
        extraJsonLd: videoJsonLd,
      },
    );
    write(`docs/${docPath}/index.html`, rendered.html);

    if (rendered.jsonLdContents.length > 0) {
      pageHashes.push({ path: `${distUrlPrefix}/`, hashes: rendered.jsonLdContents.map(scriptHash) });
    }
  }

  write('docs/index.html', renderDocsIndex(docs, `${SITE_URL}/docs/`).html);

  // Per-version listing pages (spec §10 item 11's version switcher) — the
  // link target every "other versions: ..." link in renderVersionSwitcher
  // points to. Only worth generating when more than one version is
  // actually in use; a single-version site never links to these, so
  // skipping them isn't a broken link, just nothing pointing at them yet.
  if (docsVersions.length > 1) {
    for (const version of docsVersions) {
      const versionDocs = docs.filter((d) => d.docs_version === version);
      const canonicalUrl = `${SITE_URL}/docs/version/${version}/`;
      write(`docs/version/${version}/index.html`, renderDocsVersionPage(version, versionDocs, canonicalUrl).html);
    }
  }

  // Auto-generated reference pages — regenerate from code every build, so
  // they structurally cannot drift from what's actually shipped (no
  // hand-editable source exists for any of these).
  const referencePages: [string, (canonicalUrl: string, nav: typeof docsNav) => { html: string }][] = [
    ['tools', renderToolReferencePage],
    ['style-guide', renderStyleGuideReferencePage],
    ['config', renderConfigReferencePage],
    ['changelog', renderChangelogPage],
  ];
  for (const [slug, render] of referencePages) {
    const canonicalUrl = `${SITE_URL}/docs/reference/${slug}/`;
    write(`docs/reference/${slug}/index.html`, render(canonicalUrl, docsNav).html);
  }

  const about = renderAbout(`${SITE_URL}/about/`);
  write('about/index.html', about.html);
  if (about.jsonLdContents.length > 0) {
    pageHashes.push({ path: '/about/', hashes: about.jsonLdContents.map(scriptHash) });
  }

  write('404.html', renderNotFound());

  const seoOverrides = {
    siteUrl: site.siteUrl,
    siteName: site.siteName,
    siteDescription: site.description,
    aiCrawlerAllowlist: site.aiCrawlerAllowlist,
  };
  write('sitemap.xml', generateSitemap(postGroups, docs, seoOverrides, imagesByPageUrl));
  write('robots.txt', generateRobotsTxt(seoOverrides));
  write('llms.txt', generateLlmsTxt(postGroups, docs, seoOverrides));
  write('rss.xml', generateRssFeed(postGroups, seoOverrides));
  const cssFiles = fs.readdirSync(STYLES_DIR).filter((f) => f.endsWith('.css'));
  write('_headers', buildHeadersFile([scriptHash(SPECULATION_RULES_CONTENT)], pageHashes, cssFiles));

  // Runs last among page-generation steps — Pagefind crawls whatever HTML
  // already exists in dist/, so every page above must be written first.
  // Only elements carrying data-pagefind-body get indexed (spec §10 Phase 2
  // item 8): post/docs/reference pages have it, the home page, docs index,
  // and 404 don't (pure link listings and non-content, respectively) — so
  // those are excluded automatically rather than indexed and filtered
  // after the fact.
  const { index: pagefindIndex, errors: createErrors } = await pagefind.createIndex();
  if (!pagefindIndex) throw new Error(`Pagefind failed to start: ${createErrors.join(', ')}`);
  const { errors: addErrors } = await pagefindIndex.addDirectory({ path: DIST });
  if (addErrors.length > 0) throw new Error(`Pagefind failed to index dist/: ${addErrors.join(', ')}`);
  const { errors: writeErrors } = await pagefindIndex.writeFiles({ outputPath: path.join(DIST, 'pagefind') });
  if (writeErrors.length > 0) throw new Error(`Pagefind failed to write its index: ${writeErrors.join(', ')}`);
  await pagefind.close();

  // After everything else — anything encoded fresh this run becomes
  // available to every future build, local or CI, without re-encoding.
  await pushImageCache();

  // Opt-in (IMAGE_CACHE_PRUNE_AFTER_DAYS unset = no-op) — deletes R2 cache
  // entries no longer referenced by any current post, once they've gone
  // genuinely unused for the configured window, not just unwritten-to.
  await pruneImageCache(usedCacheKeys);

  const postGroupSummary = postGroups.map((g) => `${g.posts.length} ${g.urlPrefix}`).join(', ');
  console.log(`Built ${postGroupSummary} and ${docs.length} docs page(s) to dist/`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await build();
}
