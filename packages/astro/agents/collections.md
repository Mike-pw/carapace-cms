# A collection

Recipes, events, products, people, posts: when a site has many of one kind of thing, make it a collection. Each entry is one file, every entry has the same fields, and `carapace check` holds each one to them. A page shows the collection with the `collection` block, as real HTML with no script.

Use a collection when there are several of a thing and they share fields. For three cards that won't grow, write a `grid` of `card` blocks in the page.

## Steps

1. **Name the collection and its fields** in `carapace.settings.json`, beside what is there. The name is its folder in `content/`.

   ```json
   {
     "collections": {
       "recipes": {
         "pages": true,
         "fields": {
           "serves": { "type": "number", "required": true },
           "minutes": { "type": "number", "label": "Takes (minutes)" },
           "kind": { "type": "string", "values": ["hot", "cold"] },
           "tags": { "type": "string", "many": true },
           "ingredients": {
             "many": true,
             "required": true,
             "fields": {
               "amount": { "type": "number" },
               "unit": { "type": "string", "values": ["ml", "g", "tsp"] },
               "name": { "type": "string", "required": true }
             }
           }
         }
       }
     }
   }
   ```

2. **Write one file for each entry**, `content/recipes/<address>.mdoc`. It is a page's file with the collection's fields in its metadata.

   ```markdoc
   ---
   title: Hot toddy
   description: Whisky, honey and lemon in hot water, for a cold night or a sore throat.
   serves: 1
   minutes: 5
   kind: hot
   tags:
     - quick
   ingredients:
     - amount: 50
       unit: ml
       name: whisky
     - name: a slice of lemon
   ---

   # Hot toddy

   Warm the glass first.
   ```

3. **Show the collection on a page.** `content/recipes/index.mdoc` is the natural one, at `/recipes/`, and any page can show any collection. The file `blocks/collection.md`, beside this file, has every attribute.

   ```markdoc
   {% collection from="recipes" show="serves, minutes" /%}
   ```

4. Run `npm run check`. A missing field, a wrong type or a field the collection lacks is an error with the file, the line and the fix.

## A blog

A blog is a collection whose entries are posts. Every page already has `title`, `description`, `date` and `image`, so it needs no fields of its own:

```json
{ "collections": { "posts": { "pages": true } } }
```

Each post is `content/posts/<address>.mdoc` with a `date` in its metadata, such as `date: 2026-03-14`. `content/posts/index.mdoc` shows them, newest first:

```markdoc
{% collection from="posts" sort="newest" /%}
```

## The settings of a collection

- `pages`, required. `true` when each entry gets a page of its own, at the address its file gives it, and its card links there. `false` when entries are only shown where a page shows the collection, such as a team.
- `fields`. Each field by its name: letters and digits, such as `cookTime`. A collection can't reuse the name of a field every page has (`title`, `description`, `image`, `date`, `order` and the rest).

## The settings of a field

- `type`, required unless the field is a group. One of `string`, `number`, `boolean`, `date`, `url`.
- `required`. `true` when every entry has to set it.
- `values`. The only values accepted.
- `many`. `true` when the field holds several, written as a YAML list.
- `fields`. Makes the field a group, such as an ingredient with an amount, a unit and a name. A group holds no group.
- `label`. The word a visitor reads before the value on a card. Left out, it is the name with a capital: `cookTime` reads "Cook time".
- `description`. What the field is for, in one line, for whoever writes the next entry.

## What an entry is

- **With `pages: true`** it is a page like any other: a `# ` heading (unless a template draws it, below), its own address, its place in the sitemap and in the Markdown copies. It may use any block.
- **With `pages: false`** it has no address. Its metadata and its words are drawn inside its card, so it holds words only: paragraphs, lists, links and pictures. A heading or a block in it is an error. An entry that needs those gets a page.
- The card always shows the title, the description, the `image` when the entry has one, and the `date` when it has one. `show` adds fields of the collection.
- `draft: true` keeps an entry out of the built site and out of every page that shows the collection.
- The order is the block's `sort`: by title, newest first by `date`, or by `order`.

## One layout for every entry

When every entry's page should be laid out the same way, write the layout once in `content/<collection>/_template.mdoc`. It is a page with holes in it, and every entry of the collection is drawn through it. It needs `pages: true`.

```markdoc
---
shape: article
---

# {% $title %}

{% grid columns=2 %}
{% stat value=$serves label="Serves" /%}
{% stat value=$minutes label="Minutes" /%}
{% /grid %}

{% body /%}

{% callout %}
Made it? Tell us how it went.
{% /callout %}
```

- **`$name` is a field of the entry**, in a sentence or a heading as `{% $title %}`, and in a block's option as `value=$serves`. The names are `title`, `description`, `date`, `updated` and the collection's own fields. It arrives as words: a date in the site's language, several values with commas between.
- **`$image` is the entry's picture**, the `image` in its metadata. It goes in a block's `image` option and nowhere else: `{% hero image=$image alt=$title %}`. An entry with none gets the block without a picture.
- **`{% body /%}` is where the entry's own words go.** Exactly one.
- **Every other block works as on a page.** The metadata takes only `shape` and `sectionLinks`, and an entry may set its own.
- **An entry then holds its fields and its words.** When the template has the `# ` heading, the entry has none.
- **A field the entry leaves out prints nothing**, and the check warns at the entry. Set it, make the field `required`, or keep it out of the template.
- A `$name` or `body` anywhere but a template is an error. A file whose name starts with `_` is never a page.

A change to a template redraws every page of its collection, and the pull request says how many.

## A long collection

Past a few dozen entries, split the collection over pages with `perPage`:

```markdoc
{% collection from="recipes" sort="newest" perPage=12 /%}
```

The page at `/recipes/` then shows the first twelve, `/recipes/2/` the next, and a row of links under it leads from one to the next. Each is a real page with its own title ("Recipes (Page 2)"), and the Markdown copy at `/recipes/index.md` holds every entry. One split collection to a page, and never with `limit`. A file named only with a number, such as `content/recipes/2.mdoc`, would take a later page's address, so the check refuses it.

To show only the newest few on another page, such as the home page, use `limit` there and link to the page that shows them all.

## A search box

`filter="Search the recipes"` on the block draws a search box above the entries. It looks through the entries on the page, so it doesn't go with `perPage`.

A change under `collections` is a change to the site's settings, so the pull request names it for the owner: a new collection, a field that came or went.

## The old name

A collection was called a list before: `"lists"` in the settings and `entries` on a page. Both still work, with a warning, until 1.0. Rename them when you see them.
