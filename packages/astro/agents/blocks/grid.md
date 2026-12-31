# grid

Columns of equal or spanned items. Several items of the same kind sit side by side, such as cards, plans, people or stats.

- `columns` (number, optional). How many columns on a wide screen. One of `2`, `3`, `4`. Default `3`.
- `filter` (string, optional). A search box above the items, with this as its label, such as "Search the questions".
- `reveal` (string, optional). Brings the items, one after the other, in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks. One of `"up"`, `"fade"`, `"left"`, `"right"`, `"zoom"`. Left out, it is off.
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% grid .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% grid columns=2 %}
{% card %}
**Starter.** For one site.
{% /card %}

{% card %}
**Team.** For a few people.
{% /card %}
{% /grid %}
```
