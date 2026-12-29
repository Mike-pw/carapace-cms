# input

A number the visitor sets, for the page’s sums. A visitor types a number and the page works something out, such as a quote. Nothing is sent.

- `name` (string, required). What formulas call it: lower-case letters, digits and _.
- `label` (string, required). The words beside the field.
- `value` (number, optional). What it starts at. Default `0`.
- `min` (number, optional). The least it can be.
- `max` (number, optional). The most it can be.
- `step` (number, optional). How much one press of its arrows changes it. Default `1`.

Self-closing. It takes no content.

```markdoc
{% input name="guests" label="Guests" value=10 min=1 /%}

{% calc name="pizzas" formula="roundup(guests * 3 / 8)" /%}

You need {% output value="pizzas" /%} pizzas.

{% callout visible="guests > 20" %}
Order a day ahead for a party this size.
{% /callout %}
```
