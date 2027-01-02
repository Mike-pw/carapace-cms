import { defaultWords } from './words.js';
import { contentFolder } from './folders.js';
import { isSafeLink, linkRule, mailExtra } from './url.js';
import { isObject, isText } from './small.js';

/** The file the default layout reads the site's name and menu from. */
export const siteFile = `${contentFolder}/site.json`;

/** The address of a small link the default layout's footer ends with, unless the site turns it off. */
export const creditLink = 'https://carapace-cms.com';

export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type Day = (typeof days)[number];

/** When the business is open: the same hours on each of these days. A day in no entry is closed. */
export interface Hours {
  days: readonly Day[];
  /** 24-hour time, such as `09:00`. */
  opens: string;
  closes: string;
  /** The first and the last day these hours hold, such as `2027-06-01` and `2027-08-31`: a season. Both or neither. With neither they always hold. */
  from?: string;
  until?: string;
}

/**
 * A business's details, typed once. The footer draws them, and the build
 * writes them for search engines from the same fields, so the two can't
 * disagree. Every one is optional.
 */
export interface Business {
  /** What kind of business it is, as schema.org names it: `Restaurant`, `Dentist`, `BikeStore`. */
  type?: string;
  /** As a person would write it: `+1 555 0100`. */
  phone?: string;
  email?: string;
  address?: { street?: string; city?: string; region?: string; postcode?: string; country?: string };
  hours?: readonly Hours[];
  /** The business's pages on other sites, each an https address. */
  profiles?: readonly string[];
  /** The business on a map, as an https address of the owner's choosing. Left out, the link is a search for the address. */
  map?: string;
}

/** The business's details as the `business` block draws them, in the site's words: the same on the page and in its Markdown copy. */
export interface DrawnBusiness {
  /** The address as lines: the street, then the town with its region and postcode, then the country. */
  address: readonly string[];
  phone?: { label: string; href: string };
  email?: { label: string; href: string };
  /** One line for each entry of the hours: "Mon to Fri, 9:00 AM to 5:00 PM", or "Mon to Fri, 09:00 to 17:00" where people use a 24-hour clock. */
  hours: readonly string[];
  /** Where the link to a map goes. None when there is no address and no `map`. */
  map?: string;
}

/** A link in the menu. */
export interface NavLink {
  label: string;
  href: string;
}

/** An item of the menu: a link, a name with links under it, or a link with links under it. */
export interface NavItem {
  label: string;
  href?: string;
  children?: readonly NavLink[];
}

/** Every link of the menu in reading order, an item's own before the ones under it. */
export const navLinks = (nav: readonly NavItem[]): NavLink[] =>
  nav.flatMap(({ label, href, children = [] }) => [...(href === undefined ? [] : [{ label, href }]), ...children]);

export interface SiteDetails {
  /** The site's name: in the header, the footer and after each page's title. */
  name: string;
  /**
   * The menu, in order. An item leads somewhere (`href`), or holds a list of links under it (`children`), or both.
   * One level and no deeper: a menu inside a menu inside a menu is more than a visitor can hold.
   */
  nav: readonly NavItem[];
  /** One line of text in the footer. */
  footer: string;
  /** Whether the footer ends with "Built with Carapace". On unless the file says `"credit": false`. */
  credit: boolean;
  /** The one thing the site most wants a visitor to do, as a button in the header: Book, Call, Get a quote. */
  action?: { label: string; href: string };
  business?: Business;
  /** One line across the top of every page, with a link if it has one: holiday hours, a sale, a move. */
  notice?: Notice;
  /** Whether a page inside a folder shows the way back up. On unless the file says `"breadcrumb": false`. */
  breadcrumb: boolean;
  /** Whether a page may have a link beside each section's heading, to copy and share. `"sectionLinks": false` takes them off every page. Which pages have them is `hasSectionLinks`. */
  sectionLinks: boolean;
  /** Whether the footer has a button that switches between the light and the dark colours. Off unless the file says `"colourSwitch": true`. */
  colourSwitch?: boolean;
  /** The money the site's prices are in, as its three-letter code, such as "CAD". It lets a price such as "$60" go into the data search engines read. */
  currency?: string;
}

