# Blocks

Pages are Markdown plus these 30 blocks, and blocks of the site's own (`own-blocks.md`).

**Start here.** Most pages are plain Markdown inside `hero`, `section`, `grid`, `card` and `button`. Reach for another block when the page has what that block is for.

Find what the page wants to show in the lists, then read only the file of each block it uses: `blocks/card.md`, beside this file, holds card's attributes and an example.

## Layout

- `hero`: A page, most often the home page, opens with what the site is for and the one thing to do next. Once a page, at its top, holding the page’s `# Heading`.
- `section`: A page has distinct parts and one needs its own background or breathing room.
- `grid`: Several items of the same kind sit side by side, such as cards, plans, people or stats. For a picture beside words, two columns with `align="center"`: the picture, then a stack of the words.
- `stack`: A few unlike items belong together in a line. For matching items in columns, use grid.
- `aside`: A quiet side remark the page still makes sense without. For a point the reader must not miss, use callout.

## Input

- `button`: The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.
- `form`: Visitors should send a message or join a list from the page itself.
- `input`: A visitor sets a value and the page works something out, such as a quote. Nothing is sent.
- `calc`: A number worked out from others, or written once and used twice. See input.
- `output`: A sentence shows that number. See input.

## Text

- `card`: One idea should stand apart from the text around it. Put several in a grid.
- `callout`: The reader must not miss one short point, so it gets a coloured box. Use sparingly, or none of them stand out. For a quiet side remark, use aside.
- `details`: Only some readers need the detail, such as an answer in a list of questions.
- `tab`: A visitor wants one of a few ways to do a thing, such as by phone or online. Write two or more, one after another: together they are one set of tabs.
- `steps`: A visitor does things in order: how to book, how an order works, what happens next. Holds one numbered list. `carapace format` writes each number as `1.`, and the page counts them.
- `badge`: One item needs a short label, such as New, Popular or Sold out. Goes inside a line, like icon.
- `icon`: A small symbol helps people scan, such as next to a feature. Never as the only label.

## Media

- `figure`: Something needs a caption or credit that stays attached to it. A picture with none is plain Markdown.
- `gallery`: Several pictures of the same kind are shown together, such as finished work or the premises. Holds Markdown images and nothing else.
- `carousel`: More items of one kind than fit in a row, where the first few matter most: pictures, cards or quotes. Each picture, block or paragraph between the tags is one item. For a few items, use grid.
- `embed`: The page plays something, or shows a map or a video from its host. A picture is plain Markdown, `![alt](./file.jpg)`.
- `logos`: A page names the brands a business stocks, its clients or where it has been written about. Holds Markdown images and nothing else, each with the name as its alt text. Use only logos the person has the right to show.

## Data

- `table`: Every item has the same fields, such as prices or opening hours. Not for layout: use grid for that.
- `stat`: A number makes the case: years open, jobs done, a rating. Put two to four in a grid. Never invent one.
- `plan`: A page shows a price, or compares two to four in a grid. What it includes goes between the tags, as a list. Never invent a price.
- `timeline`: A story has dates: the history of the business, or what happens when. Holds one list, each item a date or a label in bold and then what happened.
- `collection`: A page shows every entry of a collection, or the newest few. Read the `collections.md` guide first.
- `business`: A contact or visit page says where the business is and when it is open. The details are typed once, in `content/site.json`, so they can’t differ from the footer.

## Social

- `person`: A page introduces a team or a few people. One for each, in a grid. Never invent someone.
- `quote`: A customer’s own words make the case. The words go between the tags. Never invent one: use only what the person gave you.

Put a block tag on its own line, with a blank line before and after its content. `icon`, `badge` and `output` go inside a line of text.

These files are written from Carapace's block registry, for the version of the package that is installed. Don't edit them.
