import { layout } from './layout.ts';

export function renderNotFound(basePath: string): string {
  const body = `<main class="home">
<h1>Page not found</h1>
<p><a href="${basePath}/">Back home</a></p>
</main>`;

  return layout('Not found — Carapace', body, basePath, ['/home.css']);
}
