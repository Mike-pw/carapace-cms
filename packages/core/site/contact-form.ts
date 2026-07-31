import { JSDOM } from 'jsdom';

/**
 * ROADMAP.md Near-term, scoped 2026-07-29 — `<contact-form>` wrapping
 * `<form-field>` children is the safe, inert markup the sanitizer allows
 * (lib/sanitize.ts); this is the other half, run at build time, same
 * "safe input authored, real output generated downstream" shape as
 * site/embeds.ts's video-embed -> iframe transform. Unlike image-compare,
 * there's no existing pipeline to feed into — this expands directly into
 * a real, standard `<form>`/`<input>`/`<textarea>`/`<select>`, the exact
 * markup the sanitizer permanently rejects when authored directly.
 *
 * Build-time (not a runtime custom element, unlike toggle/select-group)
 * on purpose: the baseline form has to work even before
 * site/public/contact-form.js has loaded or run — a real
 * `<form action="https://api.web3forms.com/submit" method="POST">`
 * natively POSTs and Web3Forms redirects to its own default thank-you
 * page on its own, no script required for that path. contact-form.js
 * then *enhances* this already-functional form with an inline AJAX
 * submit (no page navigation, inline success/error message) rather than
 * generating the form's baseline behavior itself — the same
 * progressive-enhancement posture as this project's other native-first
 * choices (CSS interpolate-size for the docs sidebar, native `<details>`
 * for accordions). This is not a "no JavaScript" site — toggle.js,
 * counter.js, reveal.js and now contact-form.js are all real,
 * package-authored client-side behavior the site ships deliberately.
 * What's actually restricted is *authored content*: an MCP agent (or a
 * post's own HTML) can never write a `<script>` tag or an `on*` handler
 * of its own — every bit of client-side behavior content can reach for
 * is one of these vetted, reviewed primitives, not arbitrary script.
 *
 * accessKey (the sitewide default) comes from the `site` singleton's own
 * web3formsAccessKey (lib/site.ts), read once by site/build.ts and
 * threaded in here — not looked up by this function itself (pure, no
 * I/O, same contract as processVideoEmbeds/processImageCompare). A
 * `<contact-form access-key="...">` can override it per-instance
 * (2026-07-30 — real gap: a single sitewide key meant every form on the
 * site routed to the same inbox, with no way to send e.g. a Sales form
 * and a Support form to different Web3Forms destinations). With no key
 * available either way, every `<contact-form>` on the page is left as
 * its original, inert, un-transformed element (invisible — an
 * unrecognized custom element — not broken) rather than emitting a form
 * that can never submit anywhere: the same "leave it alone rather than
 * guess" posture isValidVideoEmbed's exclusiveFilter already uses for a
 * malformed video-embed, applied one step earlier since this isn't a
 * per-field validity question but a whole-page configuration one.
 *
 * Each form-field's own text content becomes its visible `<label>` —
 * same "content is the label" convention toggle/counter already use —
 * except `hidden`, which has no visible label at all (its `value`
 * attribute is the only thing that matters). `type`/`name` are
 * re-validated here rather than just trusted from the sanitizer, same
 * "this function's own contract doesn't assume that" posture every
 * other build-time transform in this codebase already follows.
 *
 * An unconditional honeypot (a checkbox named `botcheck`, Web3Forms' own
 * documented convention) ships on every form with no author-facing
 * attribute — invisible to real visitors (`.contact-form-honeypot` in
 * site/styles/globals.css), unreachable by keyboard (`tabindex="-1"`),
 * and skipped by assistive tech (`aria-hidden="true"`) so it's a pure
 * bot trap, not an accessibility hazard the way a merely visually-hidden
 * (but still focusable/announced) field would be.
 */

const ALLOWED_FORM_FIELD_TYPES = new Set(['text', 'email', 'textarea', 'select', 'hidden']);
const FORM_FIELD_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;

function isValidFormField(type: string, name: string, options: string | null, value: string | null): boolean {
  if (!ALLOWED_FORM_FIELD_TYPES.has(type)) return false;
  if (!name || !FORM_FIELD_NAME_PATTERN.test(name)) return false;
  if (type === 'select') {
    const parsed = (options ?? '').split(',').map((o) => o.trim()).filter(Boolean);
    if (parsed.length === 0) return false;
  }
  if (type === 'hidden' && !value?.trim()) return false;
  return true;
}

