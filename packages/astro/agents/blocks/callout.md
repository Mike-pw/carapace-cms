# callout

A note, tip, warning or error in a coloured box. The reader must not miss one short point, so it gets a coloured box. Use sparingly, or none of them stand out. For a quiet side remark, use aside.

- `type` (string, optional). What kind of point it is. `error` is for what is wrong or must not be done. One of `"note"`, `"tip"`, `"warning"`, `"error"`. Default `"note"`.
- `visible` (string, optional). A formula, such as "guests > 20". The callout shows only while it is true. See input.

Holds Markdown and other blocks.

```markdoc
{% callout type="warning" %}
We are closed on public holidays.
{% /callout %}
```
