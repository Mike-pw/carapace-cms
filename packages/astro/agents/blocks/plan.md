# plan

One thing to buy or book: its name, its price, what it includes and a button. A page shows a price, or compares two to four side by side in a grid. What it includes goes between the tags, as a list. Use the prices the person gave you, and never invent one.

- `name` (string, required). What the plan is called.
- `price` (string, required). The price as it should read, with its currency, such as "$60" or "Free".
- `per` (string, optional). What the price is for, such as "per month" or "per bike".
- `href` (link, optional). Where the plan’s button goes. With no href there is no button.
- `action` (string, optional). The words on the button. Needed with href.
- `featured` (boolean, optional). True for the one plan to draw the eye to. Default `false`.

Holds Markdown and other blocks.

```markdoc
{% grid columns=2 %}
{% plan name="Tune-up" price="$60" per="per bike" %}
- Gears and brakes adjusted
{% /plan %}

{% plan
   name="Full service"
   price="$140"
   per="per bike"
   href="/contact/"
   action="Book a service"
   featured=true %}
- Everything in a tune-up
{% /plan %}
{% /grid %}
```
