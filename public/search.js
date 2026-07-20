// Site search (spec §10 Phase 2 item 8) — a thin hand-rolled UI over
// Pagefind's low-level runtime, not its prebuilt pagefind-ui bundle, so
// results match this site's own design tokens instead of a separate
// opinionated stylesheet. The Pagefind runtime (WASM + index) only loads
// on first interaction, not on every page view.

const input = document.querySelector('[data-site-search-input]');
const results = document.querySelector('[data-site-search-results]');

if (input && results) {
  let pagefindPromise;
  let debounceTimer;
  let requestId = 0;

  function loadPagefind() {
    pagefindPromise ??= import('/pagefind/pagefind.js').then(async (pagefind) => {
      await pagefind.init();
      return pagefind;
    });
    return pagefindPromise;
  }

  function renderResults(items) {
    if (items.length === 0) {
      results.innerHTML = '<li class="site-search-empty">No results</li>';
    } else {
      results.innerHTML = items
        .map(
          (item) =>
            `<li><a href="${item.url}">
<span class="site-search-result-title">${item.meta.title ?? item.url}</span>
<span class="site-search-result-excerpt">${item.excerpt}</span>
</a></li>`,
        )
        .join('');
    }
    results.hidden = false;
  }

  async function runSearch(query) {
    if (!query) {
      results.hidden = true;
      results.innerHTML = '';
      return;
    }

    const thisRequest = ++requestId;
    try {
      const pagefind = await loadPagefind();
      const search = await pagefind.search(query);
      if (thisRequest !== requestId) return; // a newer keystroke's search has since started

      const items = await Promise.all(search.results.slice(0, 8).map((r) => r.data()));
      if (thisRequest !== requestId) return;

      renderResults(items);
    } catch (err) {
      if (thisRequest !== requestId) return;
      // A silent failure here (a rejected promise nobody awaits) looks
      // identical to "no results" from the user's side — surfacing it
      // is what caught the missing wasm-unsafe-eval CSP source in the
      // first place, rather than it just looking like search was broken.
      console.error('Site search failed:', err);
      results.innerHTML = '<li class="site-search-empty">Search is unavailable right now</li>';
      results.hidden = false;
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const query = input.value.trim();
    debounceTimer = setTimeout(() => runSearch(query), 200);
  });

  // Warms the index as soon as the user shows intent, so the first real
  // search (after the debounce above) isn't also paying for the WASM
  // fetch+init. Errors are swallowed here deliberately — this is a fire-
  // and-forget prefetch, not a user-facing action; runSearch's own error
  // handling is what actually surfaces a failure once the user types.
  input.addEventListener('focus', () => loadPagefind().catch(() => {}), { once: true });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = '';
      results.hidden = true;
      results.innerHTML = '';
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-site-search]')) results.hidden = true;
  });
}
