# section

A full-width band of the page. A page has distinct parts and one needs its own background or breathing room.

- `tone` (string, optional). The background of the band. `accent` is a pale wash of the site’s accent colour. One of `"plain"`, `"accent"`. Default `"plain"`.
- `width` (string, optional). `full` runs the band from edge to edge of the screen. What it holds keeps to the page’s width. One of `"default"`, `"full"`. Default `"default"`.
- `reveal` (string, optional). Brings the section in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks. One of `"up"`, `"fade"`, `"left"`, `"right"`, `"zoom"`. Left out, it is off.
- `visible` (string, optional). A formula, such as "guests > 20". The section shows only while it is true. See input.
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% section .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% section tone="accent" %}
## Opening hours

We are open Monday to Friday, 9 to 5.
{% /section %}
```
