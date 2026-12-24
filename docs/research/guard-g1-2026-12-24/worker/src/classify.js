// The rig's copy of the spec's rule, small enough to read in one go. The
// real classifier is written in step G2, with a test for every rule.
//
// A change passes by itself when every file it touches is a content file
// inside content/. A content file is an .mdoc file or an image. A renamed
// file counts under its old path and its new one. An empty change is held,
// and so is one GitHub will not list in full. An .svg is held.

const IMAGE = /\.(png|jpe?g|webp|avif|gif)$/i;

export function isContent(path) {
  if (!path.startsWith('content/')) return false;
  if (path.split('/').some((part) => part === '..' || part === '')) return false;
  return path.endsWith('.mdoc') || IMAGE.test(path);
}

/**
 * @param {{ filename: string, status?: string, previous?: string }[]} files what GitHub listed
 * @param {number} changedFiles the pull request's own count of changed files
 */
export function classify(files, changedFiles) {
  if (files.length === 0) return { contentOnly: false, held: [], reason: 'The change is empty.' };
  if (changedFiles > files.length) {
    return { contentOnly: false, held: [], reason: `The change touches ${changedFiles} files and GitHub lists ${files.length}.` };
  }
  const held = [];
  for (const file of files) {
    if (!isContent(file.filename)) held.push(file.filename);
    if (file.previous && !isContent(file.previous)) held.push(file.previous);
  }
  if (held.length === 0) return { contentOnly: true, held, reason: '' };
  const unique = [...new Set(held)];
  return { contentOnly: false, held: unique, reason: `${unique.length} changed ${unique.length === 1 ? 'file is' : 'files are'} outside the site's content.` };
}
