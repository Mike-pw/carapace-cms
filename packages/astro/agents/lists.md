# A list of things

Recipes, events, products, people, posts: when a site has many of one kind of thing, make it a list. Each entry is one file, every entry has the same fields, and `carapace check` holds each one to them. A page shows the list with the `entries` block, as real HTML with no script.

Use a list when there are several of a thing and they share fields. For three cards that won't grow, write a `grid` of `card` blocks in the page.

## Steps

1. **Name the list and its fields** in `carapace.settings.json`, beside what is there. The name is its folder in `content/`.

   ```json
   {
     "lists": {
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

2. **Write one file for each entry**, `content/recipes/<address>.mdoc`. It is a page's file with the list's fields in its metadata.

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

3. **Show the list on a page.** `content/recipes/index.mdoc` is the natural one, at `/recipes/`, and any page can show any list. The file `agents/blocks/entries.md` has every attribute.

   ```markdoc
   {% entries from="recipes" show="serves, minutes" /%}
   ```

4. Run `npx carapace check`. A missing field, a wrong type or a field the list lacks is an error with the file, the line and the fix.

## The settings of a list

- `pages`, required. `true` when each entry gets a page of its own, at the address its file gives it, and its card links there. `false` when entries are only shown where a page shows the list, such as a team.
- `fields`. Each field by its name: letters and digits, such as `cookTime`. A list can't reuse the name of a field every page has (`title`, `description`, `image`, `date`, `order` and the rest).

## The settings of a field

- `type`, required unless the field is a group. One of `string`, `number`, `boolean`, `date`, `url`.
- `required`. `true` when every entry has to set it.
- `values`. The only values accepted.
- `many`. `true` when the field holds several, written as a YAML list.
- `fields`. Makes the field a group, such as an ingredient with an amount, a unit and a name. A group holds no group.
- `label`. The word a visitor reads before the value on a card. Left out, it is the name with a capital: `cookTime` reads "Cook time".
- `description`. What the field is for, in one line, for whoever writes the next entry.

## What an entry is

- **With `pages: true`** it is a page like any other: a `# ` heading, its own address, its place in the sitemap and in the Markdown copies. It may use any block.
- **With `pages: false`** it has no address. Its metadata and its words are drawn inside its card, so it holds words only: paragraphs, lists, links and pictures. A heading or a block in it is an error. An entry that needs those gets a page.
- The card always shows the title, the description, the `image` when the entry has one, and the `date` when it has one. `show` adds fields of the list.
- `draft: true` keeps an entry out of the built site and out of every list.
- The order is the block's `sort`: by title, newest first by `date`, or by `order`.

## What a list is not

A list has no search, no filter and no page numbers of its own. A page with many entries is a long page. Show the newest few with `limit` and link to the rest, or make two lists.

A change under `lists` is a change to the site's settings, so the pull request names it for the owner: a new list, a field that came or went.
