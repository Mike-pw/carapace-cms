/**
 * A button that switches the site between its light and its dark colours. A theme writes its dark
 * colours for a device set to dark, in `@media (prefers-color-scheme: dark) { :root { } }`, and that
 * stays the whole of what a theme writes. This reads the two sets from the page's own stylesheets
 * and sets the one the visitor picked on the page itself, so a theme needs nothing new and the
 * stylesheet is not written twice.
 *
 * It runs in the browser, imports nothing and holds no word. With no script the button stays hidden
 * and the page follows the device, as it always did. The choice is kept in the browser, for this
 * site only, and only once the visitor has made one.
 */

export type Look = 'light' | 'dark';

/** Where the choice is kept. Nothing is kept for a visitor who follows their device. */
export const storedAs = 'carapace-colours';

/** As much of a stylesheet's rule as this reads, so a test can hand it plain objects. */
interface Declared {
  readonly length: number;
  item(index: number): string;
  getPropertyValue(name: string): string;
}
interface Rule {
  selectorText?: string;
  style?: Declared;
  conditionText?: string;
  media?: { mediaText: string };
  cssRules?: ArrayLike<Rule>;
}
interface Sheet {
  readonly cssRules: ArrayLike<Rule>;
}

const isRoot = (rule: Rule): boolean => (rule.selectorText ?? '').split(',').some((selector) => selector.trim() === ':root');
const isDark = (rule: Rule): boolean => /prefers-color-scheme\s*:\s*dark/.test(rule.conditionText ?? rule.media?.mediaText ?? '');

function into(held: Map<string, string>, rule: Rule): void {
  const { style } = rule;
  if (!style) return;
  for (let index = 0; index < style.length; index += 1) {
    const name = style.item(index);
    if (name.startsWith('--')) held.set(name, style.getPropertyValue(name).trim());
  }
}

/**
 * The theme's values as the stylesheets give them: every `--name` on `:root` for every visitor, and
 * the ones set again for a device set to dark. A later line wins, as in a browser. A stylesheet from
 * another address can't be read, and is passed over.
 */
export function themeOf(sheets: Iterable<Sheet>): { light: Map<string, string>; dark: Map<string, string> } {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  for (const sheet of sheets) {
    let rules: ArrayLike<Rule>;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (isRoot(rule)) into(light, rule);
      else if (isDark(rule)) for (const inner of Array.from(rule.cssRules ?? [])) if (isRoot(inner)) into(dark, inner);
    }
  }
  return { light, dark };
}

/**
 * What to set on the page for a choice, on a device set to `device`: nothing when they agree, and
 * otherwise each name the dark set holds, with its value in the look that was picked.
 */
export function overrides(picked: Look | undefined, device: Look, theme: { light: Map<string, string>; dark: Map<string, string> }): Map<string, string> {
  const set = new Map<string, string>();
  if (!picked || picked === device) return set;
  for (const [name, value] of theme.dark) {
    const to = picked === 'dark' ? value : theme.light.get(name);
    if (to !== undefined && to !== '') set.set(name, to);
  }
  return set;
}

export function watchColourSwitch(root: Document): void {
  const view = root.defaultView;
  const holder = root.querySelector<HTMLElement>('.colour-switch');
  const button = holder?.querySelector<HTMLButtonElement>('button');
  if (!view || !holder || !button || typeof view.matchMedia !== 'function') return;
  const page = root.documentElement;
  const device = view.matchMedia('(prefers-color-scheme: dark)');
  const theme = themeOf(Array.from(root.styleSheets) as unknown as Sheet[]);
  // A theme with no dark colours has nothing to switch to, so the button stays hidden.
  if (theme.dark.size === 0) return;

  const stored = (): Look | undefined => {
    try {
      const value = view.localStorage.getItem(storedAs);
      return value === 'light' || value === 'dark' ? value : undefined;
    } catch {
      // No storage: the choice lasts for this page.
      return undefined;
    }
  };
  const store = (look: Look | undefined): void => {
    try {
      if (look) view.localStorage.setItem(storedAs, look);
      else view.localStorage.removeItem(storedAs);
    } catch {
      // The colours still changed.
    }
  };

  let picked = stored();
  let set: string[] = [];
  const draw = (): void => {
    const of: Look = device.matches ? 'dark' : 'light';
    for (const name of set) page.style.removeProperty(name);
    const next = overrides(picked, of, theme);
    for (const [name, value] of next) page.style.setProperty(name, value);
    set = [...next.keys()];
    // The browser's own parts follow: form fields, scroll bars.
    if (next.size > 0) page.style.setProperty('color-scheme', picked ?? of);
    else page.style.removeProperty('color-scheme');
    button.setAttribute('aria-pressed', String((picked ?? of) === 'dark'));
  };

  draw();
  holder.hidden = false;
  button.addEventListener('click', () => {
    const of: Look = device.matches ? 'dark' : 'light';
    const to: Look = (picked ?? of) === 'dark' ? 'light' : 'dark';
    // Back to what the device is set to means following it again, so nothing is kept.
    picked = to === of ? undefined : to;
    store(picked);
    draw();
  });
  // The device changes its setting while the page is open, at sunset for one.
  device.addEventListener?.('change', draw);
}
