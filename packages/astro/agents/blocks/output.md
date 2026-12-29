# output

A value shown in a sentence. A sentence shows that number. See input.

- `value` (string, required). The name of the input or the calc to show.
- `format` (string, optional). How it is written. `percent` shows 0.25 as 25%. One of `"number"`, `"percent"`. Default `"number"`.

Self-closing. It takes no content.

```markdoc
We have fixed bikes for {% output value="years" /%} years.

{% calc name="years" formula="2026 - 1987" /%}
```
