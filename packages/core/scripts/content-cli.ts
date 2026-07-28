import {
  listPosts,
  readPost,
  createPost,
  editPost,
  deletePost,
  addImage,
  createDraftBranch,
  abandonDraft,
  checkoutBranch,
  currentBranch,
  log,
  diff,
  publish,
  preview,
  revalidate,
  revertCommit,
  revertFile,
  type PublishMode,
} from '../lib/content-ops.ts';
import fs from 'node:fs';
import type { EntryMetadata } from '../lib/posts.ts';

/**
 * `carapace content <command> ...` — a thin CLI wrapper over
 * lib/content-ops.ts, the same operations the MCP server exposes as
 * tools. Generic across every adopter (no adopter-specific code), which
 * is why this lives in the package rather than a copied file in every
 * adopter's own `scripts/`. `process.argv.slice(3)` — not 2 — since this
 * runs one level deeper than a standalone script: bin/carapace.js's own
 * argv[2] is "content", so this command's own args start at argv[3].
 */

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      flags[arg.slice(2)] = args[++i];
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function metadataFromFlags(flags: Record<string, string>): Partial<EntryMetadata> {
  const metadata: Partial<EntryMetadata> = {};
  if (flags.title !== undefined) metadata.title = flags.title;
  if (flags.date !== undefined) metadata.date = flags.date;
  if (flags.draft !== undefined) metadata.draft = flags.draft === 'true';
  if (flags.archived !== undefined) metadata.archived = flags.archived === 'true';
  if (flags.tags !== undefined) metadata.tags = flags.tags.split(',');
  if (flags.category !== undefined) metadata.category = flags.category;
  if (flags.source !== undefined) metadata.source = flags.source;
  if (flags.docsVersion !== undefined) metadata.docs_version = flags.docsVersion;
  if (flags.order !== undefined) metadata.order = Number(flags.order);
  if (flags.section !== undefined) metadata.section = flags.section;
  return metadata;
}

const [command, ...rest] = process.argv.slice(3);
const { positional, flags } = parseFlags(rest);
const collection = flags.collection ?? 'blog';

switch (command) {
  case 'list': {
    for (const { slug, metadata, status } of await listPosts(collection)) {
      console.log(`${slug}\t${metadata.title}\t${metadata.date}\t[${status}]`);
    }
    break;
  }
  case 'read': {
    const [slug] = positional;
    console.log(JSON.stringify(readPost(slug, collection), null, 2));
    break;
  }
  case 'create': {
    const [slug] = positional;
    const html = flags.file ? fs.readFileSync(flags.file, 'utf8') : fs.readFileSync(0, 'utf8');
    const metadata = metadataFromFlags(flags) as EntryMetadata;
    createPost(slug, html, metadata, undefined, collection);
    console.log(`Created ${slug}`);
    break;
  }
  case 'edit': {
    const [slug] = positional;
    const html = flags.file ? fs.readFileSync(flags.file, 'utf8') : undefined;
    editPost(slug, { html, metadata: metadataFromFlags(flags) }, undefined, collection);
    console.log(`Edited ${slug}`);
    break;
  }
  case 'delete': {
    const [slug] = positional;
    deletePost(slug, undefined, collection);
    console.log(`Deleted ${slug}`);
    break;
  }
  case 'upload-image': {
    const [slug, filename] = positional;
    const data = fs.readFileSync(flags.file);
    const result = await addImage(slug, filename, data, undefined, collection);
    console.log(`Uploaded ${filename} to ${slug} (${result.width}x${result.height}, ${result.bytes} bytes)`);
    break;
  }
  case 'branch': {
    const [slug] = positional;
    const branch = createDraftBranch(slug, collection);
    console.log(`Created and switched to ${branch}`);
    break;
  }
  case 'abandon': {
    const [slug] = positional;
    abandonDraft(slug, collection);
    console.log(`Abandoned draft/${collection}/${slug}`);
    break;
  }
  case 'checkout': {
    const [name] = positional;
    checkoutBranch(name);
    console.log(`Switched to branch ${name}`);
    break;
  }
  case 'current-branch': {
    console.log(currentBranch());
    break;
  }
  case 'log': {
    const [slug] = positional;
    console.log(log(slug, collection));
    break;
  }
  case 'diff': {
    const [slug] = positional;
    console.log(diff(slug, flags.against, collection));
    break;
  }
  case 'publish': {
    const [slug] = positional;
    const mode = (flags.mode as PublishMode) ?? 'direct';
    const result = await publish(slug, mode, collection);
    console.log(`Published ${slug} (${mode})`);
    if (!result.revalidated) {
      console.error(`Warning: revalidate failed — ${result.revalidateError}`);
    }
    break;
  }
  case 'preview': {
    const [slug] = positional;
    console.log(JSON.stringify(preview(slug, collection), null, 2));
    break;
  }
  case 'revalidate': {
    await revalidate();
    console.log('Revalidated');
    break;
  }
  case 'revert-commit': {
    const [hash] = positional;
    revertCommit(hash);
    console.log(`Reverted commit ${hash}`);
    break;
  }
  case 'revert-file': {
    const [slug, hash] = positional;
    revertFile(slug, hash, collection);
    console.log(`Reverted ${slug} to ${hash}`);
    break;
  }
  default: {
    console.error(`Unknown command: ${command}`);
    console.error(
      'Usage: carapace content <list|read|create|edit|delete|upload-image|branch|abandon|checkout|current-branch|log|diff|publish|preview|revalidate|revert-commit|revert-file> ...',
    );
    process.exitCode = 1;
  }
}
