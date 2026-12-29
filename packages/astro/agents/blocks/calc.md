# calc

A value worked out by a formula. It draws nothing. A number worked out from others, or written once and used twice. See input.

- `name` (string, required). What other formulas call it: lower-case letters, digits and _.
- `formula` (string, required). A spreadsheet’s sum over the page’s values: + - * /, brackets, comparisons, and, or, not, round, roundup, rounddown, min, max. `total(basket)` adds every value named `basket_…`, and `count(basket)` counts those not 0.

Self-closing. It takes no content.

```markdoc
{% calc name="price" formula="14" /%}

{% calc name="dozen" formula="price * 12" /%}

A dozen costs {% output value="dozen" /%} dollars.
```
