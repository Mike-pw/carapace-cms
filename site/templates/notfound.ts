import { layout } from './layout.ts';

export function renderNotFound(): string {
  const body = `<main class="home">
<h1>Page not found</h1>
<p><a href="/">Back home</a></p>
</main>`;

  return layout('Not found — Carapace', body, ['/home.css']);
}
