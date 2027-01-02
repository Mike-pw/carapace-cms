# person

One person: a picture, a name, what they do and a line about them. A page introduces a team or a few people. One for each, in a grid. Never invent someone.

- `name` (string, required). The person’s name.
- `role` (string, optional). What they do.
- `image` (url, optional). A picture of the person: a file next to the page, cropped square. It needs no alt text, since the name is beside it.
- `size` (string, optional). How big the picture is drawn: `small` is 96 pixels across and `large` is 192, for a page about one or two people. One of `"small"`, `"large"`. Default `"small"`.

Holds Markdown and other blocks.

```markdoc
{% grid columns=2 %}
{% person name="Ana Ruiz" role="Head mechanic" %}
Twenty years of building wheels.
{% /person %}

{% person name="Tom Becker" role="Front of shop" %}
Knows every part number by heart.
{% /person %}
{% /grid %}
```
