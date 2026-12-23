/**
 * The iframe attributes every embed gets. Fixed per embed host, never set by
 * authors (decided 2026-12-23).
 *
 * - Players need scripts. `allow-popups` is for the "watch on YouTube" link.
 * - `allow-scripts` with `allow-same-origin` is safe only because the frame is
 *   on another origin. The embed list makes sure it always is.
 * - YouTube's embed refuses to play without a referrer.
 */
const player = {
  sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
  allow: 'fullscreen; picture-in-picture; encrypted-media',
  referrerpolicy: 'strict-origin-when-cross-origin',
} as const;

export type EmbedAttributes = typeof player;

/**
 * The embed list: exact hosts, never their subdomains. These are the hosts in
 * YouTube's privacy-enhanced embed code and in Vimeo's embed code. Step 6 of
 * the v0.1 plan makes the list settable in config and generates the CSP
 * `frame-src` from it.
 */
export const embeds: Readonly<Record<string, EmbedAttributes>> = {
  'www.youtube-nocookie.com': player,
  'player.vimeo.com': player,
};

/** The attributes for an embed address, or undefined when its host isn't on the list. */
export function embedFor(src: string): EmbedAttributes | undefined {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return undefined;
  }
  return url.protocol === 'https:' && Object.hasOwn(embeds, url.host) ? embeds[url.host] : undefined;
}
