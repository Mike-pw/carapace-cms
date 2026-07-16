import { escapeHtml } from '../html.ts';

export function layout(
  title: string,
  body: string,
  basePath: string,
  extraStyles: string[] = [],
): string {
  const styleLinks = ['/globals.css', '/header.css', ...extraStyles]
    .map((href) => `<link rel="stylesheet" href="${basePath}${href}">`)
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="A git-native, MCP-driven blog.">
${styleLinks}
</head>
<body>
<header class="site-header">
<a href="${basePath}/">Carapace</a>
</header>
${body}
</body>
</html>
`;
}
