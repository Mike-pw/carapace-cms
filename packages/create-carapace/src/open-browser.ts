import { spawn } from 'node:child_process';

/**
 * Best-effort browser launch, never fatal — the printed URL is always the
 * real fallback if this fails silently for any reason (no display, unusual
 * platform, etc). The 'error' listener is load-bearing: without it, a
 * failed spawn (e.g. `xdg-open` missing) throws an unhandled 'error' event
 * and crashes the whole process instead of just falling back to the
 * printed URL.
 */
export function openInBrowser(url: string): void {
  try {
    const [cmd, args] =
      process.platform === 'darwin'
        ? ['open', [url]]
        : process.platform === 'win32'
          ? ['cmd', ['/c', 'start', '""', url]]
          : ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // Fall through silently — the printed URL is the real fallback.
  }
}
