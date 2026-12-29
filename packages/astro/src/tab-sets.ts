import Markdoc, { type Node } from '@markdoc/markdoc';

/**
 * Tabs written one after another are one set. A page holds only `tab` blocks, and the build puts each
 * run of them inside the holder the stylesheet and the script know, so nobody writes the holder.
 */

/**
 * The holder is a `tab` tag with this mark, and not a `tabs` tag: Astro loads a block's component only when
 * its tag is written in the page, so a tag the build made up would have nothing to draw it.
 */
export const tabSet = 'tabSet';

const isHolder = (node: Node | undefined): boolean => node?.type === 'tag' && node.tag === 'tab' && node.attributes[tabSet] === true;
const isTab = (node: Node | undefined): boolean => node?.type === 'tag' && node.tag === 'tab' && !isHolder(node);

/** True for a tab with no tab beside it, which is a section under a label and no choice at all. */
export function tabAlone(node: Node, parent: Node | undefined): boolean {
  if (!isTab(node) || !parent || (parent.type === 'tag' && parent.tag === 'tabs')) return false;
  const at = parent.children.indexOf(node);
  return !isTab(parent.children[at - 1]) && !isTab(parent.children[at + 1]);
}

/** Puts every run of tabs in the page inside one holder. It changes the page it is given, and a second call changes nothing. */
export function holdTabs(node: Node): void {
  const held = (node.type === 'tag' && node.tag === 'tabs') || isHolder(node);
  if (!held && node.children.some(isTab)) {
    const children: Node[] = [];
    let run: Node[] | undefined;
    for (const child of node.children) {
      if (!isTab(child)) {
        run = undefined;
        children.push(child);
      } else if (run) {
        run.push(child);
      } else {
        run = [child];
        const holder = new Markdoc.Ast.Node('tag', { [tabSet]: true }, run, 'tab');
        holder.location = child.location;
        holder.lines = child.lines;
        children.push(holder);
      }
    }
    node.children = children;
  }
  for (const child of node.children) holdTabs(child);
}
