# carousel

A row that scrolls sideways and stops at each item. Every item is in the page, and nothing moves by itself. More items of one kind than fit in a row, where the first few matter most: pictures, cards or quotes. Each picture, block or paragraph between the tags is one item. For a few items, use grid.

- `label` (string, required). What the row holds, for a screen reader, such as "Photos of the workshop".
- `focus` (string, optional). The part of each picture the crop keeps. `top` keeps faces in photos of people. One of `"center"`, `"top"`, `"bottom"`, `"left"`, `"right"`. Default `"center"`.

Holds Markdown and other blocks.

```markdoc
{% carousel label="What customers say" %}
{% quote by="Maya Okafor" %}
Back on the road the same day.
{% /quote %}

{% quote by="Sam Reyes" %}
Honest advice, and a fair price.
{% /quote %}
{% /carousel %}
```