export interface Notice {
  text: string;
  /** Where the notice's link goes, with the words on it. Both or neither. */
  href?: string;
  label?: string;
  /** The last day the notice shows, such as `2027-01-02`. After it the build leaves the notice out, and a page built before takes it out in the visitor's browser. */
  until?: string;
}

const isoDay = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** True for a day the calendar has, written `2027-06-01`. `2027-02-30` is not one. */
export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && isoDay.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/**
 * The day it is in the last place on earth to reach it, as `2027-01-02`. A notice or a season whose last
 * day is before this one is over for every visitor, so the build can leave it out whatever clock it runs on.
 */
export const dayEverywhere = (now: Date = new Date()): string => new Date(now.getTime() - 12 * 3600 * 1000).toISOString().slice(0, 10);

/** Whether something that ends on `until` is over everywhere. With no end it never is. */
export const isOver = (until: string | undefined, today: string = dayEverywhere()): boolean => until !== undefined && until < today;

/**
 * What in the file has ended and is no longer drawn, for the check to say: the notice, and each season of
 * the hours. Empty for a file that is wrong in another way, which the build says.
 */
export function endedIn(raw: unknown, today: string = dayEverywhere()): string[] {
  try {
    const { notice, business } = siteDetails(raw, '0000-00-00');
    return [
      ...(isOver(notice?.until, today) ? [`The notice ended on ${notice?.until}, so it is no longer shown.`] : []),
      ...(business?.hours ?? []).flatMap((entry) => (isOver(entry.until, today) ? [`The hours from ${entry.from} ended on ${entry.until}, so they are no longer shown.`] : [])),
    ];
  } catch {
    return [];
  }
}

const wrong = (what: string): Error => new Error(`${siteFile}: ${what}`);

/**
 * What the default layout draws from `content/site.json`: `name`, `nav`, `action`,
 * `footer`, `business`, `notice`, `credit`, `currency` and the three switches (`breadcrumb`,
 * `sectionLinks`, `colourSwitch`). `url`, the address, is read by the build (`found.ts`). Every one is optional, and a site with no file gets
 * a page with no header. Any other key is the site's own and is left alone.
 * A value of the wrong kind stops the build, in plain words.
 */
