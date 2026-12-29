# collection

The entries of one of the site’s collections, each as a card: recipes, events, people, posts. A page shows every entry of a collection, or the newest few. Read the `collections.md` guide first.

- `from` (string, required). The collection’s folder in `content/`.
- `show` (string, optional). The collection’s fields to show on each card: `show="serves, minutes"`. The title, description, picture and date are always shown.
- `sort` (string, optional). By title, newest first by `date`, or by `order`, low numbers first. One of `"title"`, `"newest"`, `"order"`. Default `"title"`.
- `limit` (number, optional). Show only this many, from the top.
- `perPage` (number, optional). Split the collection over pages, this many to each: `/drinks/`, then `/drinks/2/`, with links under it. One such collection to a page, and not with `limit`.
- `columns` (number, optional). How many columns on a wide screen. One of `2`, `3`, `4`. Default `3`.
- `heading` (number, optional). The level of each entry’s title: 3 under a `##`. One of `2`, `3`. Default `2`.
- `filter` (string, optional). A search box above the entries, with this as its label. Not with `perPage`.

Self-closing. It takes no content.

```markdoc
{% collection from="drinks" show="serves, minutes" /%}
```
