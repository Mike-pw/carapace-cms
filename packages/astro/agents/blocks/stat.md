# stat

One figure: a large number over a short label. A number makes the case: years open, jobs done, a rating. Put two to four in a grid. Use only numbers the person gave you.

- `value` (string, required). The figure as it should read, such as "1,200", "4.9" or "38%".
- `label` (string, required). What the figure counts, in a few words.
- `count` (boolean, optional). Counts the figure up from 0 when a visitor scrolls to it. Decoration: leave it out unless the person asks for motion. Default `false`.

Self-closing. It takes no content.

```markdoc
{% grid columns=3 %}
{% stat value="1,200" label="bikes repaired a year" /%}

{% stat value="38" label="years on Mill Lane" /%}

{% stat value="4.9" label="out of 5 from our customers" /%}
{% /grid %}
```
