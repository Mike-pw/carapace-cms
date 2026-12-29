# input

A number, a slider, a tick box or a choice the visitor sets, for the page’s sums. A visitor sets a value and the page works something out, such as a quote. Nothing is sent.

- `name` (string, required). What formulas call it: lower-case letters, digits and _.
- `label` (string, required). The words beside the field.
- `type` (string, optional). `checkbox` gives 1 or 0. `select` needs `options`. One of `"number"`, `"range"`, `"checkbox"`, `"select"`. Default `"number"`.
- `options` (string, optional). A select’s choices: "Small: 8, Large: 12".
- `value` (number, optional). Where it starts. With none, 0 or the first choice.
- `min` (number, optional). The least.
- `max` (number, optional). The most.
- `step` (number, optional). The size of one step. Default `1`.

Self-closing. It takes no content.

```markdoc
{% input name="guests" label="Guests" value=10 min=1 /%}

{% calc name="pizzas" formula="roundup(guests * 3 / 8)" /%}

You need {% output value="pizzas" /%} pizzas.

{% callout visible="guests > 20" %}
Order a day ahead.
{% /callout %}
```
