import { isNewer } from './update-line.js';

/**
 * What a change does to the site's packages, read before anything is installed.
 *
 * The guard can't tell a new package from a new build script in the same
 * file, so `main`'s copy of the check reads `package.json` and the lockfile
 * of the change and compares them with `main`'s own. It refuses what could
 * swap the build's code without anyone seeing, and names the rest on the
 * statement for the owner.
 *
 * It asks npm's registry about the packages the change adds or moves, and
 * nothing else leaves the machine. When npm can't be reached the change is
 * not passed: a check that couldn't look is not a pass.
 */

export interface PackagesInput {
  /** `main`'s package.json and lockfile, as text. Null when `main` has none. */
  mainJson: string | null;
  mainLock: string | null;
  /** The change's own. */
  changeJson: string;
  changeLock: string | null;
  now?: number;
  ask?: typeof fetch;
}

export interface PackagesResult {
  /** Why the change is refused, each with its fix. Empty when it passes. */
  problems: string[];
  /** Lines for the statement: each new package, with what is known about it. */
  lines: string[];
}

interface LockEntry {
  version?: string;
  resolved?: string;
  integrity?: string;
  link?: boolean;
  name?: string;
  hasInstallScript?: boolean;
  dev?: boolean;
}

const registry = 'https://registry.npmjs.org/';
const YOUNGEST_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;
/** These hold the checks and the build. They come from npm, and Carapace never moves back. */
const CORE = ['@carapace-cms/astro', 'astro'];
/** Carapace's and Astro's own releases are taken at any age, or an update would wait two weeks for every fix. */
const ownRelease = (name: string): boolean => name === 'astro' || name.startsWith('@carapace-cms/') || name.startsWith('@astrojs/');

/** The fields of package.json that run code or swap one package for another. */
const GUARDED_FIELDS = ['scripts', 'overrides', 'resolutions', 'workspaces', 'pnpm', 'packageManager'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
/** A version or a range of versions, as npm writes one. Anything with a colon or a slash is an address, not a version. */
const PLAIN_RANGE = /^[0-9A-Za-z.^~<>=*| -]+$/;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, each]) => [key, sorted(each)]))
    : value;

const parse = (text: string | null): Record<string, unknown> | null => {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const dependencies = (json: Record<string, unknown> | null): Map<string, string> => {
  const all = new Map<string, string>();
  for (const field of DEPENDENCY_FIELDS) {
    for (const [name, range] of Object.entries((json?.[field] as Record<string, unknown> | undefined) ?? {})) all.set(name, String(range));
  }
  return all;
};

const entries = (lock: Record<string, unknown> | null): Map<string, LockEntry> =>
  new Map(Object.entries((lock?.packages as Record<string, LockEntry> | undefined) ?? {}).filter(([key]) => key !== ''));

/** The package a lockfile entry is: its own `name` when it has one, else the last part of its path. */
const nameOf = (key: string, entry: LockEntry): string => entry.name ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);

const urlFor = (name: string, version?: string): string => `${registry}${name.replace('/', '%2f')}${version ? `/${version}` : ''}`;

const days = (ms: number): string => {
  const count = Math.floor(ms / DAY);
  if (count < 1) return 'today';
  if (count < 60) return `${count} day${count === 1 ? '' : 's'} ago`;
  if (count < 730) return `${Math.floor(count / 30)} months ago`;
  return `${Math.floor(count / 365)} years ago`;
};

/** Runs a job over a list, a few at a time, so a big update doesn't open hundreds of connections. */
async function each<T, R>(items: readonly T[], job: (item: T) => Promise<R>, atOnce = 12): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await job(items[index] as T);
      }
    }),
  );
  return results;
}

