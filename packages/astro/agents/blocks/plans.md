# plans

Prices side by side: each plan’s name, its price, what it includes and a button. A page compares two to four things a visitor can buy or book. Holds `plan` blocks and nothing else. May change before 1.0.

No attributes.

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

{% plan
   name="Full service"
   price="$140"
   per="per bike"
   href="/contact/"
   action="Book a service"
   featured=true %}
- Everything in a tune-up
- Bearings stripped and regreased
{% /plan %}
{% /plans %}
```
