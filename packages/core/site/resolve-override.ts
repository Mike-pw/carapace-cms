import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Spec item 18a's Node-build-time override-resolution mechanism (Workers
 * can't use this — no filesystem at request time once Wrangler bundles
 * them; see workers/preview/index.ts's own comment for that half instead).
 *
 * Checks whether the *consuming* project (process.cwd(), never this
 * package's own directory) has a file at the given conventional path. If
 * so, that file wins completely and this package's own default is never
 * loaded. If not, the package default runs. The two versions never occupy
 * the same file, so there's nothing to merge and nothing to conflict.
 */
export async function resolveOverridableModule<T>(
  conventionalRelPath: string,
  packageDefault: () => Promise<T>,
): Promise<T> {
  const consumerPath = path.join(process.cwd(), conventionalRelPath);
  if (fs.existsSync(consumerPath)) {
    return (await import(pathToFileURL(consumerPath).href)) as T;
  }
  return packageDefault();
}

/**
 * Directory-granularity version, for site/styles/ — the whole directory is
 * either overridden or it isn't (matching build.ts's existing copyDir call,
 * which already copies the styles directory as one unit, not file by
 * file), so this just picks which directory's bytes get copied into dist/.
 */
export function resolveOverridableDir(conventionalRelDir: string, packageDefaultAbsDir: string): string {
  const consumerDir = path.join(process.cwd(), conventionalRelDir);
  return fs.existsSync(consumerDir) ? consumerDir : packageDefaultAbsDir;
}

/**
 * File-granularity version, for a single static asset like public/search.js
 * — resolveOverridableDir works at directory-granularity (site/styles/),
 * but public/ mixes package-default files (search.js, real logic) with
 * purely adopter-owned files (favicon.svg, no package default makes
 * sense) in the same directory, so a whole-directory swap doesn't fit.
 * Returns the absolute path to whichever version should win: the
 * adopter's own file, if present, else the package's own default.
 */
export function resolveOverridableFile(conventionalRelPath: string, packageDefaultAbsPath: string): string {
  const consumerPath = path.join(process.cwd(), conventionalRelPath);
  return fs.existsSync(consumerPath) ? consumerPath : packageDefaultAbsPath;
}

/**
 * site/config.ts is Type B, not Type A: a required adopter-owned file with
 * no package default to fall back to at all (the scaffold generates a real
 * one at project-creation time). Every core module that needs a config
 * value calls this instead of statically importing named constants from a
 * relative './config.ts' — that path doesn't exist inside this package,
 * only inside the consumer's own project. AdopterConfig mirrors
 * site/config.ts's real exported shape, FONTS included — scripts/
 * fetch-google-fonts.ts moved into this package (it was previously an
 * adopter-side one-time script, hence FONTS being excluded here until now).
 */
export interface AdopterConfig {
  SITE_URL: string;
  SITE_NAME: string;
  SITE_DESCRIPTION: string;
  CLOUDFLARE_WEB_ANALYTICS: boolean;
  AI_CRAWLER_USER_AGENTS: string[];
  OG_IMAGE_COLORS: { background: string; text: string; accent: string };
  FONTS: { family: string; weights: number[]; role: 'sans' | 'heading' }[];
}

export async function loadAdopterConfig(): Promise<AdopterConfig> {
  const configPath = path.join(process.cwd(), 'site', 'config.ts');
  return (await import(pathToFileURL(configPath).href)) as AdopterConfig;
}
