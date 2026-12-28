# form

A form a visitor fills in and sends. Its fields and where it goes are in the site’s settings, under its name. Visitors should send a message or join a list from the page itself.

- `name` (string, required). Which form in carapace.settings.json, such as contact. Its fields, its button and the address it posts to are set there, never in the page.
- `submit` (string, optional). The words on the button, when this page wants other words than the settings give.

Holds Markdown and other blocks.

```markdoc
{% form name="contact" %}
We reply within two working days.
{% /form %}
```
