# hero

The opening of a page: its heading, a line or two, a button and a picture. A page, most often the home page, opens with what the site is for and the one thing to do next. Once a page, at its top, holding the page’s `# Heading`.

- `image` (url, optional). The picture: a file next to the page, cropped to a fixed shape.
- `alt` (string, optional). What the picture shows. Needed with image, unless decorative is true.
- `decorative` (boolean, optional). True for a picture that adds no meaning. Then leave alt out. Default `false`.
- `layout` (string, optional). The picture is beside the words with `split`, under them with `stacked`, behind them and edge to edge with `cover`. One of `"split"`, `"stacked"`, `"cover"`. Default `"split"`.
- `focus` (string, optional). The part of the picture the crop keeps. One of `"center"`, `"top"`, `"bottom"`, `"left"`, `"right"`. Default `"center"`.
- `typed` (boolean, optional). Writes the heading out letter by letter, once. Decoration: only when asked. Default `false`.
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% hero .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% hero image="./workshop.jpg" alt="Two people repairing a bicycle" %}
# Bikes fixed while you wait

Repairs, parts and honest advice since 1987.

{% button href="/contact/" label="Book a repair" /%}
{% /hero %}
```
