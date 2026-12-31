# steps

A numbered list drawn as steps, each with its number in a circle. A visitor does things in order: how to book, how an order works, what happens next. Holds one numbered list. `carapace format` writes each number as `1.`, and the page counts them.

- `direction` (string, optional). Which way the steps run. `row` sets them side by side on a wide screen, for three or four short ones. One of `"column"`, `"row"`. Default `"column"`.

Holds Markdown and other blocks.

```markdoc
{% steps %}
1. **Book a time.** Online or by phone.
1. **Bring your bike in.** We look it over while you wait.
1. **Ride home.** Most repairs take under an hour.
{% /steps %}
```
