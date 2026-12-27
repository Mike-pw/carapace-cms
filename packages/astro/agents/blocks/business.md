# business

The business’s address, phone, email and opening hours, from `content/site.json`, with a link to a map. A contact or visit page says where the business is and when it is open. The details are typed once, in `content/site.json`, so they can’t differ from the footer.

- `map` (boolean, optional). False leaves out the link to a map. Default `true`.

Self-closing. It takes no content.

```markdoc
{% business /%}
```
