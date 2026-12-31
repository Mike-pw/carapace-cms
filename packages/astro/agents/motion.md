# Motion

Use this when the person asks for something to move: a fade, a hover effect, an animation.

## What a site already has

Nothing to write for these. They come with Carapace, run at the theme's speed, and stop for a visitor who has asked their device for less motion.

| What | When |
| --- | --- |
| Links, buttons and cards fade their colour and border | Under the pointer |
| The main button lifts a little | Under the pointer |
| A card that is a link lifts | Under the pointer |
| A `details` fades open | When it is opened |
| One page fades into the next | On a link to another page of the site |
| A `carousel` glides between pictures | When it is scrolled |

A browser that doesn't know one of these shows the page without it. Nothing else changes.

## Faster, slower, or none

Two names in `src/styles/theme.css`, inside `:root { }`:

```css
:root {
  --speed: 200ms;
  --ease: ease-out;
}
```

`--speed: 0s` turns all of it off. The `theme.md` guide, beside this file, has the other names.

## Motion of the site's own

It goes in `src/styles/custom.css`, below the theme. Keep to four things and the check says nothing:

1. Write the time as `var(--speed)`, or a `calc()` of it. Then it is 0 for a visitor who asks for less motion.
2. Animate `opacity`, `transform` or a colour. Never a width, a height, a margin or a position: those make the page jump.
3. Let it end. No `infinite`.
4. Start it from something the visitor does, such as `:hover` or `:focus-visible`. Nothing moves by itself.

```css
.team-photo img {
  transition: transform var(--speed) var(--ease);
}

.team-photo:hover img {
  transform: scale(1.03);
}
```

`team-photo` is a name the page gave a block (`{% figure .team-photo %}`). Style your own names, not Carapace's class names, as `theme.md` says.

`carapace check` warns on a time written as a number with no rule for less motion, on a size or a position that is animated, and on an animation that never stops. A warning doesn't fail the check. Tell the person what it said and what you chose.

Motion that needs a script, such as something that appears as the page is scrolled, is in the `interactive.md` guide, beside this file.
