/**
 * The iframe attributes every embed gets. Fixed, never set by authors
 * (decided 2026-12-23).
 *
 * - Players need scripts. `allow-popups` is for the "watch on YouTube" link.
 * - `allow-scripts` with `allow-same-origin` is safe only because the frame is
 *   on another origin. The embed list makes sure it always is.
 * - YouTube's embed refuses to play without a referrer.
 */
export const embedAttributes = {
  sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
  allow: 'fullscreen; picture-in-picture; encrypted-media',
  referrerpolicy: 'strict-origin-when-cross-origin',
} as const;

/**
 * The embed list a site gets until it sets its own: the hosts in YouTube's
 * privacy-enhanced embed code and in Vimeo's embed code.
 */
export const defaultEmbeds: readonly string[] = ['www.youtube-nocookie.com', 'player.vimeo.com'];

const hostName = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * The embed list from the site's config, checked. An entry is one exact host,
 * and never covers its subdomains: no address, no path, no port, no wildcard.
 */
export function embedList(hosts: readonly string[] = defaultEmbeds): readonly string[] {
  if (!Array.isArray(hosts)) {
    throw new Error(`The embed list is a list of hosts, such as ['player.vimeo.com'].`);
  }
  for (const host of hosts) {
    if (typeof host !== 'string' || !hostName.test(host)) {
      throw new Error(
        `An entry in the embed list is one exact host, in lower case, such as 'player.vimeo.com'. Got '${String(host)}' instead.`,
      );
    }
  }
  return [...new Set(hosts)];
}

/** The files Carapace loads by reference, by what each is. An address counts by how its path ends. */
export const mediaFiles = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg'],
  video: ['mp4', 'webm'],
  audio: ['mp3', 'm4a', 'ogg', 'wav'],
} as const satisfies Record<string, readonly string[]>;

/** What an address points to, by how its path ends: a picture, a video, an audio file, or a page for a frame. */
export type SourceKind = keyof typeof mediaFiles | 'page';

/**
 * What the `embed` block draws for its `src`, worked out from the address and
 * nothing else, so an author never says it. A picture is a kind too: the check
 * refuses one and says how a picture is written.
 */
export function sourceKind(src: string): SourceKind {
  // The host, the query and the part after # say nothing about the file: https://example.com/a.mp4?v=2 is a video.
  const file = src.replace(/[?#].*$/s, '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '');
  const ending = /\.([a-z0-9]+)$/i.exec(file)?.[1]?.toLowerCase() ?? '';
  const kinds = Object.keys(mediaFiles) as (keyof typeof mediaFiles)[];
  return kinds.find((kind) => (mediaFiles[kind] as readonly string[]).includes(ending)) ?? 'page';
}

/** True when an address is https and its host is on the list. */
export function isEmbed(src: string, hosts: readonly string[]): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && hosts.includes(url.host);
}

/** The hosts as a sentence lists them: "a", "a and b", "a, b and c". */
export function listed(hosts: readonly string[]): string {
  if (hosts.length === 0) return 'no host';
  return hosts.length === 1 ? String(hosts[0]) : `${hosts.slice(0, -1).join(', ')} and ${hosts.at(-1)}`;
}

/** The CSP directive for frames, from the same list, so the two can't drift apart. */
export function frameSrc(hosts: readonly string[]): `frame-src ${string}` {
  return `frame-src ${hosts.length === 0 ? "'none'" : hosts.map((host) => `https://${host}`).join(' ')}`;
}
