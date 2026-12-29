# grid

Columns of equal or spanned items. Several items of the same kind sit side by side, such as plans, features or people.

- `columns` (number, optional). How many columns on a wide screen. One of `2`, `3`, `4`. Default `3`.
- `filter` (string, optional). A search box above the items, with this as its label, such as "Search the questions".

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
