# badge

A word or two in a small pill, inside a line of text or a heading. One item needs a short label, such as New, Popular or Sold out. Goes inside a line, like icon.

- `label` (string, required). The words in the pill. One or two.
- `tone` (string, optional). The colour: plain, the accent colour, or the colour of a tip, a warning or an error. One of `"plain"`, `"accent"`, `"success"`, `"warning"`, `"error"`. Default `"plain"`.

Self-closing. It takes no content.

```markdoc
### Tune-up {% badge label="Popular" tone="accent" /%}
```
