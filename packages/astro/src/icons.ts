import { icons as lucide } from '@iconify-json/lucide';
import { getIconData, iconToSVG } from '@iconify/utils';

/**
 * The icon set: Lucide (ISC licence), through the Iconify tools astro-icon is
 * built on. Only the icons a page uses end up in its HTML, as inline SVG.
 */
export const iconSetName = 'Lucide';

/** Every name the icon block accepts: each icon, and the older names Lucide still answers to. */
export const iconNames: readonly string[] = [
  ...Object.keys(lucide.icons),
  ...Object.keys(lucide.aliases ?? {}),
].sort();

const known = new Set(iconNames);

export const isIcon = (name: string): boolean => known.has(name);

/** The icon's `viewBox` and the SVG markup that goes inside it, or undefined for an unknown name. */
export function iconSvg(name: string): { viewBox: string; body: string } | undefined {
  const data = isIcon(name) ? getIconData(lucide, name) : null;
  if (!data) return undefined;
  const { attributes, body } = iconToSVG(data);
  return { viewBox: attributes.viewBox, body };
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * The icon whose name is nearest to one that isn't in the set, for a "did you
 * mean" line. Whole words count first (`rocket-ship` is nearer `rocket` than
 * `hockey-stick`), then the fewest letters changed (`chek` is nearer `check`).
 */
export function closestIcon(name: string): string {
  const words = new Set(name.split('-'));
  let best = iconNames[0] ?? '';
  let bestScore = [-Infinity, Infinity];
  for (const candidate of iconNames) {
    const shared = candidate.split('-').filter((word) => words.has(word)).length;
    const d = distance(name, candidate);
    const [bestShared = 0, bestDistance = 0] = bestScore;
    if (shared > bestShared || (shared === bestShared && d < bestDistance)) {
      best = candidate;
      bestScore = [shared, d];
    }
  }
  return best;
}
