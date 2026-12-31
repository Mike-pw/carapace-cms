# stack

Items in a row or column, with even spacing. A few unlike items belong together in a line. For matching items in columns, use grid.

- `direction` (string, optional). Which way the items run. One of `"column"`, `"row"`. Default `"column"`.
- `gap` (string, optional). The space between items. One of `"sm"`, `"md"`, `"lg"`. Default `"md"`.
- `filter` (string, optional). A search box above the items, with this as its label, such as "Search the questions".
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% stack .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% stack direction="row" gap="sm" %}
{% button href="/pricing/" label="See the plans" /%}

{% button href="/contact/" label="Talk to us" tone="plain" /%}
{% /stack %}
```