export async function checkPackages({ mainJson, mainLock, changeJson, changeLock, now = Date.now(), ask = fetch }: PackagesInput): Promise<PackagesResult> {
  const problems: string[] = [];
  const lines: string[] = [];
  const refuse = (message: string, fix: string): void => void problems.push(`${message}\n  fix: ${fix}`);

  const json = parse(changeJson);
  const before = parse(mainJson);
  if (!json) {
    refuse('package.json is not JSON that can be read.', 'Undo the change to package.json, then make it again with npm install <package>.');
    return { problems, lines };
  }
  const lock = parse(changeLock);
  const lockBefore = parse(mainLock);
  if (!lock || typeof lock.packages !== 'object' || lock.packages === null) {
    refuse(
      'package-lock.json is missing, or is not in npm’s current form, so nothing says exactly which packages this change installs.',
      'Run npm install with npm 9 or later and commit package-lock.json with package.json.',
    );
    return { problems, lines };
  }

  // 1. The fields that run code or swap a package.
  for (const field of GUARDED_FIELDS) {
    if (!same(json[field], before?.[field])) {
      refuse(
        `package.json: "${field}" changed. It decides what runs when the site is installed and built, so a change to it is not allowed.`,
        `Put "${field}" back as it is on the main branch. A new package needs only its line in "dependencies" and the lockfile.`,
      );
    }
  }

  // 2. Every package is named by a version, never by an address.
  const wanted = dependencies(json);
  const wantedBefore = dependencies(before);
  for (const [name, range] of wanted) {
    if (!PLAIN_RANGE.test(range)) {
      refuse(
        `package.json: "${name}" is set to an address and not a version from npm.`,
        `Install it from npm by name: npm install ${name}. A package from a folder, a git repository or another site is not allowed.`,
      );
    }
  }

  // 3. Every entry the change adds or moves comes from npm, and is the file npm itself has.
  const locked = entries(lock);
  const lockedBefore = entries(lockBefore);
  const moved = [...locked].filter(([key, entry]) => !same(entry, lockedBefore.get(key)));
  const elsewhere = moved.filter(([, entry]) => entry.link === true || !entry.resolved?.startsWith(registry) || !entry.version || !entry.integrity);
  for (const [key, entry] of elsewhere.slice(0, 5)) {
    refuse(
      `package-lock.json: ${nameOf(key, entry)} doesn’t come from npm’s registry.`,
      'Remove node_modules and package-lock.json, run npm install with no registry setting of your own, and commit the new lockfile.',
    );
  }
  if (elsewhere.length > 5) refuse(`package-lock.json: ${elsewhere.length - 5} more packages don’t come from npm’s registry.`, 'The same as above.');

  for (const core of CORE) {
    const entry = locked.get(`node_modules/${core}`);
    if (entry && nameOf(`node_modules/${core}`, entry) !== core) {
      refuse(`package-lock.json: ${core} is another package under its name.`, `Install the real one: npm install ${core}.`);
    }
    if (wanted.has(core) !== wantedBefore.has(core) && wantedBefore.has(core)) {
      refuse(`package.json: ${core} was taken out. The site’s checks and its build come from it.`, `Put ${core} back in "dependencies".`);
    }
  }

  // 4. Carapace moves forward, never back: the checks live in it.
  const carapaceNow = locked.get('node_modules/@carapace-cms/astro')?.version;
  const carapaceBefore = lockedBefore.get('node_modules/@carapace-cms/astro')?.version;
  if (carapaceNow && carapaceBefore && isNewer(carapaceBefore, carapaceNow)) {
    refuse(
      `@carapace-cms/astro moves back from ${carapaceBefore} to ${carapaceNow}. An older Carapace has fewer checks, so it may move forward and never back.`,
      `Install ${carapaceBefore} or newer: npm install @carapace-cms/astro@${carapaceBefore}.`,
    );
  }

  const fromNpm = moved.filter((each) => !elsewhere.includes(each));
  let unreachable = 0;
  const records = await each(fromNpm, async ([key, entry]) => {
    const name = nameOf(key, entry);
    try {
      const answer = await ask(urlFor(name, entry.version), { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
      if (answer.status === 404) return { name, entry, found: false as const };
      if (!answer.ok) throw new Error(String(answer.status));
      const { dist } = (await answer.json()) as { dist?: { integrity?: string; shasum?: string } };
      return { name, entry, found: true as const, integrity: dist?.integrity, shasum: dist?.shasum };
    } catch {
      unreachable++;
      return null;
    }
  });
  if (unreachable > 0) {
    refuse(
      `npm’s registry didn’t answer for ${unreachable} of the ${fromNpm.length} packages this change adds or moves, so they couldn’t be confirmed.`,
      'Run the check again. If it fails again, look at https://status.npmjs.org.',
    );
  }
  for (const record of records) {
    if (!record) continue;
    const { name, entry } = record;
    if (!record.found) {
      refuse(`package-lock.json: npm has no ${name} ${entry.version}.`, `Install a version npm has: npm install ${name}.`);
      continue;
    }
    // An old package has only a SHA-1, which the lockfile writes as sha1- and base64.
    const sha1 = record.shasum ? `sha1-${Buffer.from(record.shasum, 'hex').toString('base64')}` : undefined;
    if (entry.integrity !== record.integrity && entry.integrity !== sha1) {
      refuse(
        `package-lock.json: ${name} ${entry.version} is not the file npm has under that name and version. Its fingerprint differs.`,
        'Remove node_modules and package-lock.json, run npm install, and commit the new lockfile. Never edit package-lock.json by hand.',
      );
    }
  }

  // 5. What the owner is told about each package the change names itself, and a refusal for one too young to trust.
  const direct = [...wanted.keys()].filter((name) => wanted.get(name) !== wantedBefore.get(name) || locked.get(`node_modules/${name}`)?.version !== lockedBefore.get(`node_modules/${name}`)?.version);
  const facts = await each(direct, async (name) => {
    const version = locked.get(`node_modules/${name}`)?.version;
    if (!version) return { name, version, published: undefined, downloads: undefined };
    let published: number | undefined;
    let downloads: number | undefined;
    try {
      const answer = await ask(urlFor(name), { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
      const time = answer.ok ? ((await answer.json()) as { time?: Record<string, string> }).time?.[version] : undefined;
      const at = time ? Date.parse(time) : Number.NaN;
      if (Number.isFinite(at)) published = at;
    } catch {
      // Told below: the age couldn't be read.
    }
    try {
      const answer = await ask(`https://api.npmjs.org/downloads/point/last-week/${name}`, { signal: AbortSignal.timeout(15000) });
      const count = answer.ok ? ((await answer.json()) as { downloads?: unknown }).downloads : undefined;
      if (typeof count === 'number') downloads = count;
    } catch {
      // Left out of the line.
    }
    return { name, version, published, downloads };
  });

  let advisories: Record<string, unknown[]> | null = null;
  // A package can be installed at two versions, each at its own path. Both are asked about.
  const versions: Record<string, string[]> = {};
  for (const [key, entry] of fromNpm) {
    const held = (versions[nameOf(key, entry)] ??= []);
    if (!held.includes(entry.version ?? '')) held.push(entry.version ?? '');
  }
  if (fromNpm.length > 0) {
    try {
      const answer = await ask(`${registry}-/npm/v1/security/advisories/bulk`, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(versions),
      });
      if (answer.ok) advisories = (await answer.json()) as Record<string, unknown[]>;
    } catch {
      // Said on the statement.
    }
  }
  const flawed = (name: string): number => advisories?.[name]?.length ?? 0;

  for (const { name, version, published, downloads } of facts) {
    const was = lockedBefore.get(`node_modules/${name}`)?.version;
    if (!version) {
      refuse(`package.json names ${name}, and package-lock.json doesn’t hold it.`, 'Run npm install and commit package-lock.json with package.json.');
      continue;
    }
    const age = published === undefined ? undefined : now - published;
    if (!ownRelease(name)) {
      if (age === undefined) {
        refuse(`npm didn’t say when ${name} ${version} was published, so its age couldn’t be checked.`, 'Run the check again.');
      } else if (age < YOUNGEST_DAYS * DAY) {
        refuse(
          `${name} ${version} was published ${days(age)}. A package younger than ${YOUNGEST_DAYS} days is not allowed: a bad release is most often found and pulled in its first days.`,
          `Install an older version of ${name}, or wait until this one is ${YOUNGEST_DAYS} days old.`,
        );
      }
    }
    const script = locked.get(`node_modules/${name}`)?.hasInstallScript === true;
    lines.push(
      `- **${name}** ${was ? `${was} → ${version}` : `${version}, new`}.` +
        (age === undefined ? '' : ` Published ${days(age)}.`) +
        (downloads === undefined ? '' : ` ${downloads.toLocaleString('en')} downloads last week.`) +
        (script ? ' **It runs a script when it is installed.**' : '') +
        (flawed(name) > 0 ? ` **${flawed(name)} known ${flawed(name) === 1 ? 'flaw' : 'flaws'}** in this version, by npm’s list.` : ''),
    );
  }

  const others = fromNpm.filter(([key, entry]) => !direct.includes(nameOf(key, entry)) || !/^node_modules\/[^/]+(\/[^/]+)?$/.test(key));
  if (others.length > 0) {
    const scripts = [...new Set(others.filter(([, entry]) => entry.hasInstallScript === true).map(([key, entry]) => nameOf(key, entry)))];
    const withFlaws = [...new Set(others.map(([key, entry]) => nameOf(key, entry)).filter((name) => flawed(name) > 0))];
    lines.push(
      `- ${others.length} more ${others.length === 1 ? 'package' : 'packages'} that those bring in or move.` +
        (scripts.length > 0 ? ` **${scripts.length === 1 ? 'One runs' : `${scripts.length} run`} a script when installed:** ${scripts.slice(0, 8).join(', ')}.` : ' None runs a script when installed.') +
        (withFlaws.length > 0 ? ` **Known flaws, by npm’s list, in:** ${withFlaws.slice(0, 8).join(', ')}.` : ''),
    );
  }
  const gone = [...lockedBefore.keys()].filter((key) => !locked.has(key)).length;
  if (gone > 0) lines.push(`- ${gone} ${gone === 1 ? 'package is' : 'packages are'} no longer installed.`);
  if (fromNpm.length > 0 && advisories === null) lines.push('- npm’s list of known flaws couldn’t be read, so none is named here.');
  if (lines.length > 0) lines.push('', 'Every one of these is the file npm itself has under that name and version. Carapace checked each fingerprint.');
  return { problems, lines };
}

/** Whether a change touches what the site installs. */
export const touchesPackages = (changed: readonly string[]): boolean => changed.some((file) => file === 'package.json' || file === 'package-lock.json');
