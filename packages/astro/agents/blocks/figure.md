# figure

A picture, quote or table with a caption. Something needs a caption or credit that stays attached to it. A picture with no caption is plain Markdown, `![alt](./file.jpg)`.

- `caption` (string, required). The caption. Adds to the alt text, never repeats it.
- `reveal` (boolean, optional). Fades the figure in when a visitor scrolls to it. Decoration: leave it out unless the person asks for motion. Default `false`.

Holds Markdown and other blocks.

```markdoc
{% figure caption="Our workshop in 2026." %}
![Two people repairing a bicycle](./workshop.jpg)
{% /figure %}
```
