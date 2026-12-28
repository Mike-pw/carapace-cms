# person

One person, inside `people`. Only inside `people`: one for each person. Use only what the person gave you, and never invent someone.

- `name` (string, required). The person’s name.
- `role` (string, optional). What they do.
- `image` (url, optional). A picture of the person: a file next to the page, cropped square. It needs no alt text, since the name is beside it.

Holds Markdown and other blocks.

```markdoc
{% people %}
{% person name="Ana Ruiz" role="Head mechanic" %}
Twenty years of building wheels.
{% /person %}
{% /people %}
```
