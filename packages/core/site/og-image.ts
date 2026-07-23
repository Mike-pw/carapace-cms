import sharp from 'sharp';
import { loadAdopterConfig } from './resolve-override.ts';

const { SITE_NAME, OG_IMAGE_COLORS } = await loadAdopterConfig();

// Standard OG image dimensions (1.91:1, what Facebook/Twitter/LinkedIn
// preview cards expect).
const WIDTH = 1200;
const HEIGHT = 630;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// SVG has no native text wrapping — a naive character-count wrap is enough
// for a title-sized string at a fixed font size on a fixed-width canvas.
function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders a templated OG share image via sharp compositing an SVG — the
 * same technique already used for the post image pipeline (site/images.ts),
 * no headless browser, no new dependency. Colors mirror globals.css's
 * current :root values (see site/config.ts), not the aspirational branding
 * from the marketing plan, since tokens haven't shipped in code yet.
 */
export async function generateOgImage(title: string): Promise<Buffer> {
  const lines = wrapText(title, 24).slice(0, 4);
  const lineHeight = 64;
  const startY = HEIGHT / 2 - ((lines.length - 1) * lineHeight) / 2;
  const titleTspans = lines
    .map((line, i) => `<tspan x="80" y="${startY + i * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = `<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="${OG_IMAGE_COLORS.background}" />
  <rect width="100%" height="8" fill="${OG_IMAGE_COLORS.accent}" />
  <text font-family="system-ui, sans-serif" font-size="56" font-weight="700" fill="${OG_IMAGE_COLORS.text}">${titleTspans}</text>
  <text x="80" y="${HEIGHT - 60}" font-family="system-ui, sans-serif" font-size="28" fill="${OG_IMAGE_COLORS.accent}">${escapeXml(SITE_NAME)}</text>
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