export function siteDetails(raw: unknown, today: string = dayEverywhere()): SiteDetails {
  if (raw === undefined || raw === null) return { name: '', nav: [], footer: '', credit: true, breadcrumb: true, sectionLinks: true };
  if (typeof raw !== 'object' || Array.isArray(raw)) throw wrong('the file must hold one object, such as { "name": "My site", "nav": [] }.');
  const { name = '', nav = [], footer = '', credit = true, action, business, notice, breadcrumb = true, sectionLinks = true, colourSwitch = false, currency } = raw as Record<string, unknown>;
  if (typeof name !== 'string') throw wrong('"name" must be text, such as "name": "My site".');
  if (typeof footer !== 'string') throw wrong('"footer" must be one line of text.');
  if (typeof credit !== 'boolean') throw wrong('"credit" must be true or false.');
  if (typeof breadcrumb !== 'boolean') throw wrong('"breadcrumb" must be true or false.');
  if (typeof sectionLinks !== 'boolean') throw wrong('"sectionLinks" must be true or false.');
  if (typeof colourSwitch !== 'boolean') throw wrong('"colourSwitch" must be true or false.');
  if (currency !== undefined && (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency))) {
    throw wrong('"currency" must be a three-letter code in capitals, such as "currency": "CAD".');
  }
  if (!Array.isArray(nav)) throw wrong('"nav" must be a list, such as "nav": [{ "label": "Home", "href": "/" }].');
  const filled = (value: unknown): value is string => typeof value === 'string' && value !== '';
  const links = nav.map((item: unknown, index): NavItem => {
    const { label, href, children } = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const place = `item ${index + 1} of "nav"`;
    if (children === undefined) {
      if (!filled(label) || !filled(href)) {
        throw wrong(`${place} needs a "label" and an "href", such as { "label": "About", "href": "/about/" }.`);
      }
      return { label, href };
    }
    const example = '{ "label": "Sessions", "children": [{ "label": "Family", "href": "/sessions/family/" }] }';
    if (!filled(label)) throw wrong(`${place} needs a "label", such as ${example}.`);
    if (href !== undefined && !filled(href)) throw wrong(`"href" of ${place} must be an address, such as "/sessions/". Leave it out if the item only opens its list.`);
    if (!Array.isArray(children) || children.length === 0) {
      throw wrong(`"children" of ${place} must be a list with at least one link, such as ${example}. Take "children" out if the item has none.`);
    }
    const under = children.map((child: unknown, at): NavLink => {
      const each = (typeof child === 'object' && child !== null ? child : {}) as Record<string, unknown>;
      if ('children' in each) {
        throw wrong(`link ${at + 1} under ${place} has "children" of its own. The menu goes one level deep. Move those links up beside it, or give them an item of their own.`);
      }
      if (!filled(each.label) || !filled(each.href)) {
        throw wrong(`link ${at + 1} under ${place} needs a "label" and an "href", such as { "label": "Family", "href": "/sessions/family/" }.`);
      }
      return { label: each.label, href: each.href };
    });
    return { label, ...(href === undefined ? {} : { href }), children: under };
  });
  return {
    name,
    nav: links,
    footer,
    credit,
    breadcrumb,
    sectionLinks,
    ...(colourSwitch ? { colourSwitch } : {}),
    ...(currency ? { currency } : {}),
    ...(action === undefined ? {} : { action: actionOf(action) }),
    ...(business === undefined ? {} : { business: current(businessOf(business), today) }),
    // A notice past its last day is left out, as if the file had none.
    ...(notice === undefined || isOver(noticeOf(notice).until, today) ? {} : { notice: noticeOf(notice) }),
  };
}

/** The business with the seasons that are over left out of its hours. */
function current(business: Business, today: string): Business {
  if (!business.hours?.some((entry) => isOver(entry.until, today))) return business;
  return { ...business, hours: business.hours.filter((entry) => !isOver(entry.until, today)) };
}


/** `"notice": "Closed 24 December to 2 January."`, or the same with a link and a last day: `{ "text": ..., "href": "/hours/", "label": "Our hours", "until": "2027-01-02" }`. */
function noticeOf(raw: unknown): Notice {
  const sample = 'such as "notice": "Closed 24 December to 2 January." or "notice": { "text": "Closed 24 December to 2 January.", "href": "/contact/", "label": "Our hours" }.';
  if (isText(raw)) return { text: raw.trim() };
  if (!isObject(raw) || !isText(raw.text)) throw wrong(`"notice" is one line of text, or a "text" with an "href" and a "label", ${sample}`);
  const extra = Object.keys(raw).find((each) => !['text', 'href', 'label', 'until'].includes(each));
  if (extra !== undefined) throw wrong(`"notice" has "${extra}", and takes only "text", "href", "label" and "until", ${sample}`);
  if (raw.until !== undefined && !isDay(raw.until)) throw wrong(`the "until" of "notice" is the last day it shows, written as "2027-01-02". Got ${JSON.stringify(raw.until)} instead.`);
  const until = raw.until === undefined ? {} : { until: raw.until };
  if (raw.href === undefined && raw.label === undefined) return { text: raw.text.trim(), ...until };
  if (!isText(raw.href) || !isText(raw.label)) throw wrong(`a "notice" with a link needs both an "href" and a "label", ${sample}`);
  if (!isSafeLink(raw.href)) throw wrong(hrefWrong('notice', raw.href));
  return { text: raw.text.trim(), href: raw.href, label: raw.label.trim(), ...until };
}

/** What is wrong with a link in the settings, which says so when it is only what follows an email address. */
function hrefWrong(name: string, href: string): string {
  const extra = mailExtra(href);
  return `the "href" of "${name}" must be ${linkRule}. Got "${href}" instead.${extra === undefined ? '' : ` ${extra}`}`;
}

