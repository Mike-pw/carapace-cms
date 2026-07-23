import { layout } from './layout.default.ts';

export function renderNotFound(): string {
  const body = `<main class="home" id="main-content">
<h1>Page not found</h1>
<p><a href="/">Back home</a></p>
</main>`;

  return layout({ title: 'Not found — Carapace', body, extraStyles: ['/home.css'] });
}
