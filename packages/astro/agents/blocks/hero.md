# hero

The opening of a page: its heading, a line or two, a button, and a picture beside or under them. A page, most often the home page, opens with what the site is for and the one thing to do next. Once a page, at its top, holding the page’s `# Heading`.

- `image` (url, optional). The picture: a file next to the page. It is cropped to a fixed shape, so nothing jumps as it loads.
- `alt` (string, optional). What the picture shows, for people who cannot see it. Needed with image, unless decorative is true.
- `decorative` (boolean, optional). True for a picture that adds nothing to the meaning. Then leave alt out. Default `false`.
- `layout` (string, optional). `split` puts the picture beside the words. `stacked` centres the words and puts a wide picture under them. One of `"split"`, `"stacked"`. Default `"split"`.
- `focus` (string, optional). The part of the picture to keep in view when it is cropped. One of `"center"`, `"top"`, `"bottom"`, `"left"`, `"right"`. Default `"center"`.

Holds Markdown and other blocks.

```markdoc
{% hero image="./workshop.jpg" alt="Two people repairing a bicycle" %}
# Bikes fixed while you wait

Repairs, parts and honest advice since 1987.

{% button href="/contact/" label="Book a repair" /%}
{% /hero %}
```