function actionOf(raw: unknown): { label: string; href: string } {
  const sample = 'such as "action": { "label": "Book a table", "href": "/book/" }.';
  if (!isObject(raw) || !isText(raw.label) || !isText(raw.href)) throw wrong(`"action" needs a "label" and an "href", ${sample}`);
  if (!isSafeLink(raw.href)) throw wrong(hrefWrong('action', raw.href));
  return { label: raw.label, href: raw.href };
}

const phoneForm = /^\+?[0-9][0-9 ().-]*$/;
const emailForm = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const time = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const addressParts = ['street', 'city', 'region', 'postcode', 'country'] as const;

function businessOf(raw: unknown): Business {
  const where = '"business"';
  if (!isObject(raw)) throw wrong(`${where} must hold the business's details, such as "business": { "phone": "+1 555 0100" }.`);
  const known = ['type', 'phone', 'email', 'address', 'hours', 'profiles', 'map'];
  const extra = Object.keys(raw).find((each) => !known.includes(each));
  if (extra !== undefined) throw wrong(`${where} has "${extra}", which isn't one of its details. They are: ${known.join(', ')}.`);
  const { type, phone, email, address, hours, profiles, map } = raw;
  const out: { -readonly [K in keyof Business]: Business[K] } = {};

  if (type !== undefined) {
    if (!isText(type) || !/^[A-Z][A-Za-z]+$/.test(type)) throw wrong(`"type" in ${where} is the kind of business as schema.org names it, in one word, such as "Restaurant", "Dentist" or "BikeStore".`);
    out.type = type;
  }
  if (phone !== undefined) {
    if (!isText(phone) || !phoneForm.test(phone)) throw wrong(`"phone" in ${where} must be a phone number, such as "+1 555 0100".`);
    out.phone = phone;
  }
  if (email !== undefined) {
    if (!isText(email) || !emailForm.test(email)) throw wrong(`"email" in ${where} must be an email address, such as "hello@example.com".`);
    out.email = email;
  }
  if (address !== undefined) {
    const sample = 'such as "address": { "street": "12 Harbour Road", "city": "Halifax", "region": "NS", "postcode": "B3H 1A1", "country": "CA" }.';
    if (!isObject(address) || Object.keys(address).length === 0) throw wrong(`"address" in ${where} must hold its parts, ${sample}`);
    for (const [part, value] of Object.entries(address)) {
      if (!(addressParts as readonly string[]).includes(part)) throw wrong(`"address" in ${where} has "${part}". Its parts are: ${addressParts.join(', ')}.`);
      if (!isText(value)) throw wrong(`"${part}" in the address must be text.`);
    }
    out.address = address as NonNullable<Business['address']>;
  }
  if (hours !== undefined) {
    const sample = 'such as "hours": [{ "days": ["Mon", "Tue", "Wed", "Thu", "Fri"], "opens": "09:00", "closes": "17:00" }].';
    if (!Array.isArray(hours)) throw wrong(`"hours" in ${where} must be a list, ${sample}`);
    out.hours = hours.map((item: unknown, index): Hours => {
      const entry = isObject(item) ? item : {};
      const list = entry.days;
      if (!Array.isArray(list) || list.length === 0 || !list.every((day) => (days as readonly unknown[]).includes(day))) {
        throw wrong(`item ${index + 1} of "hours" needs "days" as a list of ${days.join(', ')}, ${sample}`);
      }
      if (typeof entry.opens !== 'string' || typeof entry.closes !== 'string' || !time.test(entry.opens) || !time.test(entry.closes)) {
        throw wrong(`item ${index + 1} of "hours" needs "opens" and "closes" as 24-hour times, such as "09:00" and "17:30". Midnight is "00:00", not "24:00".`);
      }
      const { from, until } = entry;
      if (from === undefined && until === undefined) return { days: list as Day[], opens: entry.opens, closes: entry.closes };
      if (!isDay(from) || !isDay(until) || from > until) {
        throw wrong(`item ${index + 1} of "hours" holds for a season when it has both a "from" and an "until", the first and the last day, such as "from": "2027-06-01", "until": "2027-08-31". Leave both out for hours that always hold.`);
      }
      return { days: list as Day[], opens: entry.opens, closes: entry.closes, from, until };
    });
  }
  if (profiles !== undefined) {
    if (!Array.isArray(profiles) || !profiles.every((each) => typeof each === 'string' && /^https:\/\/[^/\s]+\.[^/\s]+(\/\S*)?$/.test(each))) {
      throw wrong(`"profiles" in ${where} must be a list of https addresses, such as "profiles": ["https://www.instagram.com/example"].`);
    }
    out.profiles = profiles as string[];
  }
  if (map !== undefined) {
    if (typeof map !== 'string' || !/^https:\/\/[^/\s]+\.[^/\s]+(\/\S*)?$/.test(map)) {
      throw wrong(`"map" in ${where} must be an https address, such as the link a map gives when you share the business.`);
    }
    out.map = map;
  }
  return out;
}