export function processContactForm(html: string, accessKey: string | undefined, turnstileSiteKey?: string): string {
  if (!html.includes('<contact-form')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  let formIndex = 0;
  for (const el of Array.from(document.querySelectorAll('contact-form'))) {
    // Real gap found live: web3formsAccessKey used to be a single
    // sitewide value, so every form on the site routed to the same
    // inbox — no way to send a Sales form and a Support form to
    // different destinations, a real thing Web3Forms itself supports
    // (different keys, different inboxes, one account). access-key
    // (below) is the per-instance override; the sitewide default still
    // applies whenever it's omitted.
    const instanceKey = el.getAttribute('access-key')?.trim() || accessKey;
    if (!instanceKey?.trim()) continue;

    const form = document.createElement('form');
    form.className = 'contact-form';
    form.setAttribute('action', 'https://api.web3forms.com/submit');
    form.setAttribute('method', 'POST');
    form.setAttribute('data-web3forms', '');

    const accessKeyInput = document.createElement('input');
    accessKeyInput.type = 'hidden';
    accessKeyInput.name = 'access_key';
    accessKeyInput.value = instanceKey;
    form.appendChild(accessKeyInput);

    const honeypot = document.createElement('input');
    honeypot.type = 'checkbox';
    honeypot.name = 'botcheck';
    honeypot.className = 'contact-form-honeypot';
    honeypot.tabIndex = -1;
    honeypot.setAttribute('autocomplete', 'off');
    honeypot.setAttribute('aria-hidden', 'true');
    form.appendChild(honeypot);

    let fieldIndex = 0;
    for (const child of Array.from(el.children)) {
      if (child.tagName !== 'FORM-FIELD') {
        form.appendChild(child);
        continue;
      }

      const type = child.getAttribute('type') ?? '';
      const name = child.getAttribute('name') ?? '';
      const options = child.getAttribute('options');
      const value = child.getAttribute('value');
      if (!isValidFormField(type, name, options, value)) continue;

      if (type === 'hidden') {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value ?? '';
        form.appendChild(input);
        continue;
      }

      const fieldId = `contact-form-${formIndex}-field-${fieldIndex}`;
      fieldIndex += 1;

      const wrapper = document.createElement('div');
      wrapper.className = 'contact-form-field';

      const label = document.createElement('label');
      label.htmlFor = fieldId;
      label.textContent = child.textContent?.trim() || name;
      wrapper.appendChild(label);

      const required = child.hasAttribute('required');
      let control: HTMLElement;
      if (type === 'textarea') {
        control = document.createElement('textarea');
      } else if (type === 'select') {
        const select = document.createElement('select');
        for (const option of (options ?? '').split(',').map((o) => o.trim()).filter(Boolean)) {
          const optionEl = document.createElement('option');
          optionEl.value = option;
          optionEl.textContent = option;
          select.appendChild(optionEl);
        }
        control = select;
      } else {
        const input = document.createElement('input');
        input.type = type;
        control = input;
      }
      control.id = fieldId;
      control.setAttribute('name', name);
      if (required) control.setAttribute('required', '');
      wrapper.appendChild(control);

      form.appendChild(wrapper);
    }

    if (turnstileSiteKey?.trim()) {
      // Cloudflare's own Turnstile script (loaded conditionally by
      // layout.default.ts, only when this class is actually present —
      // see that file's own comment) auto-renders a real widget into any
      // element carrying this exact class + data-sitekey, the same
      // implicit-render convention Turnstile documents. It creates its
      // own hidden `cf-turnstile-response` input once solved — Web3Forms
      // reads that automatically; nothing else here needs to know about
      // it. The secret key that actually verifies a solve lives in the
      // Web3Forms dashboard, not this repo — see lib/site.ts's own
      // comment on turnstileSiteKey for why that keeps this static.
      const turnstile = document.createElement('div');
      turnstile.className = 'cf-turnstile';
      turnstile.setAttribute('data-sitekey', turnstileSiteKey);
      form.appendChild(turnstile);
    }

    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'contact-form-submit button-primary';
    submit.textContent = 'Send';
    form.appendChild(submit);

    const status = document.createElement('p');
    status.className = 'contact-form-status';
    status.setAttribute('data-contact-form-status', '');
    status.setAttribute('role', 'status');
    status.hidden = true;
    form.appendChild(status);

    el.replaceWith(form);
    formIndex += 1;
  }

  return document.body.innerHTML;
}
