# callout

A note, warning or tip. The reader must not miss one short point. Use sparingly, or none of them stand out.

- `type` (string, optional). What kind of point it is. `error` is for what is wrong or must not be done. One of `"note"`, `"tip"`, `"warning"`, `"error"`. Default `"note"`.

Holds Markdown and other blocks.

```markdoc
{% callout type="warning" %}
We are closed on public holidays.
{% /callout %}
```
