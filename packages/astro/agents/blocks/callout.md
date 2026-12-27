# callout

A note, warning or tip. The reader must not miss one short point. Use sparingly, or none of them stand out.

- `type` (string, optional). What kind of point it is. One of `"note"`, `"tip"`, `"warning"`. Default `"note"`.

Holds Markdown and other blocks.

```markdoc
{% callout type="warning" %}
We are closed on public holidays.
{% /callout %}
```
