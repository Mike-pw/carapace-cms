# button

A link drawn as a button. The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.

- `href` (link, required). Where the button goes.
- `label` (string, required). The words on the button. Say what happens, such as Book a table.
- `tone` (string, optional). Use plain for a second, quieter button beside the main one. One of `"accent"`, `"plain"`. Default `"accent"`.

Self-closing. It takes no content.

```markdoc
{% button href="/pricing/" label="See the plans" /%}
```
