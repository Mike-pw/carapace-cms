#!/usr/bin/env node
// The carapace-cms CLI (spec item 18a) — the same shape as `next build`/
// `next dev`: a thin dispatcher shipped inside the package, invoked from
// the consumer's own package.json scripts, never copied into their repo.
// Each subcommand just imports the real module, which runs its own
// top-level logic (site/build.ts's build(), site/dev.ts's top-level
// await, etc.) — this file has no orchestration logic of its own.

const command = process.argv[2];

const commands = {
  build: '../dist/site/build.js',
  dev: '../dist/site/dev.js',
  start: '../dist/site/dev-server.js',
  mcp: '../dist/mcp-server/index.js',
  'pull-content': '../dist/scripts/pull-content.js',
  fonts: '../dist/scripts/fetch-google-fonts.js',
  content: '../dist/scripts/content-cli.js',
  'setup-secrets': '../dist/scripts/setup-mcp-remote-secrets.js',
};

const target = commands[command];
if (!target) {
  console.error(`Unknown command: ${command ?? '(none)'}\nUsage: carapace <${Object.keys(commands).join('|')}>`);
  process.exit(1);
}

if (command === 'build') {
  const { build } = await import(target);
  await build();
} else if (command === 'start') {
  const { startServer } = await import(target);
  startServer();
} else {
  // 'dev', 'mcp', 'pull-content', 'fonts', 'content', and 'setup-secrets'
  // all run their side effects unconditionally at module top level (no
  // `import.meta.url === entrypoint` guard) — a plain dynamic import is
  // enough to start them.
  await import(target);
}