/** The address as lines: the street, then the town with its region and postcode, then the country. */
export function addressLines(address: Business['address']): string[] {
  if (!address) return [];
  return [address.street, [address.city, address.region, address.postcode].filter(Boolean).join(' '), address.country].filter((line): line is string => Boolean(line));
}

/**
 * Where the link to a map goes: the address the owner set, or a search for
 * the business's address. A link, so nothing of a map is loaded and nothing
 * is set in a visitor's browser until they follow it.
 */
export function mapLink(business: Business): string | undefined {
  if (business.map) return business.map;
  const lines = addressLines(business.address);
  return lines.length > 0 ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lines.join(', '))}` : undefined;
}

/**
 * A time of day as the site's language writes it. Where people use a 12-hour
 * clock it is "9:00 AM" (`en`, `en-CA`, `en-AU`). Everywhere else it stays as
 * the file has it, "09:00" (`en-GB`, `de`, `fr`). The file holds 24-hour time,
 * which is what search engines are told. With no language, or one the build
 * doesn't know, as written. `"clock"` in `content/site.json` settles it for a
 * site whose people write times another way than its language does: 12 or 24.
 */
export function timeSaid(time: string, lang?: string, clock?: 12 | 24): string {
  const [hour, minute] = time.split(':').map(Number);
  if (lang === undefined || hour === undefined || minute === undefined || clock === 24) return time;
  try {
    const said = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC', ...(clock === 12 ? { hour12: true } : {}) });
    // Some languages put a narrow space before AM. A plain one reads the same in a page and in its Markdown copy.
    return said.resolvedOptions().hour12 ? said.format(new Date(Date.UTC(2000, 0, 1, hour, minute))).replace(/[\u00a0\u202f]/g, ' ') : time;
  } catch {
    return time;
  }
}

/**
 * The days a season runs, as the site's language writes them: "Jun 1 – Aug 31, 2027". With no language,
 * or one the build doesn't know, as the file has them.
 */
export function seasonSaid(from: string, until: string, lang?: string): string {
  try {
    if (lang !== undefined) {
      const said = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      return said.formatRange(new Date(`${from}T00:00:00Z`), new Date(`${until}T00:00:00Z`)).replace(/[\u00a0\u2009\u202f]/g, ' ');
    }
  } catch {
    // As written, below.
  }
  return `${from} – ${until}`;
}

/** One entry of the hours as a line: "Mon to Fri, 9:00 AM to 5:00 PM", with its season in front when it has one. */
export function hoursLine(entry: Hours, words: Readonly<Record<Day | 'to', string>> = defaultWords, lang?: string, clock?: 12 | 24): string {
  const line = `${daysSaid(entry.days, words)}, ${timeSaid(entry.opens, lang, clock)} ${words.to} ${timeSaid(entry.closes, lang, clock)}`;
  return entry.from !== undefined && entry.until !== undefined ? `${seasonSaid(entry.from, entry.until, lang)}: ${line}` : line;
}

/** The business's details as the `business` block draws them. Undefined when the site has none to draw. */
export function drawnBusiness(business: Business | undefined, words: Readonly<Record<Day | 'to', string>> = defaultWords, lang?: string, clock?: 12 | 24): DrawnBusiness | undefined {
  if (!business) return undefined;
  const address = addressLines(business.address);
  const hours = (business.hours ?? []).map((entry) => hoursLine(entry, words, lang, clock));
  if (address.length === 0 && !business.phone && !business.email && hours.length === 0) return undefined;
  const map = mapLink(business);
  return {
    address,
    ...(business.phone ? { phone: { label: business.phone, href: dial(business.phone) } } : {}),
    ...(business.email ? { email: { label: business.email, href: `mailto:${business.email}` } } : {}),
    hours,
    ...(map ? { map } : {}),
  };
}

/** A phone number as a link dials it: the plus and the digits. */
export const dial = (phone: string): string => `tel:${phone.replace(/[^+0-9]/g, '')}`;

/** The days as a person says them: a run of three or more is "Mon to Fri", anything else is a list. */
export function daysSaid(list: readonly Day[], words: Readonly<Record<Day | 'to', string>> = defaultWords): string {
  const order = [...new Set(list)].sort((a, b) => days.indexOf(a) - days.indexOf(b));
  const runs: Day[][] = [];
  for (const day of order) {
    const last = runs.at(-1);
    if (last && days.indexOf(day) === days.indexOf(last.at(-1) as Day) + 1) last.push(day);
    else runs.push([day]);
  }
  const said = (day: Day | undefined): string => (day ? words[day] : '');
  return runs.map((run) => (run.length >= 3 ? `${said(run[0])} ${words.to} ${said(run.at(-1))}` : run.map(said).join(', '))).join(', ');
}

/** The name a profile link gets: the site it is on. `https://www.instagram.com/x` is "Instagram". */
export function profileName(address: string): string {
  const host = new URL(address).hostname.replace(/^www\./, '');
  const known: Record<string, string> = {
    'instagram.com': 'Instagram', 'facebook.com': 'Facebook', 'x.com': 'X', 'twitter.com': 'X', 'linkedin.com': 'LinkedIn',
    'youtube.com': 'YouTube', 'tiktok.com': 'TikTok', 'github.com': 'GitHub', 'threads.net': 'Threads', 'bsky.app': 'Bluesky',
    'pinterest.com': 'Pinterest', 'yelp.com': 'Yelp', 'tripadvisor.com': 'Tripadvisor',
  };
  return known[host] ?? host;
}

