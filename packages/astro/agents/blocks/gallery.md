# gallery

Pictures in a grid, each cropped to the same shape, or in columns with each in its own shape. Several pictures of the same kind are shown together, such as finished work or the premises. Holds Markdown images and nothing else.

- `columns` (number, optional). How many columns on a wide screen. A phone gets two. One of `2`, `3`, `4`. Default `3`.
- `crop` (boolean, optional). Whether each picture is cropped to the same shape. Set it to false for pictures of mixed shapes, tall and wide, such as a photographer’s: each keeps its own shape and they fill the columns. Default `true`.
- `lightbox` (boolean, optional). Whether a picture opens large, over the page, when it is pressed. A lightbox. No script: a browser too old for it leaves the gallery as it is. Default `false`.

Holds Markdown and other blocks.

```markdoc
{% gallery columns=2 %}
![Two people repairing a bicycle](./workshop.jpg)
![The same bicycle, repaired](./workshop.jpg)
{% /gallery %}
```
