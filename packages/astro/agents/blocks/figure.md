# figure

A picture, quote or table with a caption. Something needs a caption or credit that stays attached to it.

- `caption` (string, required). The caption. Adds to the alt text, never repeats it.

Holds Markdown and other blocks.

```markdoc
{% figure caption="Our workshop in 2026." %}
{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
{% /figure %}
```
