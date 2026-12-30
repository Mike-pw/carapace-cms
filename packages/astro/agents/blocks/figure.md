# figure

A picture, quote or table with a caption. Something needs a caption or credit that stays attached to it. A picture with none is plain Markdown.

- `caption` (string, required). The caption. Adds to the alt text, never repeats it.
- `reveal` (string, optional). Brings the figure in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks. One of `"up"`, `"fade"`, `"left"`, `"right"`, `"zoom"`. Left out, it is off.

Holds Markdown and other blocks.

```markdoc
{% figure caption="Our workshop in 2026." %}
![Two people repairing a bicycle](./workshop.jpg)
{% /figure %}
```
