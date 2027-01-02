# details

Text that opens when the reader clicks its summary. Only some readers need the detail, such as an answer in a list of questions.

- `summary` (string, required). The line that is always visible.
- `open` (boolean, optional). Starts open. In a group, put it on the first. Default `false`.
- `group` (string, optional). A name several share, such as `faq`. Opening one of them shuts the others.
- `marker` (string, optional). The mark that says it opens: `arrow` before the summary, or `plus` or `chevron` after it, at the far end. One of `"arrow"`, `"plus"`, `"chevron"`. Default `"arrow"`.

Holds Markdown and other blocks.

```markdoc
{% details summary="Can I change my booking?" %}
Yes, up to a day before.
{% /details %}
```
