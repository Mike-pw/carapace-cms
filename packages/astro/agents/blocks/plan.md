# plan

One plan, inside `plans`. Only inside `plans`: one for each price. What it includes goes between the tags, as a list. Use the prices the person gave you, and never invent one.

- `name` (string, required). What the plan is called.
- `price` (string, required). The price as it should read, with its currency, such as "$60" or "Free".
- `per` (string, optional). What the price is for, such as "per month" or "per bike".
- `href` (link, optional). Where the plan’s button goes. With no href there is no button.
- `action` (string, optional). The words on the button. Needed with href.
- `featured` (boolean, optional). True for the one plan to draw the eye to. Default `false`.

Holds Markdown and other blocks.

```markdoc
{% plans %}
{% plan
   name="Tune-up"
   price="$60"
   per="per bike"
   href="/contact/"
   action="Book a tune-up" %}
- Gears and brakes adjusted
- Chain cleaned and oiled
{% /plan %}
{% /plans %}
```
