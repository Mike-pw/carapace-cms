import re, sys, collections
IMG = re.compile(r'\.(png|jpe?g|webp|avif|gif)$', re.I)
CODE = re.compile(r'\.(astro|ts|tsx|js|jsx|mjs|cjs|vue|svelte|py|sh)$', re.I)
INERT = re.compile(r'\.(css|json|svg|woff2?|ttf|otf|png|jpe?g|webp|avif|gif|ico|txt|md|pdf|xml|webmanifest)$', re.I)
def level(f):
    low = f.lower()
    if low.startswith('content/') and (low.endswith('.mdoc') or IMG.search(low)) and '/.' not in low: return '1 passes today'
    # the protection and the build
    if low.startswith('.github/') or low in ('package.json','package-lock.json','pnpm-lock.yaml','yarn.lock','.npmrc'): 
        return '4 packages' if not low.startswith('.github/') else '5 protection'
    if re.match(r'^(astro|markdoc|carapace)\.config\.', low) or low in ('.carapace-version','public/_headers','tsconfig.json','.node-version','.nvmrc') or re.match(r'^wrangler\.', low): return '5 protection'
    if low.startswith(('.claude/','.cursor/','.agents/','docs/agents/','scripts/')) or low in ('agents.md','claude.md','.mcp.json'): return '5 protection'
    if '/' not in low and low not in ('readme.md','license','site.md','.gitignore','.gitattributes'): return '5 protection (unknown root file)'
    if CODE.search(low): return '3 code: needs OK'
    if INERT.search(low) or low in ('readme.md','license','site.md','.gitignore','.gitattributes'): return '2 cannot run code'
    return '3 unknown type: needs OK'
prs = collections.defaultdict(list)
for line in open('files.tsv'):
    repo, n, f = line.rstrip('\n').split('\t'); prs[(repo, int(n))].append(f)
by = collections.Counter(); files = collections.Counter(); ex = collections.defaultdict(set)
for k, fs in prs.items():
    ls = [level(f) for f in fs]
    by[max(ls)[:1] + max(ls)[1:]] += 1
    for f, l in zip(fs, ls): files[l] += 1; ex[l].add(f)
print(len(prs), 'pull requests'); 
for l, c in sorted(by.items()): print(f'  {c:3d}  highest level: {l}')
print('files by level')
for l, c in sorted(files.items()): print(f'  {c:3d}  {l}:', ', '.join(sorted(ex[l])[:9]))
