/**
 * Auto-generated image descriptions + alt text at upload time (ROADMAP.md
 * Mid-term "Image captions/descriptions", scoped with the site owner
 * 2026-07-29). Two motivations, one mechanism: a searchable image library
 * (search_images/list_images need real text context to pick the right
 * image across hundreds/thousands, not just a filename) and auto-generated
 * alt text for accessibility/SEO/AIO rather than relying on a human to
 * write good alt by hand — the same generated context drives both.
 *
 * **Adopter-supplied API key, not a Cloudflare Workers AI binding.** This
 * is deliberately the *opposite* posture from carapace-spec.md's demo-
 * sandbox "whose LLM bill is it" idea (Cloudflare's own free-tier binding,
 * no key): here the site owner (or any adopter) brings their own Anthropic
 * API key via `site.imageDescriptionApiKey` and bears their own per-upload
 * cost — same bring-your-own-key precedent as `web3formsAccessKey`/
 * `turnstileSiteKey` in lib/site.ts. No key configured = feature silently
 * off, exactly like Turnstile's existing precedent.
 *
 * **Called via plain `fetch`, no SDK dependency.** A raw fetch to the
 * Anthropic Messages API works identically in Node and in a Cloudflare
 * Worker, so this one function serves both the local (lib/content-ops.ts)
 * and remote (lib/content-ops-remote.ts) MCP servers without a second
 * implementation — the same reason content-ops-remote.ts uses raw fetch +
 * btoa rather than any Node-only helper. `claude-haiku-4-5-20251001` is a
 * real, current, cheap/fast model id, appropriate for a per-upload
 * background enrichment task.
 *
 * **Never a correctness gate.** Every caller wraps this in try/catch and
 * treats a null return or a thrown error as "no description this time" —
 * the image upload itself must always still succeed (see the wiring in
 * addImage/commitImageBytes). This function returns null when the API
 * responds but the response can't be parsed into the expected shape, and
 * lets genuine network/HTTP errors propagate for the caller to catch.
 *
 * Local override: swappable via site/resolve-override.ts's
 * resolveOverridableModule under the conventional path 'lib/describe-image.ts'
 * (see the call site in lib/content-ops.ts). The remote/Worker path does
 * NOT get this swap — Wrangler bundles Workers statically at deploy time,
 * so there's no filesystem check possible at request time, the same
 * documented constraint resolve-override.ts's own comment already explains
 * for the Preview Worker. A known, explicitly-recorded gap, same honesty
 * convention this project uses for the video-embed/image-compare Preview
 * Worker gaps — not silently glossed over.
 */

export interface ImageDescription {
  /** A prose description for the searchable image library — what's actually in the image, enough for an MCP agent to pick it by search_images. */
  description: string;
  /** Concise alt text for accessibility/SEO — the human-facing <img alt>, auto-filled into content HTML by lib/alt-text-backfill.ts when an author leaves it empty. */
  altText: string;
}

const MODEL = 'claude-haiku-4-5-20251001';
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

const PROMPT =
  'Look at this image and respond with a single JSON object, and nothing else, ' +
  'with exactly two string fields:\n' +
  '- "description": one or two sentences describing what is actually in the image ' +
  '(subjects, setting, notable text, colors, mood) — this is used to search a media ' +
  'library, so be concrete and specific, not vague.\n' +
  '- "altText": a short, single-sentence alt attribute for the image, written for a ' +
  'screen-reader user (concise, no "image of"/"picture of" preamble).\n' +
  'Respond with only the JSON object.';

/**
 * Worker- and Node-safe base64 of raw bytes — btoa exists in both, but
 * String.fromCharCode(...bytes) blows the call stack on large images, so
 * chunk it. (content-ops-remote.ts's b64encodeBytes does the same job but
 * lives in a Node/Worker module we don't want to drag in here; this stays
 * dependency-free so the override contract is trivial to satisfy.)
 */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** Extract the first balanced JSON object from a possibly-chatty response (e.g. a ```json fence, or leading prose). */
function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Fall through to a fence/first-brace scan.
  }
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      // keep scanning
    }
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * The `bytes` parameter is typed `Uint8Array`, not `Buffer` — a deliberate
 * widening from the original scope's `Buffer`. Node's sharp path
 * (processImageUpload) hands us a Buffer and the remote path hands us a
 * Uint8Array; Buffer is a Uint8Array subclass, so a Uint8Array parameter
 * accepts both while keeping this module free of the Node-only `Buffer`
 * global (which isn't guaranteed present in a Cloudflare Worker). This is
 * the same "avoid Buffer for Worker compat" reasoning content-ops-remote.ts
 * already follows with btoa/atob.
 *
 * `mimeType` is the real image/png|image/jpeg|image/webp media type; the
 * caller derives it from the validated filename/format.
 */
export async function describeImage(
  bytes: Uint8Array,
  mimeType: string,
  apiKey: string,
): Promise<ImageDescription | null> {
  const res = await fetch(ANTHROPIC_MESSAGES_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mimeType, data: toBase64(bytes) },
            },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    // A bad key, rate limit, or server error — not our upload's problem.
    // Return null so the caller no-ops rather than throwing; a genuine
    // network failure (fetch itself rejecting) still propagates to the
    // caller's try/catch, which treats it the same way.
    return null;
  }

  const body = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (body.content ?? [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text as string)
    .join('');
  if (!text) return null;

  const parsed = extractJsonObject(text);
  if (!parsed || typeof parsed !== 'object') return null;
  const { description, altText } = parsed as Record<string, unknown>;
  if (typeof description !== 'string' || typeof altText !== 'string') return null;
  const d = description.trim();
  const a = altText.trim();
  if (!d || !a) return null;
  return { description: d, altText: a };
}

/** image/<ext> media type for the Anthropic vision block, from a validated image format. */
export function mimeTypeForImageFormat(format: 'png' | 'jpeg' | 'webp'): string {
  return `image/${format}`;
}

/** Same, derived from a filename extension (local path, where sharp gives us width/height but not the sniffed format). */
export function mimeTypeForFilename(filename: string): string {
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}
