# section

A full-width band of the page. A page has distinct parts and one needs its own background or breathing room.

- `tone` (string, optional). The background of the band. `soft` is a quiet grey, `accent` a pale wash of the site’s accent colour, `dark` the site’s dark band with light words, `solid` the accent colour itself, for one call to action. One of `"plain"`, `"soft"`, `"accent"`, `"dark"`, `"solid"`. Default `"plain"`.
- `width` (string, optional). `full` runs the band from edge to edge of the screen. What it holds keeps to the page’s width. One of `"default"`, `"full"`. Default `"default"`.
- `align` (string, optional). `center` centres what the band holds, for a few lines and a button. One of `"start"`, `"center"`. Default `"start"`.
- `image` (url, optional). A picture behind the words: a file next to the page. It is decoration, so it takes no alt. A dark layer sits over it and the words are light, whatever the tone.
- `focus` (string, optional). With image: the part of the picture the crop keeps. One of `"center"`, `"top"`, `"bottom"`, `"left"`, `"right"`. Default `"center"`.
- `reveal` (string, optional). Brings the section in when a visitor scrolls to it: `up` fades and lifts (`true` means it), `fade` only fades, `left` and `right` slide in, `zoom` grows a little. Decoration: only when the person asks. One of `"up"`, `"fade"`, `"left"`, `"right"`, `"zoom"`. Left out, it is off.
- `visible` (string, optional). A formula, such as "guests > 20". The section shows only while it is true. See input.
- `.name` (optional). A name of the site's own, to style this one in `custom.css`: `{% section .intro %}` is `.intro` there.

Holds Markdown and other blocks.

```markdoc
{% section tone="accent" %}
## Opening hours

We are open Monday to Friday, 9 to 5.
{% /section %}
```
