import path from 'node:path';
import { repoFiles } from './files.js';
import { ignoredByGit, textOf } from './keys.js';
import type { Problem } from './page.js';

/**
 * Out of place (step L5, point 5): what a website's repository has no reason to hold, and what a page has
 * no reason to ask for. Each at the strength step L0 point 9 allowed, A program, an archive and a direction mark in code are
 * refused (Mike, 2026-12-29). The rest are warnings, since each can be what was meant.
 */

const warn = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'warn', file, line, message, fix });
/** A finding that is wrong nearly every time it matches, so the change is refused (agreed by Mike on 2026-12-29). */
const refuse = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'error', file, line, message, fix });

/** A program or an archive, by its name. Nobody can read one in a pull request. */
const PROGRAM_OR_ARCHIVE = /\.(exe|msi|dmg|pkg|app|apk|ipa|deb|rpm|jar|war|dll|so|dylib|bin|iso|img|scr|com|bat|cmd|ps1|vbs|zip|tar|gz|tgz|bz2|xz|7z|rar)$/i;

/** The nine characters of CVE-2021-42574, "Trojan Source": they make code read differently from how it runs. */
const DIRECTION_MARKS = /[\u202A-\u202E\u2066-\u2069]/;

/** Words, where Arabic and Hebrew text can use the marks. Every other text file is code. */
const WORDS = /\.(md|mdoc|mdx|txt|html|htm|json)$/i;

/** Files that are long on one line by nature: a lockfile, a source map, a drawing. */
const LONG_BY_NATURE = /\.(map|svg)$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i;

export const longestLine = 5000;

const markName = (mark: string): string => `U+${(mark.codePointAt(0) ?? 0).toString(16).toUpperCase()}`;

/** One file's text: the direction marks and a line no person could read. */
export function textProblems(file: string, text: string): Problem[] {
  const found: Problem[] = [];
  const words = WORDS.test(file);
  let long = false;
  text.split('\n').forEach((line, index) => {
    const mark = DIRECTION_MARKS.exec(line);
    if (mark) {
      found.push(
        words
          ? warn(
              file,
              index + 1,
              `This line holds a character that changes the direction text is drawn in (${markName(mark[0])}).`,
              'Arabic and Hebrew text can need one. If nothing here is in such a language, delete it: the line doesn’t read the way it is written.',
            )
          : refuse(
              file,
              index + 1,
              `This line of code holds a character that changes the direction text is drawn in (${markName(mark[0])}), so the code reads differently from how it runs.`,
              'Delete the character. Code never needs one. Then read the line again, since what it does may not be what it showed.',
            ),
      );
    }
    if (!long && line.length > longestLine && !LONG_BY_NATURE.test(file)) {
      long = true;
      found.push(
        warn(
          file,
          index + 1,
          `This line is ${line.length.toLocaleString('en')} characters long. Nobody can read it in a pull request.`,
          'If a tool made the file, leave the made file out of the repository and keep what it was made from. If a person wrote it, break the line up.',
        ),
      );
    }
  });
  return found;
}

/** Before the build: every file of the site that could reach a pull request. */
export function placeProblems(root: string): Problem[] {
  const all = repoFiles(root)
    .filter(({ link }) => !link)
    .map(({ file }) => file);
  const ignored = ignoredByGit(root, all);
  return all
    .filter((file) => !ignored.has(file))
    .flatMap((file) => {
      if (PROGRAM_OR_ARCHIVE.test(file)) {
        return [
          refuse(
            file,
            1,
            'This is a program or an archive. A check can’t read what is inside it, and neither can a person looking at the change.',
            'Take it out of the repository. If visitors are meant to download it, keep it at a file host and link to it. If the site needs what is inside, add those files as they are.',
          ),
        ];
      }
      const text = textOf(path.join(root, file));
      return text === undefined ? [] : textProblems(file, text);
    });
}

const PASSWORD_FIELD = /<input\b[^>]*\btype\s*=\s*["']?password\b/i;
const CARD_FIELD = /<(?:input|select)\b[^>]*\b(?:autocomplete\s*=\s*["']?[^"'>]*\bcc-(?:number|csc|exp)|name\s*=\s*["']?(?:card-?number|cc-?number|cvv|cvc)\b)/i;

/** After the build: a page that asks a visitor for a password or a card number. A site with no server has nowhere to keep either. */
export function askProblems(pages: readonly { html: string; file: string }[]): Problem[] {
  return pages.flatMap(({ html, file }) => {
    const lineOf = (at: number): number => html.slice(0, at).split('\n').length;
    const password = PASSWORD_FIELD.exec(html);
    const card = CARD_FIELD.exec(html);
    return [
      ...(password
        ? [warn(file, lineOf(password.index), 'This page asks the visitor for a password.', 'A Carapace site has no accounts, so nothing here should need one. If a service the site uses signs people in, link to its own sign-in page. Tell the owner the page asks for it.')]
        : []),
      ...(card
        ? [warn(file, lineOf(card.index), 'This page asks the visitor for a card number.', 'Take the field out, and send the visitor to the payment service’s own page with a link or a button. A card number typed into this site goes wherever the form sends it.')]
        : []),
    ];
  });
}
