# media

An image, video, audio clip or embed, by reference. The page shows a picture, plays something or embeds a page. Wrap it in figure for a caption.

- `src` (url, required). The file next to the page, or the address on the video, audio or embed host.
- `type` (string, optional). What the source is. One of `"image"`, `"video"`, `"audio"`, `"embed"`. Default `"image"`.
- `alt` (string, optional). What it shows, for people who cannot see it. Needed unless decorative is true.
- `decorative` (boolean, optional). True for an image that adds nothing to the meaning. Then leave alt out. Default `false`.

Self-closing. It takes no content.

```markdoc
{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
```
