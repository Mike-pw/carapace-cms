# button

A link drawn as a button. Or, with `set`, a button that changes a value on the page. The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.

- `href` (link, optional). Where the button goes. Needed, unless the button has set.
- `label` (string, required). The words on the button. Say what happens, such as Book a table.
- `tone` (string, optional). Use plain for a second, quieter button beside the main one. One of `"accent"`, `"plain"`. Default `"accent"`.
- `set` (string, optional). The name of an `input` on the page that a press changes, in place of href. With `visible` on other blocks this makes steps, "show more" and a switch.
- `to` (string, optional). The formula for the new value, such as `step + 1`. Needed with set. The input’s min and max hold.

Self-closing. It takes no content.

```markdoc
{% button href="/pricing/" label="See the plans" /%}
```
