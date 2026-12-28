# gallery

Pictures in a grid, each cropped to the same shape. Several pictures of the same kind are shown together, such as finished work or the premises. Holds Markdown images and nothing else.

- `columns` (number, optional). How many columns on a wide screen. A phone gets two. One of `2`, `3`, `4`. Default `3`.

Holds Markdown and other blocks.

```markdoc
{% gallery columns=2 %}
![Two people repairing a bicycle](./workshop.jpg)
![The same bicycle, repaired](./workshop.jpg)
{% /gallery %}
```
