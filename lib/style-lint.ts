/**
 * Warn-only writing-style lint (spec §10 item 11) — "quality is a linter,
 * safety is a compiler; the allowlist stays the only hard gate"
 * (lib/content-validation.ts). This never throws and never blocks a
 * create/edit; it only adds a `warnings` field to the tool response for the
 * calling agent to see and, at its own discretion, act on.
 *
 * Plain regex tag-stripping, not jsdom — this needs to stay callable from
 * workers/mcp-remote/tools.ts (a real Worker bundle), same "no DOM
 * dependency reachable from a Worker" constraint that shaped
 * lib/sanitize.ts's move to sanitize-html and site/toc.ts's isolation.
 * Approximate text extraction is fine here: a false positive inside a
 * <pre><code> block just means an occasional over-eager warning, never a
 * broken build or a rejected write.
 */

const BANNED_PHRASES: string[] = [
  'delve into',
  "it's important to note that",
  'in today\'s fast-paced world',
  'in today\'s digital age',
  'unlock the power of',
  'unleash the power of',
  'harness the power of',
  'game-changer',
  'game changing',
  'revolutionize',
  'cutting-edge',
  'state-of-the-art',
  'seamless integration',
  'seamlessly integrate',
  'robust solution',
  'leverage synergies',
  'paradigm shift',
  'best-in-class',
  'supercharge',
  'take it to the next level',
  'at the end of the day',
  'moving forward',
  'needless to say',
  'it goes without saying',
  'boasts an impressive',
  'a testament to',
  'plays a pivotal role',
  'ever-evolving landscape',
  'navigate the complexities',
  'look no further',
];

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ');
}

/** Returns the distinct banned phrases found in a post's HTML content, in wordlist order — empty when clean. */
export function lintWritingStyle(html: string): string[] {
  const text = stripHtml(html).toLowerCase();
  return BANNED_PHRASES.filter((phrase) => text.includes(phrase));
}