/** A path without its last slash, so `/about` and `/about/` are the same page. */
const bare = (path: string): string => (path === '/' ? path : path.replace(/\/$/, ''));

/**
 * The `aria-current` value of a menu link: `page` on the page it leads to, `true` on a page
 * deeper in its section (`/docs/` on `/docs/blocks/`), and nothing anywhere else. The home link
 * is marked on the home page only.
 */
export function isCurrent(href: string, path: string): 'page' | 'true' | undefined {
  const link = bare(href);
  const here = bare(path);
  if (link === here) return 'page';
  return link !== '/' && here.startsWith(`${link}/`) ? 'true' : undefined;
}

/**
 * Whether a page draws a link beside each section's heading. A page with a list of its sections is one
 * people send a part of to each other, so an article and a docs page have them. A landing page and a
 * plain page don't: a mark beside every heading is noise there. A page can say otherwise in its metadata,
 * and the site can take them off every page.
 */
export function hasSectionLinks(site: { sectionLinks: boolean }, page: { sectionLinks?: boolean | undefined; shape?: string | undefined }): boolean {
  return site.sectionLinks && (page.sectionLinks ?? (page.shape === 'article' || page.shape === 'docs'));
}

/** Whether a page, as written, has a fenced code block: three or more backticks or tildes at the start of a line, or of a line of a quote. */
export function hasCodeBlock(written: string): boolean {
  return /^(?:[ \t]*>)*[ \t]*(`{3,}|~{3,})/m.test(written);
}
