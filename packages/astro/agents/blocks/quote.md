# quote

What someone said about the business, with their name under it. A customer’s own words make the case. The words go between the tags. Never invent one: use only what the person gave you.

- `by` (string, required). Who said it.
- `role` (string, optional). Who they are to the business, such as "Customer since 2019" or their job and company.
- `image` (url, optional). A small picture of the person: a file next to the page. It needs no alt text, since the name is beside it.

Holds Markdown and other blocks.

```markdoc
{% quote by="Maya Okafor" role="Customer since 2019" %}
They had my bike back on the road the same day.
{% /quote %}
```
