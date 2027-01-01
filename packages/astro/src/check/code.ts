import { readFileSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import path from 'node:path';
import { repoFiles } from './files.js';
import { ignoredByGit, textOf } from './keys.js';
import type { Problem } from './page.js';

/**
 * A scan of code that runs while the site is built (step L6). A layout or a block can run code during
 * the build, where the host's secrets are. This reads each code file in `src/`, `plugins/` and
 * `behaviours/` before the build and names what the code can reach: the environment, the network, the
 * file system, another program, code made from text, an import whose address is worked out as it runs,
 * and a package the site doesn't list.
 *
 * What this is: it catches a mistake and a plain attempt. It does not catch code written to hide what
 * it does, and a file it says nothing about is not proven harmless. It parses the code and never
 * searches its text, with the parser the site's own Astro brings, so it adds no package.
 */

export type ReachKind = 'env' | 'network' | 'files' | 'program' | 'eval' | 'import' | 'package';

export interface Reach {
  kind: ReachKind;
  /** The line in the file, counted from 1. */
  line: number;
  /** What was written, in a few characters: `process.env`, `fetch`, `node:fs`, the package's name. */
  what: string;
}

/** The two things the scan borrows from the site's Astro: a parser, and the compiler that turns an `.astro` file into code. */
export interface CodeTools {
  parse: (file: string, code: string) => unknown;
  fromAstro: (source: string, file: string) => string;
}

/** The parser and the compiler from the site's own install. Undefined when the site has no Astro to borrow them from. */
export function codeTools(root: string): CodeTools | undefined {
  try {
    const astro = createRequire(createRequire(path.join(root, 'package.json')).resolve('astro/package.json'));
    const vite = astro('vite') as { parseSync: (file: string, code: string) => { program: unknown; errors?: { severity?: string; message?: string }[] } };
    const compiler = astro('@astrojs/compiler-rs') as { transform: (source: string, options: { filename: string }) => { code: string } };
    return {
      parse: (file, code) => {
        const { program, errors = [] } = vite.parseSync(file, code);
        // The parser carries on past a mistake. A file it couldn't read whole is not one to say nothing about.
        const [wrong] = errors.filter(({ severity }) => severity === undefined || /error/i.test(severity));
        if (wrong) throw new Error(wrong.message ?? 'The code does not parse.');
        return program;
      },
      fromAstro: (source, file) => compiler.transform(source, { filename: file }).code,
    };
  } catch {
    return undefined;
  }
}

interface Node {
  type: string;
  start?: number;
  [key: string]: unknown;
}
const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';
const named = (node: unknown, name: string): boolean => isNode(node) && node.type === 'Identifier' && node.name === name;
/** The text of an address written plainly: a string, or a template with nothing worked out inside it. */
function plain(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && Array.isArray(node.expressions) && node.expressions.length === 0) {
    const [quasi] = node.quasis as { value?: { cooked?: string } }[];
    return quasi?.value?.cooked;
  }
  return undefined;
}

const builtin = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const modules: Readonly<Record<string, ReachKind>> = Object.fromEntries(
  (
    [
      ['files', ['fs', 'fs/promises']],
      ['program', ['child_process', 'cluster']],
      ['network', ['http', 'https', 'http2', 'net', 'dgram', 'tls', 'dns', 'dns/promises']],
      ['eval', ['vm']],
    ] as const
  ).flatMap(([kind, names]) => names.flatMap((name) => [[name, kind], [`node:${name}`, kind]])),
);

