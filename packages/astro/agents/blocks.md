# Blocks

Pages are Markdown plus these 13 blocks. Nothing else is accepted. An unknown tag, attribute or value fails `npm run check` with the file, the line and what to change.

Find what the page wants to show in the table. Then read the file of each block it uses, in `blocks/` beside this file: `blocks/card.md` holds card's attributes and an example. Read only those.

| When | Block |
| --- | --- |
| A page has distinct parts and one needs its own background or breathing room. | `section` |
| Several items of the same kind sit side by side, such as plans, features or people. | `grid` |
| A few unlike items belong together in a line. For matching items in columns, use grid. | `stack` |
| One idea should stand apart from the text around it. Put several in a grid. | `card` |
| The page shows a picture, plays something or embeds a page. Wrap it in figure for a caption. | `media` |
| The reader must not miss one short point. Use sparingly, or none of them stand out. | `callout` |
| The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link. | `button` |
| A small symbol helps people scan, such as next to a feature. Never as the only label. | `icon` |
| Visitors should send a message or join a list from the page itself. | `form` |
| Something needs a caption or credit that stays attached to it. | `figure` |
| Only some readers need the detail, such as an answer in a list of questions. | `details` |
| Background or a side story the page still makes sense without. For a warning or tip, use callout. | `aside` |
| Every item has the same fields, such as prices or opening hours. Not for layout: use grid for that. | `table` |

Put a block tag on its own line, with a blank line before and after its content. `icon` is the one exception, because it sits inside a line of text.

These files are written from Carapace's block registry by `scripts/starter-blocks.mjs` in the Carapace repo. Don't edit them. They hold the blocks of the version in `.carapace-version`.
