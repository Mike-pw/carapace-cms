import {
  listPosts,
  readPost,
  createPost,
  editPost,
  deletePost,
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
import type { PostMetadata } from '../lib/posts.ts';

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

function metadataFromFlags(flags: Record<string, string>): Partial<PostMetadata> {
  const metadata: Partial<PostMetadata> = {};
  if (flags.title !== undefined) metadata.title = flags.title;
  if (flags.date !== undefined) metadata.date = flags.date;
  if (flags.draft !== undefined) metadata.draft = flags.draft === 'true';
  if (flags.tags !== undefined) metadata.tags = flags.tags.split(',');
  return metadata;
}

const [command, ...rest] = process.argv.slice(2);
const { positional, flags } = parseFlags(rest);

switch (command) {
  case 'list': {
    for (const { slug, metadata } of listPosts()) {
      console.log(`${slug}\t${metadata.title}\t${metadata.date}${metadata.draft ? '\t[draft]' : ''}`);
    }
    break;
  }
  case 'read': {
    const [slug] = positional;
    console.log(JSON.stringify(readPost(slug), null, 2));
    break;
  }
  case 'create': {
    const [slug] = positional;
    const html = flags.file ? fs.readFileSync(flags.file, 'utf8') : fs.readFileSync(0, 'utf8');
    const metadata = metadataFromFlags(flags) as PostMetadata;
    createPost(slug, html, metadata);
    console.log(`Created ${slug}`);
    break;
  }
  case 'edit': {
    const [slug] = positional;
    const html = flags.file ? fs.readFileSync(flags.file, 'utf8') : undefined;
    editPost(slug, { html, metadata: metadataFromFlags(flags) });
    console.log(`Edited ${slug}`);
    break;
  }
  case 'delete': {
    const [slug] = positional;
    deletePost(slug);
    console.log(`Deleted ${slug}`);
    break;
  }
  case 'branch': {
    const [slug] = positional;
    createDraftBranch(slug);
    console.log(`Created and switched to draft/${slug}`);
    break;
  }
  case 'abandon': {
    const [slug] = positional;
    abandonDraft(slug);
    console.log(`Abandoned draft/${slug}`);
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
    console.log(log(slug));
    break;
  }
  case 'diff': {
    const [slug] = positional;
    console.log(diff(slug, flags.against));
    break;
  }
  case 'publish': {
    const [slug] = positional;
    const mode = (flags.mode as PublishMode) ?? 'direct';
    const result = await publish(slug, mode);
    console.log(`Published ${slug} (${mode})`);
    if (!result.revalidated) {
      console.error(`Warning: revalidate failed — ${result.revalidateError}`);
    }
    break;
  }
  case 'preview': {
    const [slug] = positional;
    console.log(JSON.stringify(preview(slug), null, 2));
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
    revertFile(slug, hash);
    console.log(`Reverted ${slug} to ${hash}`);
    break;
  }
  default: {
    console.error(`Unknown command: ${command}`);
    console.error(
      'Usage: content-cli <list|read|create|edit|delete|branch|abandon|checkout|current-branch|log|diff|publish|preview|revalidate|revert-commit|revert-file> ...',
    );
    process.exitCode = 1;
  }
}
