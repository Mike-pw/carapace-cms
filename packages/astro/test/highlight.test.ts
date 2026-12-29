import { describe, expect, it } from 'vitest';
import { highlight, kinds } from '../src/highlight.js';

const text = (lines: ReturnType<typeof highlight>): string => lines.map((line) => line.map((piece) => piece.text).join('')).join('\n');
const kindOf = (lines: ReturnType<typeof highlight>, word: string) => lines.flat().find((piece) => piece.text.includes(word))?.kind;

describe('highlight', () => {
  const samples: [string, string][] = [
    ['markdoc', '# Title\n\n{% card href="/pricing/" tone="accent" span=2 %}\n### Pricing\n\nPlain {% icon name="check" /%} words.\n{% /card %}'],
    ['json', '{\n  "name": "contact",\n  "required": true,\n  "n": 3\n}'],
    ['ts', 'const a: number = 1; // a note\nexport function f(x: string) { return `s${x}`; }'],
    ['js', 'export const blocks = { quiz: { children: \'none\' } };'],
    ['html', '<a class="button" href="/x/">Go</a>'],
    ['css', ':root {\n  --accent: #2f5bd3; /* buttons */\n}'],
    ['bash', 'npm create carapace@latest my-site # a new site'],
    ['astro', '---\nconst { by } = Astro.props;\n---\n<blockquote class="pullquote"><slot /></blockquote>'],
    ['yaml', 'title: Home\ndraft: false'],
    ['md', '## A heading\n\nSome *words*.'],
    ['klingon', 'nuqneH {% not a tag'],
    ['', 'no language\n  at all'],
  ];

  it.each(samples)('gives back %s code exactly as it was written', (language, code) => {
    expect(text(highlight(code, language))).toBe(code);
  });

  it('uses only the kinds the stylesheet has a colour for', () => {
    for (const [language, code] of samples) for (const piece of highlight(code, language).flat()) expect(kinds).toContain(piece.kind);
  });

  it('reads a Markdoc tag: its name, its attributes and their values', () => {
    const lines = highlight('{% card href="/pricing/" span=2 wide=true %}\n## Pricing\n{% /card %}', 'markdoc');
    expect(kindOf(lines, 'card')).toBe('name');
    expect(kindOf(lines, 'href')).toBe('attribute');
    expect(kindOf(lines, '"/pricing/"')).toBe('string');
    expect(kindOf(lines, '2')).toBe('number');
    expect(kindOf(lines, 'true')).toBe('number');
    expect(kindOf(lines, '{%')).toBe('mark');
    expect(kindOf(lines, '## Pricing')).toBe('keyword');
    // The closing tag's name is a name too, after its slash.
    expect(lines[2]?.some((piece) => piece.kind === 'name' && piece.text.trim() === 'card')).toBe(true);
  });

  it('leaves the words of a Markdoc page plain', () => {
    expect(highlight('Plain words, with "quotes" and 2 numbers.', 'markdoc').flat()).toEqual([{ text: 'Plain words, with "quotes" and 2 numbers.', kind: 'plain' }]);
  });

  it('colours the languages a site’s docs show', () => {
    expect(kindOf(highlight('{ "name": "contact" }', 'json'), '"contact"')).toBe('string');
    expect(kindOf(highlight('const a = 1; // a note', 'ts'), 'const')).toBe('keyword');
    expect(kindOf(highlight('const a = 1; // a note', 'ts'), '// a note')).toBe('comment');
    expect(highlight('npm run build', 'bash').flat().some((piece) => piece.kind !== 'plain')).toBe(true);
  });

  it('draws a language it doesn’t know plain, and never fails', () => {
    expect(highlight('a\nb', 'klingon')).toEqual([[{ text: 'a', kind: 'plain' }], [{ text: 'b', kind: 'plain' }]]);
    expect(highlight('', 'json')).toEqual([[]]);
  });

  it('reads a line’s end the same way in every language, however the file wrote it', () => {
    for (const language of ['ts', 'json', 'markdoc', 'klingon']) expect(text(highlight('a\r\nb\rc', language)), language).toBe('a\nb\nc');
  });

  it('doesn’t end a Markdoc tag at a %} inside a quoted value', () => {
    const lines = highlight('{% a b="%}" c="q\\"r %} s" %} tail', 'markdoc');
    expect(kindOf(lines, '"%}"')).toBe('string');
    expect(kindOf(lines, 'c')).toBe('attribute');
    expect(lines.flat().at(-1)).toEqual({ text: ' tail', kind: 'plain' });
  });

  it('knows a language by any case of its name', () => {
    expect(highlight('{ "a": 1 }', 'JSON').flat().some((piece) => piece.kind !== 'plain')).toBe(true);
  });
});
