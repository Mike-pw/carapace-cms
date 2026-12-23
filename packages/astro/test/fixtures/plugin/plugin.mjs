// A plugin with one of each: a front matter field, a block and a check.
export default function reviews() {
  return {
    name: 'reviews',

    schema: {
      owner: { type: 'string', description: 'Who keeps the page up to date.', example: 'owner: Dana' },
    },

    components: {
      pullquote: {
        description: 'A line someone said, set apart from the text.',
        useWhen: 'One sentence from a named person should stand out. For a longer passage, use a Markdown quote.',
        attributes: { by: { type: 'string', description: 'Who said it.', required: true } },
        children: 'flow',
        example: '{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}',
        markdown: ({ by }, children) => `${children.join('\n\n').replace(/^/gm, '> ')}\n>\n> ${by}`,
        behaviour: null,
        component: './src/blocks/Pullquote.astro',
      },
    },

    check(site) {
      // After the build: what a browser gets. The layout names the owner in a meta tag.
      if (site.built) {
        return site.built.pages
          .filter(({ html }) => !html.includes('<meta name="author"'))
          .map(({ file }) => ({
            level: 'warn',
            file,
            line: 1,
            message: 'The built page names no author.',
            fix: `Set owner in the page's front matter.`,
          }));
      }
      // Before the build: the content.
      return site.pages
        .filter(({ data }) => data.owner === undefined)
        .map(({ file }) => ({
          level: 'warn',
          file,
          line: 1,
          message: 'The page has no owner.',
          fix: 'Add a line between the --- lines, like this: owner: Dana',
        }));
    },
  };
}
