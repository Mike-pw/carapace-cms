# card

A bordered box for one idea: title, text, optional link. One idea should stand apart from the text around it. Put several in a grid.

- `href` (link, optional). Where the card goes when clicked.
- `tone` (string, optional). Use dark to make one card stand out from the others. `accent` is the old name for dark and still works. One of `"plain"`, `"dark"`, `"accent"`. Default `"plain"`.
- `border` (string, optional). On a plain card: `top` draws one rule above the words and no box, `none` draws nothing round them. One of `"all"`, `"top"`, `"none"`. Default `"all"`.
- `span` (number, optional). How many grid columns the card takes up. Only matters inside a grid. One of `1`, `2`, `3`, `4`. Default `1`.
- `visible` (string, optional). A formula, such as "guests > 20". The card shows only while it is true. See input.
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% card .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% card href="/pricing/" tone="dark" %}
### Pricing

Simple plans for small sites.
{% /card %}
```
