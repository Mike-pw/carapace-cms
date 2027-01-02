# Blocks of the site's own

Carapace's blocks are fixed: a site can't change one or take its name. A site can add to them, in three ways, and all three are switched on in one file, `src/blocks.mjs`. Don't change `astro.config.mjs` for this.

Use this when the blocks in `blocks.md`, beside this file, can't draw what the page needs as it is. A grid of cards covers most things. When it doesn't, a block of the site's own is better than a built-in one bent with CSS: it says what it is, the check knows its attributes, and the next agent can use it from content.

It adds code to the site, so the change needs the owner's OK, and they should look at every page that uses the new block. In the site's first build that is the pull request they approve anyway, so build it and say so in your summary. On a built site, tell the person before you start, unless they asked for it themselves.

## A new block

Two things: a component, and its entry in `src/blocks.mjs`. A new site has no `src/blocks.mjs`. Make it, and Carapace reads it with nothing else to change.

```astro
---
// src/blocks/Pullquote.astro. The attributes arrive as props, and the content as the slot.
const { by } = Astro.props;
---
<blockquote class="pullquote"><slot /><footer>{by}</footer></blockquote>
```

```js
// src/blocks.mjs
export const blocks = {
  pullquote: {
    description: 'A line someone said.',
    useWhen: 'A page quotes a customer.',
    attributes: {
      by: { type: 'string', description: 'Who said it.', required: true },
    },
    children: 'flow',
    example: '{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}',
    markdown: ({ by }, children) => `${children.join('\n\n')}\n\n${by}`,
    behaviour: null,
    component: './src/blocks/Pullquote.astro',
  },
};
```

- **The tag's name** is lower case letters, digits and hyphens. It can't be one Carapace has.
- **`group`** is optional: `layout`, `input`, `text`, `media`, `data` or `social` lists the block with Carapace's of that kind. Left out, it is listed under the site's own.
- **`children`** is `'flow'` for a block that holds Markdown, or `'none'` for one that closes itself.
- **An attribute's `type`** is `string`, `number`, `boolean`, `url`, or `link` for an address a visitor follows (it takes `tel:` and `mailto:` too). Add `values: [...]` for a fixed set, and `default` for the one used when it is left out.
- **`example`** has to pass the check as a page of its own, so make it real.
- **`markdown`** writes the block as plain Markdown, for the copy of each page that AI tools read. It gets the attributes and the content.
- **Styles** go in `src/styles/custom.css`, with class names that start with the block's name. No `<style>` and no `style=` in the component: both fail the build.

## One of Carapace's, built on

To change how a Carapace block looks or what it holds, make a new block that wraps it. The original stays as it is, and both can be used.

```astro
---
// src/blocks/PriceCard.astro
import Card from '@carapace-cms/astro/components/Card.astro';
---
<div class="price-card"><Card {...Astro.props}><slot /></Card></div>
```

```js
// src/blocks.mjs
import { registry } from '@carapace-cms/astro';

export const blocks = {
  'price-card': {
    ...registry.card,
    description: 'A card for one price.',
    example: '{% price-card %}\nTune-up, 40 dollars.\n{% /price-card %}',
    component: './src/blocks/PriceCard.astro',
  },
};
```

`...registry.card` copies the card's attributes, so `price-card` takes the same ones. Add or replace any of them after it. The components are named after their blocks: `Card.astro`, `Callout.astro`, `Grid.astro` and so on.

## One from a package

Install it, then list it:

```js
// src/blocks.mjs
import shop from 'some-shop-package';

export const plugins = [shop()];
```

A package is someone else's code, and it runs when the site is built. Say its name to the person and why you chose it, and prefer one that many sites already use. A change to `package.json` needs the owner's OK too.

## Then

1. Run `npm run check`. It checks the new tag like any other: a wrong attribute in a page is an error with its line and a fix.
2. Use the block on a page, build, and look at that page at a phone's width and a computer's, in light and dark.
3. List the block in `SITE.md`, with its tag and what it is for, so the next agent finds it.
4. In the pull request, say which block was added and name every page that uses it.

A block that needs a script follows `interactive.md`, beside this file, as well.
