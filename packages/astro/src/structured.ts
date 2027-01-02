/**
 * Structured data: what a page is, in the form search engines and AI tools
 * read (JSON-LD, schema.org). The build writes it from the same fields that
 * draw the page, so it can't say something the page doesn't.
 */

import Markdoc, { type Node } from '@markdoc/markdoc';
import type { Business, Day } from './site.js';

export interface Crumb {
  name: string;
  /** The page's address on the site, such as `/guides/`. */
  path: string;
}

/**
 * The way from the home page down to a page: the home page, each folder above
 * the page that has a page of its own, then the page. `pages` is every page of
 * the site by its id (`guides/index` or `guides/setup`), and `home` is the
 * name the first step gets.
 */
export function crumbs(id: string, pages: readonly { id: string; title: string }[], home: string): Crumb[] {
  const slug = (page: string): string => (page === 'index' ? '' : page.replace(/\/index$/, ''));
  const titles = new Map(pages.map((page) => [slug(page.id), page.title]));
  const parts = slug(id).split('/').filter(Boolean);
  const steps: Crumb[] = [{ name: home, path: '/' }];
  parts.forEach((_, index) => {
    const here = parts.slice(0, index + 1).join('/');
    const title = titles.get(here);
    if (title !== undefined) steps.push({ name: title, path: `/${here}/` });
  });
  return steps;
}

export interface PageFacts {
  /** The site's home address, ending in a slash, such as `https://example.com/`. */
  site: string;
  /** The site's name, or an empty string. */
  name: string;
  title: string;
  description: string;
  /** The page's own whole address. */
  url: string;
  /** The way down to the page, from `crumbs`. One step means the home page. */
  crumbs: readonly Crumb[];
  /** The business's details from `content/site.json`, on the page that describes the business. */
  business?: Business;
  /** The kind of business, on a page that isn't the one that describes it, so an offer can point at it. */
  businessType?: string;
  /** The page's `date` and `updated`. */
  published?: Date;
  updated?: Date;
  /** True on a page whose `shape` is `article`. With a `date` it is written as an article. */
  article?: boolean;
  /** What the page's blocks say, from `blockFacts`. */
  blocks?: BlockFacts;
  /** The site's `currency`, for a price that shows a sign and no code. */
  currency?: string;
}

export interface Question {
  question: string;
  answer: string;
}

export interface Plan {
  name: string;
  /** The price as the page shows it, such as "$60". */
  price: string;
  per?: string;
  href?: string;
  /** What the plan includes, as plain text. */
  holds: string;
}

export interface BlockFacts {
  /** Each `details` block whose summary is a question, with its answer as plain text. */
  questions: Question[];
  /** Each `plan` block. */
  plans: Plan[];
}

/** The words of a part of a page with nothing else: each block on a line of its own. */
function words(node: Node): string {
  if (node.type === 'text' || node.type === 'code') return String(node.attributes.content ?? '');
  if (node.type === 'softbreak' || node.type === 'hardbreak') return ' ';
  const inside = node.children.map(words);
  const lines = node.type === 'inline' || node.type === 'paragraph' || node.type === 'heading' || node.type === 'link' || node.type === 'strong' || node.type === 'em' || node.type === 's';
  return lines ? inside.join('') : inside.filter((line) => line.trim()).join('\n');
}

const tidy = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/**
 * What a page's blocks say that search engines have a name for: the questions
 * a page answers (`details` whose summary ends with a question mark) and the
 * plans it offers. `source` is the page's body.
 */
export function blockFacts(source: string): BlockFacts {
  const facts: BlockFacts = { questions: [], plans: [] };
  const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
  const walk = (node: Node): void => {
    if (node.type === 'tag' && node.tag === 'details') {
      const question = text(node.attributes.summary);
      const answer = tidy(node.children.map(words).join('\n'));
      if (/[?？]$/.test(question) && answer) facts.questions.push({ question, answer });
    }
    if (node.type === 'tag' && node.tag === 'plan') {
      const name = text(node.attributes.name);
      const per = text(node.attributes.per);
      const href = text(node.attributes.href);
      if (name) {
        facts.plans.push({ name, price: text(node.attributes.price), ...(per ? { per } : {}), ...(href ? { href } : {}), holds: tidy(node.children.map(words).join('\n')) });
      }
    }
    node.children.forEach(walk);
  };
  walk(Markdoc.parse(source));
  return facts;
}

/** The signs that mean one kind of money and no other. "$", "¥" and "kr" each mean several, so they need the site's `currency`. */
const signs: Record<string, string> = { '€': 'EUR', '£': 'GBP', '₹': 'INR', '₩': 'KRW', '₪': 'ILS', '₺': 'TRY', '₴': 'UAH', '₫': 'VND', '₱': 'PHP' };

/**
 * A price as a number and the money it is in, when both can be read with no
 * guess: one number, and either a three-letter code ("CAD 60"), a sign that
 * means one kind of money ("€60"), or any other sign with the site's
 * `currency` set. Anything else in the price ("from $60", "$60 to $80",
 * "Free") gives nothing, and the plan is written with no price.
 */