/** The package an import names: `@scope/name` or `name`, without the path inside it. Nothing for a file of the site or a virtual module. */
function packageOf(specifier: string): string | undefined {
  if (/^(\.|\/|#|~\/|@\/|[a-z][a-z0-9+.-]*:)/i.test(specifier)) return undefined;
  const [first = '', second = ''] = specifier.split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
}

/**
 * What one file's code can reach. `listed` holds the packages the site lists in `package.json`. An
 * `.astro` file is read as the code the build makes of it, so what its template works out counts too,
 * and a `<script>` for the browser does not: that one is held by the page's policy.
 */
export function codeReach(file: string, source: string, tools: CodeTools, listed?: ReadonlySet<string>): Reach[] {
  const astro = file.endsWith('.astro');
  const code = astro ? tools.fromAstro(source, file) : source;
  const program = tools.parse(astro ? `${file}.ts` : file, code);
  const found: Reach[] = [];
  let from = 0;
  /** The line a piece of code is on. In an `.astro` file the build's code has other lines, so the piece is looked for in the source, in order. */
  const lineOf = (node: Node, written: string): number => {
    if (!astro) return code.slice(0, node.start ?? 0).split('\n').length;
    const at = source.indexOf(written, from);
    const where = at === -1 ? source.indexOf(written) : at;
    if (at !== -1) from = at + written.length;
    return where === -1 ? 1 : source.slice(0, where).split('\n').length;
  };
  const say = (kind: ReachKind, node: Node, what: string, written = what): void => void found.push({ kind, line: lineOf(node, written), what });

  const imported = (node: Node, specifier: string): void => {
    // The compiler's own imports, in the code it makes of an `.astro` file.
    if (astro && /^astro(\/|$)/.test(specifier)) return;
    const kind = modules[specifier];
    if (kind) return say(kind, node, specifier);
    if (builtin.has(specifier)) return;
    const name = packageOf(specifier);
    if (name !== undefined && listed && !listed.has(name)) say('package', node, name, specifier);
  };

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isNode(node)) return;
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ExportNamedDeclaration': {
        const specifier = plain(node.source);
        // `import type` brings no code.
        if (specifier !== undefined && node.importKind !== 'type' && node.exportKind !== 'type') imported(node, specifier);
        break;
      }
      case 'ImportExpression': {
        const specifier = plain(node.source);
        if (specifier === undefined) say('import', node, 'import()', 'import(');
        else imported(node, specifier);
        break;
      }
      case 'MemberExpression': {
        const property = node.computed ? plain(node.property) : isNode(node.property) ? (node.property.name as string | undefined) : undefined;
        if (property === 'env' && named(node.object, 'process')) say('env', node, 'process.env');
        if (property === 'env' && isNode(node.object) && node.object.type === 'MetaProperty') say('env', node, 'import.meta.env');
        break;
      }
      case 'CallExpression':
      case 'NewExpression': {
        const { callee } = node;
        const [first] = (node.arguments as unknown[] | undefined) ?? [];
        if (named(callee, 'fetch')) say('network', node, 'fetch', 'fetch(');
        else if (node.type === 'NewExpression' && isNode(callee) && ['XMLHttpRequest', 'WebSocket', 'EventSource'].includes(String(callee.name))) say('network', node, String(callee.name));
        else if (named(callee, 'eval')) say('eval', node, 'eval', 'eval(');
        else if (named(callee, 'Function')) say('eval', node, 'new Function', 'Function(');
        else if (named(callee, 'require')) {
          const specifier = plain(first);
          if (specifier === undefined) say('import', node, 'require()', 'require(');
          else imported(node, specifier);
        }
        break;
      }
      default:
    }
    for (const [key, value] of Object.entries(node)) if (key !== 'type' && typeof value === 'object' && value !== null) walk(value);
  };
  walk(program);
  // One line for each thing on each line: `process.env.A + process.env.B` is said once.
  return found
    .filter((each, index) => found.findIndex((other) => other.kind === each.kind && other.line === each.line && other.what === each.what) === index)
    .sort((a, b) => a.line - b.line);
}

/** The words for each kind: what the code does, in the owner's words, and what to do. */
const words: Readonly<Record<ReachKind, { does: string; reach: string; fix: string }>> = {
  env: {
    does: 'reads the build’s environment',
    reach: 'can read the secrets the host gives the build',
    fix: 'A site’s pages need no secret. Take it out, or tell the person which value it reads and why.',
  },
  network: {
    does: 'calls the network',
    reach: 'can send and fetch from another site',
    fix: 'Keep what the page needs in a file in the repository. If the page must load from a service, tell the person which one and why.',
  },
  files: {
    does: 'reads or writes files',
    reach: 'can read and write files on the machine that builds the site',
    fix: 'Read the site’s content through Carapace’s collections. If it has to read a file, tell the person which one and why.',
  },
  program: {
    does: 'starts another program',
    reach: 'can run any program on the machine that builds the site',
    fix: 'Take it out. A site’s build has no reason to start a program.',
  },
  eval: {
    does: 'runs code made from text',
    reach: 'runs code that no check can read',
    fix: 'Write the code out as code, so it can be read.',
  },
  import: {
    does: 'loads code from an address it works out as it runs',
    reach: 'can load code that no check can read',
    fix: 'Write the address as plain text, such as import("./charts.js").',
  },
  package: {
    does: 'uses a package the site doesn’t list',
    reach: 'runs code from a package that isn’t in package.json',
    fix: 'Add the package to package.json and commit the lockfile, in a pull request of its own, or do without it.',
  },
};

