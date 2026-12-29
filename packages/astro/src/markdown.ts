import Markdoc, { type Node } from '@markdoc/markdoc';
import type { RegistryEntry } from './registry/index.js';
import type { MarkdownSite } from './registry/types.js';
import { say } from './sums-run.js';
import { pageSums, visibleAt, visibleBlocks } from './sums.js';

/**
 * A page as plain Markdown, for the `.md` copy an AI tool reads. Markdoc's
 * tags aren't Markdown, so each block's registry entry says how it reads
 * (`markdown`), and this walks the page with those rules. Everything that is
 * already Markdown is written back as it is.
 */

type Entries = Readonly<Record<string, Pick<RegistryEntry, 'markdown'>>>;

/** A copy of a node with other children, so the page's own tree is never changed. */
function withChildren(node: Node, children: Node[]): Node {
  const copy = new Markdoc.Ast.Node(node.type, { ...node.attributes }, children, node.tag);
  copy.inline = node.inline;
  copy.annotations = [];
  return copy;
}

/** The text of a cell or a tag's line: what is inside, on one line. */
const oneLine = (markdown: string): string => markdown.replace(/\s*\n\s*/g, ' ').trim();

/** Every row of a table, top to bottom, wherever Markdoc keeps it (`thead` and `tbody` hold `tr`). */
function rows(node: Node): Node[] {
  return node.children.flatMap((child) => (child.type === 'tr' ? [child] : rows(child)));
}

export function toMarkdown(source: string, entries: Entries, site: MarkdownSite = { forms: {} }): string {
  /** The title of a code block that sits inside a list or a quote, as a line of its own above the code. */
  const titleOf = (node: Node): Node[] => {
    const { title } = node.attributes as { title?: unknown };
    if (node.type !== 'fence' || typeof title !== 'string' || title.trim() === '') return [];
    return [new Markdoc.Ast.Node('paragraph', {}, [new Markdoc.Ast.Node('inline', {}, [new Markdoc.Ast.Node('text', { content: `${title.trim()}:` })])])];
  };

  /** A node that is already Markdown, with each tag inside it replaced by what the tag reads as. */
  const plain = (node: Node): Node =>
    withChildren(
      node,
      node.children.flatMap((child) =>
        child.type === 'tag' ? [new Markdoc.Ast.Node('text', { content: oneLine(block(child)) })] : [...titleOf(child), plain(picture(child))],
      ),
    );

  /**
   * A picture the source names by a file beside the page, such as `./workshop.jpg`. No such address exists on the
   * built site, so the copy gives the address of the picture the page shows, or the picture's words when it shows none.
   */
  function picture(node: Node): Node {
    const { src, alt } = node.attributes as { src?: unknown; alt?: unknown };
    if (node.type !== 'image' || !site.picture || typeof src !== 'string' || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(src)) return node;
    const shown = site.picture(src);
    if (shown) return new Markdoc.Ast.Node('image', { ...node.attributes, src: shown });
    return new Markdoc.Ast.Node('text', { content: typeof alt === 'string' ? alt : '' });
  }

  const table = (node: Node): string => {
    const lines = rows(node).map((row) =>
      row.children.map((cell) => oneLine(cell.children.map(block).filter(Boolean).join(' '))).join('\n'),
    );
    return entries.table ? entries.table.markdown({}, lines, site) : lines.join('\n');
  };

  let sums = pageSums(new Markdoc.Ast.Node('document'));

  function block(node: Node): string {
    if (node.type === 'table') return table(node);
    if (node.type === 'tag') {
      const entry = node.tag === undefined ? undefined : entries[node.tag];
      // A tag the site doesn't know has failed the check already, so there is nothing to write.
      if (!entry) return '';
      // Markdoc's own table tag holds one table. Its rule gets the rows.
      const inner = node.children.find((child) => child.type === 'table');
      if (inner) return table(inner);
      // The copy reads as the page does with no script: a block whose `visible` is false at the start is left out,
      // and an output holds the answer for the starting values.
      if (visibleBlocks.includes(node.tag ?? '') && visibleAt(node.attributes.visible, sums)?.shown === false) return '';
      const { value, format } = node.attributes as { value?: unknown; format?: unknown };
      const attributes = node.tag === 'output' ? { ...node.attributes, answer: say(typeof value === 'string' ? (sums.answers[value] ?? Number.NaN) : Number.NaN, String(format ?? 'number'), site.lang ?? 'en') } : node.attributes;
      return entry.markdown(attributes, node.children.map(block).filter(Boolean), site);
    }
    // A line of decorative pictures says nothing, so the copy leaves it out.
    if (node.type === 'paragraph' && node.attributes.decorative === true) return '';
    const written = Markdoc.format(plain(node)).trim();
    // A code block's title is the line above it, since it is not part of the code.
    const { title } = node.attributes as { title?: unknown };
    return node.type === 'fence' && typeof title === 'string' && title.trim() !== '' ? `${title.trim()}:\n\n${written}` : written;
  }

  const page = Markdoc.parse(source);
  sums = pageSums(page);
  const body = page.children.map(block).filter(Boolean).join('\n\n');
  return `${body}\n`;
}
