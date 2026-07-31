import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processContactForm } from './contact-form.ts';

const ACCESS_KEY = 'a-real-looking-access-key';

describe('processContactForm', () => {
  it('leaves html with no contact-form untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processContactForm(html, ACCESS_KEY), html);
  });

  it('leaves every contact-form untransformed when no access key is configured', () => {
    // jsdom's own serializer normalizes a bare boolean attribute to
    // attr="" on any round-trip through it (same mechanism embeds.ts/
    // image-compare.ts already rely on) — semantically identical HTML,
    // not a functional change, so the element itself stays untransformed
    // even though its exact string form isn't byte-identical.
    const html = '<contact-form><form-field type="text" name="name" required="">Your name</form-field></contact-form>';
    assert.equal(processContactForm(html, undefined), html);
    assert.equal(processContactForm(html, ''), html);
    assert.equal(processContactForm(html, '   '), html);
    assert.doesNotMatch(processContactForm(html, undefined), /<form[ >]/);
  });

  it('expands a contact-form into a real <form> posting to Web3Forms with the configured access key', () => {
    const html = '<contact-form><form-field type="email" name="email" required>Your email</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.doesNotMatch(result, /<contact-form/); // the original tag is gone, not just decorated
    assert.match(result, /<form[^>]*action="https:\/\/api\.web3forms\.com\/submit"/);
    assert.match(result, /<form[^>]*method="POST"/);
    assert.match(result, new RegExp(`name="access_key" value="${ACCESS_KEY}"`));
  });

  it('uses a per-instance access-key attribute instead of the sitewide default when present', () => {
    const html = '<contact-form access-key="per-form-key"><form-field type="email" name="email" required>Your email</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /name="access_key" value="per-form-key"/);
    assert.doesNotMatch(result, new RegExp(`value="${ACCESS_KEY}"`));
  });

  it('falls back to the sitewide default when access-key is not set on this instance', () => {
    const html = '<contact-form><form-field type="email" name="email" required>Your email</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, new RegExp(`name="access_key" value="${ACCESS_KEY}"`));
  });

  it('transforms the form using a per-instance access-key even when no sitewide default is configured', () => {
    const html = '<contact-form access-key="per-form-key"><form-field type="email" name="email" required>Your email</form-field></contact-form>';
    const result = processContactForm(html, undefined);
    assert.doesNotMatch(result, /<contact-form/);
    assert.match(result, /name="access_key" value="per-form-key"/);
  });

  it('handles multiple contact-forms with independent access-key overrides on the same page', () => {
    const html =
      '<contact-form access-key="sales-key"><form-field type="email" name="email">Email</form-field></contact-form>' +
      '<contact-form access-key="support-key"><form-field type="email" name="email">Email</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /name="access_key" value="sales-key"/);
    assert.match(result, /name="access_key" value="support-key"/);
  });

  it('always includes an unconditional honeypot field, with no author-facing attribute for it', () => {
    const html = '<contact-form><form-field type="text" name="name" required>Your name</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /name="botcheck"/);
    assert.match(result, /class="contact-form-honeypot"/);
    assert.match(result, /aria-hidden="true"/);
  });

  it('renders text/email/textarea fields as real labeled inputs, using the field\'s text content as the label', () => {
    const html =
      '<contact-form>' +
      '<form-field type="text" name="name" required>Your name</form-field>' +
      '<form-field type="textarea" name="message">Your message</form-field>' +
      '</contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /<label[^>]*>Your name<\/label>/);
    assert.match(result, /<input type="text"[^>]*name="name"[^>]*required/);
    assert.match(result, /<label[^>]*>Your message<\/label>/);
    assert.match(result, /<textarea[^>]*name="message"/);
  });

  it('renders a select field with one <option> per comma-separated value in options', () => {
    const html = '<contact-form><form-field type="select" name="topic" options="Sales, Support, General">Topic</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /<select[^>]*name="topic"/);
    assert.match(result, /<option value="Sales">Sales<\/option>/);
    assert.match(result, /<option value="Support">Support<\/option>/);
    assert.match(result, /<option value="General">General<\/option>/);
  });

  it('renders a hidden field as a real hidden input with no visible label, ignoring its text content', () => {
    const html = '<contact-form><form-field type="hidden" name="source" value="pricing-page">ignored</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /<input type="hidden" name="source" value="pricing-page">/);
    assert.doesNotMatch(result, /ignored/);
  });

  it('passes non-form-field children (e.g. a description paragraph) through untouched', () => {
    const html = '<contact-form><p>Questions? Reach out.</p><form-field type="text" name="name" required>Your name</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /<p>Questions\? Reach out\.<\/p>/);
  });

  it('skips an invalid form-field rather than guessing, same as sanitize-html would already have stripped', () => {
    // Shouldn't normally reach this function post-sanitization, but the
    // function's own contract doesn't assume that — see its own comment.
    const html = '<contact-form><form-field type="text" name="Not A Valid Name" required>x</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.doesNotMatch(result, /Not A Valid Name/);
  });

  it('handles multiple contact-forms on the same page independently, with non-colliding field ids', () => {
    const html =
      '<contact-form><form-field type="text" name="name" required>Name</form-field></contact-form>' +
      '<contact-form><form-field type="email" name="email" required>Email</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /contact-form-0-field-0/);
    assert.match(result, /contact-form-1-field-0/);
  });

  it('adds no Turnstile widget when turnstileSiteKey is not configured — the honeypot-only free default', () => {
    const html = '<contact-form><form-field type="text" name="name" required>Your name</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.doesNotMatch(result, /cf-turnstile/);
  });

  it('adds a Turnstile widget with the configured site key when opted in', () => {
    const html = '<contact-form><form-field type="text" name="name" required>Your name</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY, '0x4AAAAAAA-site-key');
    assert.match(result, /<div class="cf-turnstile" data-sitekey="0x4AAAAAAA-site-key">/);
  });

  it('adds a submit button and a status element for the runtime script to fill in', () => {
    const html = '<contact-form><form-field type="text" name="name" required>Your name</form-field></contact-form>';
    const result = processContactForm(html, ACCESS_KEY);
    assert.match(result, /<button type="submit" class="contact-form-submit button-primary">Send<\/button>/);
    assert.match(result, /data-contact-form-status/);
  });
});
