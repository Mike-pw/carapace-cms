import { describe, expect, test } from 'vitest';
import { count, isObject, isText, plain, quoted } from '../src/small.js';

describe('the small helpers', () => {
  test('a count says one thing or many, and a word that ends in s takes es', () => {
    expect(count(1, 'page')).toBe('1 page');
    expect(count(0, 'page')).toBe('0 pages');
    expect(count(1, 'address')).toBe('1 address');
    expect(count(2, 'address')).toBe('2 addresses');
  });

  test('an object is not a list and not null', () => {
    expect(isObject({})).toBe(true);
    expect(isObject([])).toBe(false);
    expect(isObject(null)).toBe(false);
    expect(isObject('a')).toBe(false);
  });

  test('text is more than spaces', () => {
    expect(isText('a')).toBe(true);
    expect(isText('  ')).toBe(false);
    expect(isText(1)).toBe(false);
  });

  test('a backtick inside a quoted name cannot end the code early', () => {
    expect(quoted('/a`b/')).toBe("`/a'b/`");
  });

  test('plain text reads the entities a page writes, the ampersand last', () => {
    expect(plain(' Fish &amp;  chips &lt;3 &quot;now&quot; it&#39;s &amp;lt; ')).toBe('Fish & chips <3 "now" it\'s &lt;');
  });
});
