# embed

A video, an audio clip, or a page of another site such as a map. The page plays something, or shows a map or a video from its host. A picture is plain Markdown, `![alt](./file.jpg)`.

- `src` (url, required). What to show. A file next to the page or an address that ends in mp4 or webm is a video. One that ends in mp3, m4a, ogg or wav is audio. Anything else is an embedded page, at an https address on the site’s `embeds` list. YouTube and Vimeo are on it from the start. For another host, write the whole list in `carapace.settings.json`, such as `"embeds": ["www.youtube-nocookie.com", "www.google.com"]`. It replaces the list the site starts with, and needs the owner’s OK.
- `alt` (string, required). What it is, for people who cannot see it. A screen reader reads it as the name of the player or the frame.
- `poster` (url, optional). For a video: the picture shown before it plays, a file next to the page. With one, nothing of the video is downloaded until a visitor presses play.
- `captions` (url, optional). For a video: its captions, a .vtt file next to the page.

Self-closing. It takes no content.

```markdoc
{% embed
   src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"
   alt="A tour of the workshop" /%}
```
