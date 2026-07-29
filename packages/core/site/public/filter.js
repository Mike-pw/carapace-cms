// Filter/search over a card list (ROADMAP.md Near-term, scoped and built
// 2026-07-29) — confirmed shape: both free-text match and an optional
// category attribute, one mechanism covering FAQ search and
// portfolio/category filtering alike. Deliberately not a new container
// tag: a stack/wrap gains this behavior via a plain `filter` boolean
// attribute (lib/sanitize.ts, lib/components.ts); direct children
// (typically card) opt into category filtering via their own `category`
// attribute. Two independent trigger mechanisms compose on the same
// target: filter-search (below) drives text matching; select-group's own
// select-option, when its target is a filter container, drives category
// matching instead of its usual show/hide-target behavior — see
// select-group.js's own import of applyFilters below, so that logic
// lives in exactly one place.
//
// filter-search never renders a raw <input> in sanitized content — the
// same "reserved tag IS the trust boundary" shape as toggle/counter, not
// contact-form/form-field's build-time-transform shape. This script
// creates a real <input type="search"> *inside* the custom element at
// runtime, so it stays pure client-side JS with no jsdom/build-time
// dependency — unlike video-embed/image-compare/contact-form, it carries
// no Preview Worker gap.

/**
 * Recomputes hidden state for every direct child of a filter-marked
 * container from its current category + text-query state together (both
 * conditions must pass) — shared by filter-search's own input handler and
 * select-group.js's filter-value branch, so the two triggers combine
 * instead of fighting each other.
 */
export function applyFilters(container) {
  const category = container.dataset.filterCategory || '';
  const query = (container.dataset.filterQuery || '').trim().toLowerCase();
  for (const child of container.children) {
    // A child with no category attribute at all always matches — it opted
    // out of category filtering entirely (describeComponents' own
    // documented contract for card's category), not "matches no category."
    const childCategory = child.getAttribute('category');
    const matchesCategory = !category || childCategory === null || childCategory === category;
    const matchesQuery = !query || (child.textContent || '').toLowerCase().includes(query);
    child.hidden = !(matchesCategory && matchesQuery);
  }
}

function setUpFilterSearch(el) {
  const targetRef = el.getAttribute('target');
  const target = targetRef ? document.querySelector(targetRef) : null;
  if (!target) return;

  const label = el.textContent.trim() || 'Search';
  el.textContent = '';
  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = label;
  input.setAttribute('aria-label', label);
  // A real, unique name — this input never submits anywhere (no <form>
  // involved), but a nameless/id-less <input> is still a real a11y/tooling
  // lint finding (some browser devtools flag it), and the target's own id
  // is already guaranteed unique per page (ELEMENT_ID_PATTERN validation).
  input.name = `filter-search-${targetRef.slice(1)}`;
  el.appendChild(input);

  input.addEventListener('input', () => {
    target.dataset.filterQuery = input.value;
    applyFilters(target);
  });
}

document.querySelectorAll('filter-search').forEach(setUpFilterSearch);