const CODE = /\.(astro|ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
const folders = ['src/', 'plugins/', 'behaviours/'];
/** A code file the scan reads: in one of the three folders, and not a file of types alone. */
export const scanned = (file: string): boolean => folders.some((folder) => file.startsWith(folder)) && CODE.test(file) && !file.endsWith('.d.ts');

/** The packages a site lists, of every kind. Nothing when the folder has no `package.json` to go by, and then no package is called unlisted. */
function listedIn(root: string): Set<string> | undefined {
  try {
    const json = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    return new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((key) => Object.keys(json[key] ?? {})));
  } catch {
    return undefined;
  }
}

/** What each code file of the site can reach, by file. A file that can't be parsed is in `unread`. */
export function siteReach(root: string, only?: readonly string[], tools: CodeTools | null | undefined = codeTools(root)): { reach: Map<string, Reach[]>; unread: string[]; tools: boolean } {
  const reach = new Map<string, Reach[]>();
  const unread: string[] = [];
  if (!tools) return { reach, unread, tools: false };
  const all = (only ?? repoFiles(root).filter(({ link }) => !link).map(({ file }) => file)).filter(scanned);
  const ignored = only ? new Set<string>() : ignoredByGit(root, all);
  const listed = listedIn(root);
  for (const file of all) {
    if (ignored.has(file)) continue;
    const source = textOf(path.join(root, file));
    if (source === undefined) continue;
    try {
      const found = codeReach(file, source, tools, listed);
      if (found.length > 0) reach.set(file, found);
    } catch {
      unread.push(file);
    }
  }
  return { reach, unread, tools: true };
}

/**
 * The scan as the check says it: one warning for each thing on each line. New, so each is a warning (HANDOFF, "Releases").
 * `borrowed` is for a test: its own parser, or `null` for a site with none.
 */
export function codeProblems(root: string, borrowed?: CodeTools | null): Problem[] {
  const { reach, unread, tools } = siteReach(root, undefined, borrowed === null ? null : (borrowed ?? codeTools(root)));
  if (!tools) {
    // Said once, and only when there is code to read: a site with pages alone has nothing to scan.
    const [first] = repoFiles(root).filter(({ file, link }) => !link && scanned(file));
    return first
      ? [{ level: 'warn', file: first.file, line: 1, message: 'The site’s code wasn’t read for what it can reach, because Astro isn’t installed here.', fix: 'Install the site’s packages (npm install), then run the check again.' }]
      : [];
  }
  return [
    ...[...reach].flatMap(([file, found]) =>
      found.map(({ kind, line, what }): Problem => ({ level: 'warn', file, line, message: `This code ${words[kind].does} (${what}), and it runs while the site is built.`, fix: words[kind].fix })),
    ),
    ...unread.map((file): Problem => ({ level: 'warn', file, line: 1, message: 'This code couldn’t be read, so nothing is known about what it reaches.', fix: 'Fix what stops it parsing. The build says where.' })),
  ];
}

/** For the statement: what the code files a change touches can reach, a line for each file, in the owner's words. */
export function reachLines(root: string, changed: readonly string[], borrowed?: CodeTools): string[] {
  const { reach, unread } = siteReach(root, changed.filter(scanned), borrowed ?? codeTools(root));
  const quoted = (file: string): string => `\`${file.replaceAll('`', "'")}\``;
  return [
    ...[...reach].map(([file, found]) => {
      const kinds = [...new Set(found.map(({ kind }) => kind))];
      return `- ${quoted(file)} ${kinds.map((kind) => words[kind].reach).join(', and ')}.`;
    }),
    ...unread.map((file) => `- ${quoted(file)} couldn’t be read, so nothing is known about what it reaches.`),
  ];
}
