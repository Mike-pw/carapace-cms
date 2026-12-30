# figure

A picture, quote or table with a caption. Something needs a caption or credit that stays attached to it. A picture with none is plain Markdown.

- `caption` (string, required). The caption. Adds to the alt text, never repeats it.
- `reveal` (string, optional). Brings the figure in when a visitor scrolls to it: `up` fades and lifts, `fade` only fades, `left` and `right` slide in from that side, and `zoom` grows a little. `reveal=true` is `up`. Decoration: leave it out unless the person asks for motion. One of `"up"`, `"fade"`, `"left"`, `"right"`, `"zoom"`. Left out, it is off.

Holds Markdown and other blocks.

```markdoc
{% figure caption="Our workshop in 2026." %}
![Two people repairing a bicycle](./workshop.jpg)
{% /figure %}
```