export function priceOf(price: string, currency?: string): { price: string; currency: string } | undefined {
  const found = /\d[\d.,\u00a0 ]*\d|\d/.exec(price);
  if (!found) return undefined;
  const rest = (price.slice(0, found.index) + price.slice(found.index + found[0].length)).trim();
  // A code names the money itself. So does a sign that means one kind. Any other sign, or none, needs the site's.
  const money = /^[A-Z]{3}$/.test(rest) ? rest : (signs[rest] ?? (rest === '' || /^(?:[A-Z]{1,2})?[^\p{L}\p{N}\s]$/u.test(rest) ? currency : undefined));
  if (!money) return undefined;
  // A space groups thousands and nothing else: "1 200,50".
  if (/[\u00a0 ]/.test(found[0]) && !/^\d{1,3}(?:[\u00a0 ]\d{3})+(?:[.,]\d{1,2})?$/.test(found[0])) return undefined;
  const digits = found[0].replace(/[\u00a0 ]/g, '');
  // "60", "60.50" and "60,50": the mark splits the cents.
  const plain = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(digits);
  // "1,200", "1.200", "1,200.50" and "1.200,50": one mark groups the thousands, and the other splits the cents.
  const grouped = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(digits) ?? /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(digits);
  const read = plain ?? grouped;
  if (!read) return undefined;
  const units = (read[1] ?? '').replace(/[.,]/g, '');
  return { price: read[2] ? `${units}.${read[2].padEnd(2, '0')}` : units, currency: money };
}

const dayNames: Record<Day, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

/** The business as schema.org describes one, from the same fields the footer draws. */
function businessNode(site: string, name: string, business: Business): Record<string, unknown> {
  const { type, phone, email, address, hours, profiles } = business;
  return {
    '@type': type ?? 'LocalBusiness',
    '@id': `${site}#business`,
    url: site,
    ...(name ? { name } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(email ? { email } : {}),
    ...(address
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(address.street ? { streetAddress: address.street } : {}),
            ...(address.city ? { addressLocality: address.city } : {}),
            ...(address.region ? { addressRegion: address.region } : {}),
            ...(address.postcode ? { postalCode: address.postcode } : {}),
            ...(address.country ? { addressCountry: address.country } : {}),
          },
        }
      : {}),
    ...(hours?.length
      ? {
          openingHoursSpecification: hours.map((entry) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: entry.days.map((day) => dayNames[day]),
            opens: entry.opens,
            closes: entry.closes,
            ...(entry.from !== undefined && entry.until !== undefined ? { validFrom: entry.from, validThrough: entry.until } : {}),
          })),
        }
      : {}),
    ...(profiles?.length ? { sameAs: [...profiles] } : {}),
  };
}

/** A day as search engines read one: `2026-07-10`. */
const day = (date: Date): string => date.toISOString().slice(0, 10);

/** One plan as an offer: its name, what it includes, where to take it up, and its price when that can be read. */
function offer(plan: Plan, site: string, url: string, currency?: string): Record<string, unknown> {
  const money = priceOf(plan.price, currency);
  const link = plan.href && /^(?:\/|https?:)/.test(plan.href) ? new URL(plan.href.replace(/^\/(?!\/)/, ''), plan.href.startsWith('/') ? site : url).href : undefined;
  return {
    '@type': 'Offer',
    name: plan.name,
    ...(plan.holds ? { description: plan.holds } : {}),
    ...(link ? { url: link } : {}),
    ...(money && plan.per
      ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: money.price, priceCurrency: money.currency, unitText: plan.per } }
      : money
        ? { price: money.price, priceCurrency: money.currency }
        : {}),
  };
}

/**
 * One graph for a page: the site, the page as part of it, and the way down to
 * the page when it isn't the home page. A page that answers two questions or
 * more is also an `FAQPage`, an article with a date is an `Article`, and each
 * plan is an offer the business makes.
 */
export function structuredData({ site, name, title, description, url, crumbs: steps, business, businessType, published, updated, article, blocks, currency }: PageFacts): Record<string, unknown> {
  const website = `${site}#website`;
  const questions = blocks && blocks.questions.length > 1 ? blocks.questions : [];
  const dates = { ...(published ? { datePublished: day(published) } : {}), ...(updated ? { dateModified: day(updated) } : {}) };
  const graph: Record<string, unknown>[] = [
    { '@type': 'WebSite', '@id': website, url: site, ...(name ? { name } : {}) },
    {
      '@type': questions.length ? ['WebPage', 'FAQPage'] : 'WebPage',
      '@id': url,
      url,
      name: title,
      description,
      isPartOf: { '@id': website },
      ...dates,
      ...(questions.length
        ? { mainEntity: questions.map(({ question, answer }) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })) }
        : {}),
    },
  ];
  if (article && published) {
    graph.push({ '@type': 'Article', '@id': `${url}#article`, headline: title, description, ...dates, mainEntityOfPage: { '@id': url }, isPartOf: { '@id': website } });
  }
  const offers = (blocks?.plans ?? []).map((plan) => offer(plan, site, url, currency));
  if (business) graph.push({ ...businessNode(site, name, business), ...(offers.length ? { makesOffer: offers } : {}) });
  // On any other page the offers point at the business by its id, which the home page describes.
  else if (offers.length) graph.push({ '@type': businessType ?? 'Organization', '@id': `${site}#business`, ...(name ? { name } : {}), makesOffer: offers });
  if (steps.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: steps.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: step.name,
        item: new URL(step.path.slice(1), site).href,
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** The text of a data block. A `<` is written as `\u003c`, so nothing in it can close the block. */
export const dataBlock = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');
