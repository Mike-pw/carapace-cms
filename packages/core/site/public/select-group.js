// The one-of-many counterpart to toggle.js's boolean state (spec item
// 14's ranked backlog, generalized 2026-07-27) — a `<select-group>` of
// `<select-option>` children, exactly one active at a time. Each option
// can carry the same `target` id-reference toggle does, so selecting one
// shows its linked panel and hides every sibling's — this is Tabs, a
// segmented control, or filter pills, depending only on how the author
// styles/arranges the targets, not a different component per use case.
//
// role="radiogroup"/"radio" (not "button", unlike toggle.js) — this really
// is a mutually-exclusive one-of-many choice, and radiogroup is the ARIA
// pattern built for exactly that. Full roving-tabindex arrow-key
// navigation (the complete native-radio keyboard pattern) is a known,
// deliberate simplification not built here — Tab-to-focus plus
// Enter/Space-to-activate on each option works today, arrow-key
// navigation between options in a group is real follow-up work, not
// silently assumed done.
//
// Initial selection, same priority order as toggle.js: a `remember`d
// choice (if one exists in localStorage) wins; otherwise, whichever
// option's target isn't `hidden` (if any option has a target); otherwise
// whichever option carries `open`; otherwise the first option.

function selectOption(group, options, chosen, rememberKey) {
  for (const option of options) {
    const active = option === chosen;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-checked', String(active));
    const targetRef = option.getAttribute('target');
    if (targetRef) {
      const target = document.querySelector(targetRef);
      if (target) target.hidden = !active;
    }
  }
  if (rememberKey) {
    const key = chosen.getAttribute('target') ?? String(options.indexOf(chosen));
    localStorage.setItem(`carapace:select-group:${rememberKey}`, key);
  }
}

function findInitialOption(options, rememberKey) {
  const remembered = rememberKey ? localStorage.getItem(`carapace:select-group:${rememberKey}`) : null;
  if (remembered !== null) {
    const byTarget = options.find((o) => o.getAttribute('target') === remembered);
    if (byTarget) return byTarget;
    const byIndex = options[Number(remembered)];
    if (byIndex) return byIndex;
  }

  const hasTargets = options.some((o) => o.getAttribute('target'));
  if (hasTargets) {
    const visible = options.find((o) => {
      const targetRef = o.getAttribute('target');
      const target = targetRef ? document.querySelector(targetRef) : null;
      return target && !target.hidden;
    });
    if (visible) return visible;
  }

  return options.find((o) => o.hasAttribute('open')) ?? options[0];
}

function setUpSelectGroup(group) {
  const options = [...group.children].filter((el) => el.tagName === 'SELECT-OPTION');
  if (options.length === 0) return;

  const rememberKey = group.getAttribute('remember');
  group.setAttribute('role', 'radiogroup');

  for (const option of options) {
    option.setAttribute('role', 'radio');
    option.tabIndex = 0;
    const activate = () => selectOption(group, options, option, rememberKey);
    option.addEventListener('click', activate);
    option.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  }

  selectOption(group, options, findInitialOption(options, rememberKey), null);
}

document.querySelectorAll('select-group').forEach(setUpSelectGroup);
