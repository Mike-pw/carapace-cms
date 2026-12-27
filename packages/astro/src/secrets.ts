/**
 * Keys in a service's own fixed format. One list, read by the hook that runs
 * after an edit and by the check, so they can't disagree.
 *
 * A match is wrong nearly never: each pattern is the service's published
 * format, measured in step L0 over two sites and 39 pull requests with no
 * false alarm. Nothing here ever returns the key itself, only its kind and
 * its line, because a check's log on a public repository is public.
 */
export interface FoundKey {
  /** What kind of key it is, in plain words: "a GitHub token". */
  kind: string;
  /** The line it is on, counted from 1. */
  line: number;
}

const KEYS: readonly (readonly [string, RegExp])[] = [
  // GitHub: the prefixes are in its docs, the 36 characters in its 2021 post. ghs_ changes shape in 2026, so no length.
  ['a GitHub token', /\b(?:ghp|gho|ghu|ghr)_[A-Za-z0-9]{36}\b/g],
  ['a GitHub token', /\bghs_[A-Za-z0-9_.-]{36,}/g],
  ['a GitHub token', /\bgithub_pat_[A-Za-z0-9_]{36,}\b/g],
  // Stripe publishes the prefixes and no length. Its own placeholders (sk_live_...) are shorter than 10.
  ['a Stripe live key', /\b(?:sk|rk)_(?:org_)?live_[A-Za-z0-9]{10,}\b/g],
  ['a Stripe webhook secret', /\bwhsec_[A-Za-z0-9]{24,}\b/g],
  // AWS: AKIA is a long-term key, ASIA a temporary one.
  ['an AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  // Cloudflare, since 2026-04-14: a prefix, 40 characters and a checksum.
  ['a Cloudflare token', /\bcf(?:k|ut|at|oat|ast)_[A-Za-z0-9]{40,}\b/g],
  [
    'a Slack token',
    /\b(?:xoxe\.)?xox[bp]-[0-9]+-[0-9]+-[0-9A-Za-z-]{6,}\b|\bxoxe-\d-[A-Za-z0-9]{20,}\b|\bxwfp-[A-Za-z0-9-]{20,}\b|\b(?:xoxe\.)?xapp-\d-[A-Z0-9]+-\d+-[A-Za-z0-9]{20,}\b/g,
  ],
  ['a Slack webhook address', /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{20,}/g],
];

/** A private key is its header and a body. A header alone is what a how-to page prints. */
const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g;

/** Keys the services print in their own docs. A site that teaches people to use one shows these, so they pass. */
const EXAMPLES: readonly RegExp[] = [
  /^A[KS]IA[A-Z0-9]{9}EXAMPLE$/,
  /^xoxp-111-222-333-d6bc76/,
  /^https:\/\/hooks\.slack\.com\/services\/T0{8}\/B0{8}\/X{24}$/,
];

/** Every key in a known format in a text, by kind and line. Never the key. */
export function findKeys(text: string): FoundKey[] {
  const found: FoundKey[] = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const [kind, pattern] of KEYS) {
      for (const match of line.matchAll(pattern)) {
        if (!EXAMPLES.some((example) => example.test(match[0]))) found.push({ kind, line: index + 1 });
      }
    }
    for (const match of line.matchAll(PRIVATE_KEY)) {
      const after = (line.slice((match.index ?? 0) + match[0].length) + (lines[index + 1] ?? '') + (lines[index + 2] ?? '')).replace(/\\[nr]|\s/g, '');
      if (/^(?:[A-Za-z-]+:[^A-Z]*)*[A-Za-z0-9+/=]{60,}/.test(after)) found.push({ kind: 'a private key', line: index + 1 });
    }
  });
  // One line for each kind on each line: two patterns can match the same key.
  return found.filter((key, index) => found.findIndex((other) => other.kind === key.kind && other.line === key.line) === index);
}

/** What to do about a key, for an agent. The same words in the hook and in the check. */
export const keyAdvice =
  'A key in the repository can be read by everyone who can see it, and by every build. Take it out before you commit. ' +
  'It belongs in a build secret at the host, set in the host’s dashboard by the site’s owner. ' +
  'If it was ever committed or pushed, taking the line out is not enough: the owner has to replace the key at the service.';
