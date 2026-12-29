# stats

A few figures in a row, each a large number over a short label. Two to four numbers make the case: years open, jobs done, a rating. Holds one list, each item a figure in bold and then its label.

- `count` (boolean, optional). Counts each figure up from 0 when a visitor scrolls to it. Decoration: leave it out unless the person asks for motion. Default `false`.

Holds Markdown and other blocks.

```markdoc
{% stats %}
- **1,200** bikes repaired a year
- **38** years on Mill Lane
- **4.9** out of 5 from our customers
{% /stats %}
```
