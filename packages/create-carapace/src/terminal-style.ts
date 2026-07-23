/**
 * A hand-rolled 24-bit truecolor gray — not node:util's styleText
 * 'gray'. styleText only exposes the fixed named ANSI palette (confirmed
 * against Node's own docs: named colors, no arbitrary RGB), and terminal
 * themes remap those names to wildly different actual colors — 'gray'
 * (bright-black) came back nearly unreadable in a real dark-mode
 * terminal. A truecolor escape code bypasses theme remapping entirely,
 * pinning this to one calibrated tone regardless of theme, light or dark.
 *
 * Respects NO_COLOR and non-TTY output the same way styleText does —
 * matters here since a raw escape code has no such detection built in,
 * unlike styleText's calls elsewhere in this CLI.
 */
const supportsColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

function rgb(r: number, g: number, b: number, text: string): string {
  return supportsColor ? `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m` : text;
}

export const gray = (text: string) => rgb(140, 140, 140, text);
export const white = (text: string) => rgb(255, 255, 255, text);
/** Semantic success color — same reasoning as gray: a real calibrated tone, not a theme-remapped named ANSI color. */
export const green = (text: string) => rgb(46, 204, 113, text);
/** Semantic warning color — true orange, distinct from success-green and error-red at a glance; styleText has no named "orange" at all. */
export const orange = (text: string) => rgb(255, 149, 0, text);
/** Semantic error color. */
export const red = (text: string) => rgb(231, 76, 60, text);

/**
 * OSC 8 hyperlink + underline together, not one or the other — the
 * future-proof combination. History: tried OSC 8 alone first (real
 * single-click + hand-cursor in terminals that support it — confirmed:
 * iTerm2 3.1+, VS Code, Windows Terminal, kitty); a real, live test in
 * stock macOS Terminal.app showed no improvement over plain text, so it
 * was dropped in favor of underline-only. Turned out to be the wrong
 * conclusion: a *second* live test confirmed Terminal.app's own
 * plain-URL detection (Cmd+click, no hand cursor) behaves *identically*
 * whether OSC 8 is present or not — so OSC 8 was never the problem, it
 * was just inert there, exactly as designed for an unsupported terminal.
 * There's no real downside to emitting it: it degrades gracefully where
 * unsupported (Terminal.app today) and gets strictly better over time as
 * more terminals adopt it (the actual industry direction), with zero
 * further changes needed here. Underline stays as the always-visible
 * signal regardless of which mechanism a given terminal honors.
 */
export function hyperlink(url: string): string {
  return supportsColor ? `\x1b[4m\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\\x1b[24m` : url;
}
