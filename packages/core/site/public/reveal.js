// Fade/slide-on-scroll for the `reveal` attribute (lib/sanitize.ts,
// lib/components.ts) — same "reserved attribute, one package-authored
// script interprets it" trust shape as code-copy.js/search.js. Every
// <pre> gets a copy button unconditionally; this only touches elements
// that opted in via reveal="fade|slide-up|slide-down|slide-left|slide-right".
//
// Deliberately thin: composed from in-view.js's own general inView()
// primitive plus a CSS opacity/transform transition (site/styles/
// globals.css's `[reveal]`/`.in-view` rules) — this file itself has no
// animation logic of its own, just wires the one attribute to the one
// shared observer. That's the whole point of in-view.js existing as its
// own file rather than living inside this one: Reveal is a consumer of
// the visibility primitive, not its owner.

import { inView } from './in-view.js';

document.querySelectorAll('[reveal]').forEach((el) => inView(el));
