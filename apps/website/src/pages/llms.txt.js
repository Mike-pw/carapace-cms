// /llms.txt: the site's pages as a Markdown list, for agents that read the site.
// The website's own endpoint for now. The aeo plugin (v0.2) takes this over.
import nav from '../data/nav.json';
import { address, listedPages, within } from '../lib/pages.js';

// A page goes in the first section that holds its address.
const sections = [
  { title: 'Docs', folder: '/docs/' },
  { title: 'Compare', folder: '/compare/' },
  { title: 'Blog', folder: '/blog/' },
  { title: 'Start here', folder: '/' },
];
const sectionOf = (page) => sections.find(({ folder }) => within(page, folder));

// A folder's own page first, then docs in the order of the site's menu, posts newest first, the rest by address.
const docsOrder = nav.docs.map((item) => item.href);
const place = (page) => {
  const at = docsOrder.indexOf(address(page));
  return at === -1 ? docsOrder.length : at;
};
const isIndex = (page) => address(page) === sectionOf(page).folder;
const order = (a, b) =>
  isIndex(b) - isIndex(a) ||
  place(a) - place(b) ||
  (b.data.date ?? 0) - (a.data.date ?? 0) ||
  address(a).localeCompare(address(b));

export async function GET(context) {
  const pages = await listedPages();
  const home = pages.find((page) => page.id === 'index');
  const line = (page) =>
    `- [${page.data.title}](${new URL(address(page), context.site)}): ${page.data.description}`;

  const text = [
    '# Carapace',
    `> ${home.data.description}`,
    ...['Start here', 'Docs', 'Compare', 'Blog'].map((title) =>
      [`## ${title}`, '', ...pages.filter((page) => sectionOf(page).title === title).sort(order).map(line)].join('\n'),
    ),
  ].join('\n\n');

  return new Response(`${text}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
