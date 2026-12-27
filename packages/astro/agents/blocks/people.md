# people

The people behind the business, in a grid: a picture, a name, what they do and a line about them. A page introduces a team or a few named people. Holds `person` blocks and nothing else. May change before 1.0.

No attributes.

Holds Markdown and other blocks.

```markdoc
{% people %}
{% person name="Ana Ruiz" role="Head mechanic" %}
Twenty years of building wheels.
{% /person %}

{% person name="Tom Becker" role="Front of shop" %}
Knows every part number by heart.
{% /person %}
{% /people %}
```
