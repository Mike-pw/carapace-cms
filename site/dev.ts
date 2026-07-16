import fs from 'node:fs';
import path from 'node:path';
import { build } from './build.ts';
import { startServer } from './dev-server.ts';

await build();
startServer();

// Rebuild on any template/style/content change. fs.watch's recursive option
// is macOS/Windows-only in Node, which matches this project's local-dev
// target — CI never runs this script, only site/build.ts directly.
let rebuildTimer: NodeJS.Timeout | undefined;
function scheduleRebuild(): void {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    build().catch((e) => {
      console.error('Rebuild failed:', e instanceof Error ? e.message : e);
    });
  }, 100);
}

for (const dir of ['site', 'content']) {
  const full = path.join(process.cwd(), dir);
  if (fs.existsSync(full)) {
    fs.watch(full, { recursive: true }, scheduleRebuild);
  }
}
