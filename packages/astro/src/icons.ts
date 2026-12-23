/**
 * The icon set: a name and the `d` of one SVG path. Each is drawn on a 24 by 24
 * grid as a 2-wide stroke with no fill, so they all take the text colour.
 *
 * A stand-in until the icon set comes from the site config (see SPEC.md,
 * "Reuse, don't rebuild", which names `astro-icon`).
 */
export const icons: Readonly<Record<string, string>> = {
  'arrow-left': 'M19 12H5m6-6-6 6 6 6',
  'arrow-right': 'M5 12h14m-6-6 6 6-6 6',
  check: 'M5 12.5 9.5 17 19 7',
  'external-link': 'M14 5h5v5m0-5-8 8m0-6H6v11h11v-5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8h.01',
  mail: 'M4 6h16v12H4zm0 1 8 6 8-6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  minus: 'M5 12h14',
  plus: 'M12 5v14m-7-7h14',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm9 15-4.7-4.7',
  warning: 'M12 4l9 15H3zm0 6v4m0 2.5h.01',
  x: 'M6 6l12 12m0-12L6 18',
};
