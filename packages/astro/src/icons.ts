import { icons as lucide } from '@iconify-json/lucide';
import { getIconData, iconToSVG } from '@iconify/utils';
import { closest } from './closest.js';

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

/** The icon whose name is nearest to one that isn't in the set, for a "did you mean" line. */
export const closestIcon = (name: string): string => closest(name, iconNames);
