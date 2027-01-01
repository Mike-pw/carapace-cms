import { closest } from './closest.js';

/**
 * The words Carapace writes by itself, in one place. Every word a component,
 * the layout or the Markdown copy of a page adds, that no page and no setting
 * holds, is here. A site in another language sets its own in
 * `content/site.json`, under `"words"`, next to `"lang"`.
 */
export const defaultWords = {
  /** The link that jumps past the header, for a keyboard. */
  skip: 'Skip to content',
  /** After the site's name, as the name of the link on it: "Riverside Bikes, home". */
  home: 'home',
  /** The first step of the trail search engines read, when the site has no name. */
  homePage: 'Home',
  /** The name a screen reader gives the menu in the header. */
  menu: 'Main',
  /** And the one in the footer. */
  footerMenu: 'Footer',
  /** The button that opens the menu on a phone. */
  menuButton: 'Menu',
  /** The name a screen reader gives the line across the top of every page. */
  notice: 'Notice',
  /** The name a screen reader gives the way back up from a page. */
  breadcrumb: 'Breadcrumb',
  /** Over the list of a page's sections. */
  onThisPage: 'On this page',
  /** Over the list of the pages in the same folder. */
  inThisSection: 'In this section',
  /** The name of the small link beside a section's heading. */
  sectionLink: 'Link to this section',
  /** Before the day an article was published, and the day it last changed. */
  published: 'Published',
  updated: 'Updated',
  /** Before "Carapace", in the footer's last line. */
  builtWith: 'Built with',
  /** Between two days or two times: "Mon to Fri", "09:00 to 17:00". */
  to: 'to',
  Mon: 'Mon',
  Tue: 'Tue',
  Wed: 'Wed',
  Thu: 'Thu',
  Fri: 'Fri',
  Sat: 'Sat',
  Sun: 'Sun',
  /** A form's button, when neither the page nor the settings say. */
  send: 'Send',
  /** Under a form that a script sends: that it went, and that it didn't. */
  formSent: 'Thank you. Your message was sent.',
  formFailed: 'Sorry, your message was not sent. Please try again in a moment, or reach us another way.',
  /** Sent with a message that reaches a form's fallback, so the owner learns the main form refused it. */
  formNote: 'The main form may not have taken this message, so it was sent here too. Check that the main form still works.',
  /** The label of the field a person never sees, which catches programs that fill in everything. */
  leaveEmpty: 'Leave this empty',
  /** The name of a video's captions, in the player's menu. */
  captions: 'Captions',
  /** The button drawn on the picture a shared link to an article shows. */
  readMore: 'Read more',
  /** The name of the button that closes a gallery's picture once it is open large. */
  close: 'Close',
  /** A picture open large, in a gallery of several: which one it is, such as "3 of 12", and the name of the button that fills the screen with it. `{n}` and `{total}` are the two numbers. */
  countOf: '{n} of {total}',
  fullScreen: 'Full screen',
  linkCopied: 'Link copied',
  darkColours: 'Dark colours',
  copyCode: 'Copy',
  codeCopied: 'Copied',
  /** Under a search box over a list, when nothing in the list has the words that were typed. */
  filterNone: 'Nothing matches',
  /** A list split over pages: the name of the row of links under it, the two links at its ends, and "Page 2" after a title. */
  pages: 'Pages',
  previous: 'Previous',
  next: 'Next',
  page: 'Page',
  /** The link to a map, in the `business` block. */
  directions: 'Get directions',
  /** The four callouts, as the Markdown copy of a page names them. */
  note: 'Note',
  tip: 'Tip',
  warning: 'Warning',
  error: 'Important',
  /** What the Markdown copy says of a form. */
  formAsks: 'A form on this page asks for:',
  formHere: 'This page has a form.',
  formButton: 'Its button says',
  required: 'required',
  oneOf: 'one of',
} as const;

export type Word = keyof typeof defaultWords;
export type Words = Readonly<Record<Word, string>>;

const names = Object.keys(defaultWords) as Word[];
const wrong = (what: string): Error => new Error(`content/site.json: ${what}`);

/** A language tag as HTML's `lang` takes it: `en`, `fr`, `pt-BR`, `zh-Hant`. */
const tag = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;

/**
 * The site's language and its words, from `content/site.json`: `"lang": "fr"`
 * and `"words": { "send": "Envoyer" }`. English, and Carapace's own words, for
 * whatever the file leaves out. A word Carapace doesn't have stops the build,
 * with the nearest one it has.
 */
/** How the site writes a time of day: `12` is "5:30 PM", `24` is "17:30". Left out, the site's language decides. */
export type Clock = 12 | 24;

export function siteWords(raw: unknown): { lang: string; words: Words; clock?: Clock } {
  const { lang = 'en', words = {}, clock } = (typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  if (clock !== undefined && clock !== 12 && clock !== 24) throw wrong('"clock" must be 12 or 24, such as "clock": 24 for times written "17:30". Leave it out and times follow "lang".');
  if (typeof lang !== 'string' || !tag.test(lang)) throw wrong('"lang" must be a language tag, such as "lang": "fr" or "lang": "pt-BR".');
  if (typeof words !== 'object' || words === null || Array.isArray(words)) throw wrong('"words" must be an object, such as "words": { "send": "Envoyer" }.');
  for (const [name, value] of Object.entries(words)) {
    if (!Object.hasOwn(defaultWords, name)) throw wrong(`"words" has "${name}", and Carapace writes no such word. Did you mean "${closest(name, names)}"? The words are: ${names.join(', ')}.`);
    if (typeof value !== 'string' || value.trim() === '') throw wrong(`"words" needs text for "${name}", such as "${name}": "${defaultWords[name as Word]}".`);
  }
  return { lang, words: { ...defaultWords, ...(words as Partial<Words>) }, ...(clock === undefined ? {} : { clock }) };
}
