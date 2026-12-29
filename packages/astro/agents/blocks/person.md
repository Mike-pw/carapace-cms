# person

One person: a picture, a name, what they do and a line about them. A page introduces a team or a few named people. One for each person, in a grid. Use only what the person gave you, and never invent someone.

- `name` (string, required). The person’s name.
- `role` (string, optional). What they do.
- `image` (url, optional). A picture of the person: a file next to the page, cropped square. It needs no alt text, since the name is beside it.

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
