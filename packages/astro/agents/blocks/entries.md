# entries

The entries of one of the site’s lists, each as a card: recipes, events, people, posts. A page shows every entry of one of the site’s lists, or the newest few. Read the `lists.md` guide first.

- `from` (string, required). The list’s name, which is its folder in `content/`.
- `show` (string, optional). The list’s fields to show on each card, by name, with commas between: `show="serves, minutes"`. The title, the description, the picture and the date are always shown.
- `sort` (string, optional). The order: by title, newest first by `date`, or by `order`, low numbers first. One of `"title"`, `"newest"`, `"order"`. Default `"title"`.
- `limit` (number, optional). Show only this many, from the top of the order. Left out, every entry is shown.
- `columns` (number, optional). How many columns on a wide screen. One of `2`, `3`, `4`. Default `3`.
- `heading` (number, optional). The level of each entry’s title. 2 under the page’s `#`, 3 when the list sits under a `##`. One of `2`, `3`. Default `2`.

Self-closing. It takes no content.

```markdoc
{% entries from="drinks" show="serves, minutes" /%}
```
