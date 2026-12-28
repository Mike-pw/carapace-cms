import { describe, expect, test } from 'vitest';
import { a11yProblems } from '../src/check/a11y.js';

const page = (body: string, html = '<html lang="en">'): string => `<!doctype html>\n${html}<head><title>T</title></head><body>\n<main><h1>Top</h1>\n${body}\n</main></body></html>`;
const found = (body: string, html?: string) => a11yProblems(page(body, html), 'about/index.html');
const one = (body: string, html?: string) => {
  const all = found(body, html);
  expect(all, JSON.stringify(all)).toHaveLength(1);
  return all[0]!;
};

describe('a page with nothing wrong', () => {
  test('says nothing', () => {
    expect(
      found(`<h2 id="a">A<a class="heading-link" href="#a" aria-label="Link to this section"></a></h2><h3>B</h3><h2>C</h2>
<img src="a.png" alt="A red bike"><img src="b.png" alt="">
<a href="/prices/">See our prices</a><a href="/"><img src="logo.png" alt="Home"></a>
<form><label for="n">Name</label><input id="n" name="n"><label>Email <input name="e" type="email"></label><input type="hidden" name="k"><input type="submit" value="Send"><button>Send</button></form>
<button aria-label="Menu"><svg aria-hidden="true"></svg></button>`),
    ).toEqual([]);
  });
});

describe('what is certainly wrong is an error, with its file, line and fix', () => {
  test('a picture with no alt text', () => {
    expect(one('<img src="a.png">')).toEqual({
      level: 'error',
      file: 'about/index.html',
      line: 4,
      message: '<img src="a.png"> This picture has no alt text, so a person who can’t see it gets nothing.',
      fix: 'Say what the picture shows: ![A red bike against a wall](./bike.jpg). A picture that is only decoration gets alt="" in a component.',
    });
  });

  test.each([
    ['an input', '<input name="a">'],
    ['a select', '<select name="a"><option>1</option></select>'],
    ['a text area', '<textarea name="a"></textarea>'],
    ['a label that points at another field', '<label for="other">Name</label><input id="n" name="a">'],
  ])('a field with no label: %s', (_, body) => {
    const problem = one(body);
    expect(problem.level).toBe('error');
    expect(problem.message).toContain('This field has no label');
    expect(problem.fix).toContain('<label for="...">');
  });

  test.each([
    ['empty', '<a href="/x"></a>'],
    ['a picture with no alt text inside', '<a href="/x"><img src="a.png" alt=""></a>'],
    ['only a hidden icon', '<a href="/x"><svg aria-hidden="true"></svg></a>'],
  ])('a link with no words: %s', (_, body) => {
    const problem = one(body);
    expect(problem.level).toBe('error');
    expect(problem.message).toContain('This link has no words');
  });

  test('a button with no words', () => {
    expect(one('<button><svg aria-hidden="true"></svg></button>')).toMatchObject({ level: 'error', line: 4, message: expect.stringContaining('This button has no words') });
  });

  test('a page with no language', () => {
    const problem = one('<p>Hello</p>', '<html>');
    expect(problem).toMatchObject({ level: 'error', line: 2, fix: expect.stringContaining('"lang": "en"') });
    expect(problem.message).toContain('doesn’t say which language');
  });

  test('the same id twice, on the second one', () => {
    const problem = one('<p id="same">a</p>\n<p id="same">b</p>');
    expect(problem).toMatchObject({ level: 'error', line: 5 });
    expect(problem.message).toContain("The id 'same' is on the page twice");
  });

  test('a second main', () => {
    const all = a11yProblems('<html lang="en"><body><main><h1>A</h1></main>\n<main>B</main></body></html>', 'index.html');
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ level: 'error', line: 2, message: expect.stringContaining('a second <main>') });
  });
});

describe('what takes a judgement is a warning', () => {
  test('a heading level skipped', () => {
    const problem = one('<h3>Deep</h3>');
    expect(problem).toMatchObject({ level: 'warn', line: 4 });
    expect(problem.message).toContain('level 3 straight after level 1');
    expect(problem.fix).toContain('Make it level 2 (##)');
  });

  test('going back up any number of levels is fine', () => {
    expect(found('<h2>A</h2><h3>B</h3><h4>C</h4><h2>D</h2>')).toEqual([]);
  });

  test('a second top heading, and a page with none', () => {
    expect(one('<h1>Again</h1>')).toMatchObject({ level: 'warn', message: expect.stringContaining('a second top heading') });
    const none = a11yProblems('<html lang="en"><body><main><p>Hello</p></main></body></html>', 'index.html');
    expect(none).toHaveLength(1);
    expect(none[0]).toMatchObject({ level: 'warn', line: 1, message: 'The page has no top heading, so nothing says what the page is.' });
  });

  test.each(['click here', 'Click here.', 'here', 'Read more', 'More →'])('link words that say nothing: %s', (text) => {
    const problem = one(`<p>For prices, <a href="/prices/">${text}</a></p>`);
    expect(problem.level).toBe('warn');
    expect(problem.fix).toContain('[See our prices](/prices/)');
  });

  test('link words that say where it goes are fine', () => {
    expect(found('<a href="/prices/">Read more about our prices</a>')).toEqual([]);
  });
});

describe('what nobody meets is left alone', () => {
  test('a hidden part of the page', () => {
    expect(found('<div hidden><img src="a.png"><a href="/x"></a><input name="a"></div><div aria-hidden="true"><h4>Deep</h4></div>')).toEqual([]);
  });
});
