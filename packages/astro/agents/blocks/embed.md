# embed

A video, an audio clip, or a page of another site such as a map. The page plays something, or shows a page from its host. A picture is plain Markdown, `![alt](./file.jpg)`.

- `src` (url, required). What to show. A file next to the page, or an address ending in mp4 or webm, is a video. Ending in mp3, m4a, ogg or wav, audio. Anything else is an embedded page, at an https address on the site’s `embeds` list, which starts with YouTube and Vimeo. For another host, write the whole list in `carapace.settings.json`, such as `"embeds": ["www.youtube-nocookie.com", "www.google.com"]`. It needs the owner’s OK.
- `alt` (string, required). What it is, for people who cannot see it. A screen reader reads it as the player’s name.
- `poster` (url, optional). For a video: the picture shown before it plays, a file next to the page. The video then loads only when a visitor presses play.
- `captions` (url, optional). For a video: its captions, a .vtt file next to the page.
- `ratio` (string, optional). For an embedded page: its shape. One of `"16:9"`, `"4:3"`, `"1:1"`, `"9:16"`. Default `"16:9"`.
- `height` (number, optional). For an embedded page that needs room, such as a booking form: its height in pixels, 120 to 2000. Not with `ratio`.

Self-closing. It takes no content.

```markdoc
{% embed
   src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"
   alt="A tour of the workshop" /%}
```
