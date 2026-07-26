// Copy-to-clipboard on code blocks — already a spec candidate, confirmed
// as the highest-value next component for a dev-tool audience (real field
// feedback, 2026-07-25/26). No build-time HTML transform needed (unlike
// video-embed): every <pre> already renders as real content straight
// through the sanitizer, so this just decorates what's already on the
// page at load time, same "declarative tag, small package-shipped script
// interprets it" shape as search.js above.

document.querySelectorAll('pre').forEach((pre) => {
  const code = pre.querySelector('code') ?? pre;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'code-copy-button';
  button.textContent = 'Copy';
  button.setAttribute('aria-label', 'Copy code to clipboard');

  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      button.textContent = 'Copied!';
    } catch {
      button.textContent = 'Copy failed';
    }
    clearTimeout(button._resetTimer);
    button._resetTimer = setTimeout(() => {
      button.textContent = 'Copy';
    }, 2000);
  });

  pre.classList.add('has-copy-button');
  pre.appendChild(button);
});
