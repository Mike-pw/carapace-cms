// Enhances the real, already-functional <form data-web3forms> markup
// site/contact-form.ts generates at build time — without this script, the
// form still works via a plain native POST + browser navigation to
// Web3Forms' own default thank-you page. This only upgrades that to an
// inline, no-navigation submit with a real success/error message in
// place, Web3Forms' own documented JSON response mode
// (Accept: application/json).
//
// The honeypot (a hidden checkbox named botcheck, always present — see
// site/contact-form.ts) needs no JS to work as spam protection; checked
// here purely to skip the real network request for an obviously-bot
// submission rather than to enforce anything security-relevant client-side.

function setStatus(form, message, isError) {
  const status = form.querySelector('[data-contact-form-status]');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('is-error', isError);
  status.classList.toggle('is-success', !isError);
  status.hidden = false;
}

async function submitContactForm(form) {
  const honeypot = form.querySelector('.contact-form-honeypot');
  if (honeypot instanceof HTMLInputElement && honeypot.checked) return;

  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton instanceof HTMLButtonElement) submitButton.disabled = true;

  try {
    const response = await fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { Accept: 'application/json' },
    });
    const result = await response.json().catch(() => null);
    if (response.ok && result?.success) {
      setStatus(form, result.message || "Thanks — your message has been sent.", false);
      form.reset();
    } else {
      setStatus(form, result?.message || 'Something went wrong. Please try again.', true);
    }
  } catch {
    setStatus(form, 'Something went wrong. Please try again.', true);
  } finally {
    if (submitButton instanceof HTMLButtonElement) submitButton.disabled = false;
  }
}

function setUpContactForm(form) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void submitContactForm(form);
  });
}

document.querySelectorAll('form[data-web3forms]').forEach(setUpContactForm);
