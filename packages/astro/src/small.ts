/**
 * The small helpers many files need. This file imports nothing, so any file of the package can read it.
 * The registry and the scripts a page loads are the two that don't: each of those stands alone.
 */

/** True for `{ ... }`: not a list, and not `null`. */
export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** True for text that holds more than spaces. */
export const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** `1 page`, `2 pages`, `2 addresses`. The word is given in the singular. */
export const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`;

/** A name or an address as code in Markdown. A backtick inside it would end the code early, so it becomes `'`. */
export const quoted = (text: string): string => `\`${text.replaceAll('`', "'")}\``;

/** The types a field of a collection, or a metadata field of a plugin, can have. */
export const valueTypes: readonly string[] = ['string', 'number', 'boolean', 'date', 'url'];

/** Text from a built page as a person reads it: the five entities a page writes are read, and a run of spaces is one. */
export const plain = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
