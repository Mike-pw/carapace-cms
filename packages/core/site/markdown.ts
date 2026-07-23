import { JSDOM } from 'jsdom';

/**
 * A small hand-written HTML->Markdown serializer, not a dependency — the
 * allowlist (lib/sanitize.ts::ALLOWED_TAGS) is only 12 tags, so this is a
 * direct tag-to-markdown mapping, not a general HTML->MD problem. Input is
 * always already-sanitized content, so no defensive handling of tags
 * outside the allowlist is needed here.
 */

/**
 * Local (non-external) image srcs need rewriting: this runs on the
 * pre-image-processing HTML (see site/build.ts), so a local `src` here is
 * still the original filename, not one of the actual AVIF/WebP/fallback
 * variant files processPostImages() writes to dist. resolveImageSrc maps
 * the original filename to whichever real file ended up on disk.
 * External (http/https) srcs pass through untouched.
 */
export function htmlToMarkdown(html: string, resolveImageSrc?: (originalSrc: string) => string): string {
  function renderInline(node: ChildNode): string {
    if (node.nodeType === node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== node.ELEMENT_NODE) return '';
    const el = node as Element;
    const inner = Array.from(el.childNodes).map(renderInline).join('');
    switch (el.tagName.toLowerCase()) {
      case 'strong':
        return `**${inner}**`;
      case 'em':
        return `*${inner}*`;
      case 'a':
        return `[${inner}](${el.getAttribute('href') ?? ''})`;
      case 'code':
        return `\`${inner}\``;
      case 'img': {
        const src = el.getAttribute('src') ?? '';
        const resolved = /^https?:\/\//.test(src) ? src : (resolveImageSrc?.(src) ?? src);
        return `![${el.getAttribute('alt') ?? ''}](${resolved})`;
      }
      default:
        return inner;
    }
  }

  function renderBlock(el: Element): string {
    const inline = () => Array.from(el.childNodes).map(renderInline).join('');
    switch (el.tagName.toLowerCase()) {
      case 'p':
        return `${inline()}\n\n`;
      case 'h1':
        return `# ${inline()}\n\n`;
      case 'h2':
        return `## ${inline()}\n\n`;
      case 'h3':
        return `### ${inline()}\n\n`;
      case 'h4':
        return `#### ${inline()}\n\n`;
      case 'ul':
        return (
          Array.from(el.children)
            .map((li) => `- ${Array.from(li.childNodes).map(renderInline).join('')}`)
            .join('\n') + '\n\n'
        );
      case 'ol':
        return (
          Array.from(el.children)
            .map((li, i) => `${i + 1}. ${Array.from(li.childNodes).map(renderInline).join('')}`)
            .join('\n') + '\n\n'
        );
      case 'blockquote':
        return (
          inline()
            .trim()
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n') + '\n\n'
        );
      case 'pre': {
        const codeEl = el.querySelector('code');
        const lang = codeEl?.className.replace('language-', '') ?? '';
        const text = (codeEl ?? el).textContent ?? '';
        return `\`\`\`${lang}\n${text}\n\`\`\`\n\n`;
      }
      // Runs on the pre-video-embeds.ts HTML (see site/build.ts, same
      // "pre-image-processing" ordering already established for <img>)
      // — still the raw <video-embed>, not yet the generated <iframe>.
      // Without this case it would hit the default below and silently
      // produce a blank line (no text content to render inline) — a real
      // watch-page link is a genuinely useful markdown representation,
      // not just "don't render nothing."
      case 'video-embed': {
        const id = el.getAttribute('id') ?? '';
        const title = el.getAttribute('title') ?? 'Video';
        return `[${title}](https://www.youtube.com/watch?v=${id})\n\n`;
      }
      default:
        return `${inline()}\n\n`;
    }
  }

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const markdown = Array.from(dom.window.document.body.children)
    .map((el) => renderBlock(el))
    .join('');
  return `${markdown.trim()}\n`;
}
