# tabs

A few sections of which a visitor wants one, as tabs. A visitor wants one of a few ways to do a thing, such as by phone or online. Holds `tab` blocks and nothing else.

- `label` (string, optional). What the tabs are a choice of, for a screen reader, such as "Ways to install".

Holds Markdown and other blocks.

```markdoc
{% tabs label="Ways to book" %}
{% tab label="By phone" %}
Call the workshop between 9 and 5.
{% /tab %}

{% tab label="Online" %}
Pick a day on the booking page.
{% /tab %}
{% /tabs %}
```
