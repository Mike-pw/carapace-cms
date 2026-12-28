/**
 * Sending a form that has a fallback (SPEC.md, "A form's fallback"). This is
 * the one script a form can have, and only a form with a fallback gets it.
 * It sends what the plain form would send, to the same address. When that
 * address refuses the message or can't be reached, the same message goes to
 * the fallback, with a note that says the main form didn't take it. When
 * both fail, the visitor is told, and what they typed stays in the form.
 *
 * It runs in a browser, so it imports nothing.
 */

/** One field of a form as it is sent: its name and its value. */
export type Pair = readonly [name: string, value: string];

/** Everything about one sending of a form. */
export interface Sending {
  /** The form's own address, and the fallback's. */
  main: string;
  fallback: string;
  /** Every field of the form as the browser would send it, hidden ones included. */
  fields: readonly Pair[];
  /** The names of the fixed values that belong to the main address, such as its key. The fallback never gets them. */
  own: readonly string[];
  /** The fixed values the fallback needs in their place. */
  fallbackFields: readonly Pair[];
  /** What the owner reads with a message that reached the fallback. */
  note: string;
  /** The hidden field that asks the service to send the visitor on. A script reads the answer itself, so it is left out. */
  thanksField?: string | undefined;
  /** The trap a person never fills in. */
  trap?: string | undefined;
}

/** Sends the fields to an address. True when the service took the message. */
export type Post = (address: string, fields: readonly Pair[]) => Promise<boolean>;

/** The name of the field that carries the note to the fallback. */
export const noteField = 'carapace_note';

/** Where a message ended up: at the form's own address, at the fallback, or nowhere. */
export type Sent = 'main' | 'fallback' | 'failed';

export async function deliver(sending: Sending, post: Post): Promise<Sent> {
  const typed = sending.fields.filter(([name]) => name !== sending.thanksField);
  if (await post(sending.main, typed)) return 'main';
  // A filled trap is a robot. What the main service refused from one is not passed on.
  if (sending.trap !== undefined && typed.some(([name, value]) => name === sending.trap && value !== '')) return 'failed';
  const theirs = typed.filter(([name]) => !sending.own.includes(name) && name !== sending.trap);
  return (await post(sending.fallback, [...theirs, ...sending.fallbackFields, [noteField, sending.note]])) ? 'fallback' : 'failed';
}

/** How long a service gets to answer before the message goes to the fallback. */
const patience = 15_000;

/**
 * Sends the fields as a plain form does, and asks for the answer as data.
 * A service took the message when its answer says so in a way a script can
 * read: a 2xx answer that is JSON and names no failure (Web3Forms says
 * `"success": false`, Formspree `"ok": false` or `"errors"`), a 204, or a
 * redirect, which is how a service answers a plain form it has taken. Any
 * other answer counts as not taken, because a message that arrives twice
 * costs less than one that is lost.
 */
export const browserPost: Post = async (address, fields) => {
  try {
    const answer = await fetch(address, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams(fields.map(([name, value]) => [name, value])),
      // A redirect is not followed: its page is on a host the policy doesn't let a script reach.
      redirect: 'manual',
      signal: AbortSignal.timeout(patience),
    });
    if (answer.type === 'opaqueredirect' || (answer.status >= 300 && answer.status < 400) || answer.status === 204) return true;
    if (!answer.ok) return false;
    const said: unknown = await answer.json().catch(() => undefined);
    if (typeof said !== 'object' || said === null || Array.isArray(said)) return false;
    const { success, ok, error, errors } = said as Record<string, unknown>;
    return success !== false && ok !== false && !error && !errors;
  } catch {
    return false;
  }
};

const list = (text: string | null): unknown[] => {
  try {
    const read: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(read) ? read : [];
  } catch {
    return [];
  }
};

/**
 * Takes over the sending of every form on the page that has a fallback.
 * `go` moves the visitor to the thank-you page. Each form is taken once,
 * however often this runs. In a browser too old to send this way, nothing
 * is taken over, and the form posts the plain way.
 *
 * A field of a form shadows the form's own properties: one named `action`
 * makes `form.action` that field. So the form is only ever read through the
 * methods of its type, never through a property of its own.
 */
export function watchForms(page: Document, post: Post = browserPost, go: (address: string) => void = (address) => page.defaultView?.location.assign(address)): void {
  const view = page.defaultView;
  if (!view || (post === browserPost && (typeof fetch !== 'function' || typeof AbortSignal?.timeout !== 'function'))) return;
  const element = view.Element.prototype;
  const get = (form: Element, name: string): string | null => element.getAttribute.call(form, name);
  const find = <Found extends Element>(form: Element, selector: string): Found | null => element.querySelector.call(form, selector) as Found | null;
  for (const form of page.querySelectorAll<HTMLFormElement>('form[data-fallback]')) {
    if (get(form, 'data-watched') !== null) continue;
    element.setAttribute.call(form, 'data-watched', '');
    view.EventTarget.prototype.addEventListener.call(form, 'submit', (event) => {
      event.preventDefault();
      const status = find<HTMLElement>(form, '.form-status');
      const button = find<HTMLButtonElement>(form, 'button[type="submit"]');
      // One sending at a time: a second press while the first is on its way does nothing.
      if (get(form, 'data-sending') !== null) return;
      element.setAttribute.call(form, 'data-sending', '');
      // Not `disabled`, which would drop the keyboard's place on the page.
      button?.setAttribute('aria-disabled', 'true');
      if (status) status.textContent = '';
      const fields = [...new view.FormData(form)].flatMap(([name, value]): Pair[] => (typeof value === 'string' ? [[name, value]] : []));
      const over = (): void => {
        element.removeAttribute.call(form, 'data-sending');
        button?.removeAttribute('aria-disabled');
      };
      /** Says how it went, under the form, and takes the keyboard and a screen reader there. */
      const tell = (words: string | null): void => {
        over();
        if (!status) return;
        status.textContent = words ?? '';
        status.focus();
      };
      deliver(
        {
          main: new URL(get(form, 'action') ?? '', page.baseURI).href,
          fallback: get(form, 'data-fallback') ?? '',
          fields,
          own: list(get(form, 'data-own')).map(String),
          fallbackFields: list(get(form, 'data-fallback-fields')).flatMap((field): Pair[] => {
            const { name, value } = (field ?? {}) as { name?: unknown; value?: unknown };
            return typeof name === 'string' && typeof value === 'string' ? [[name, value]] : [];
          }),
          note: get(form, 'data-note') ?? '',
          thanksField: get(form, 'data-thanks-field') ?? undefined,
          trap: get(form, 'data-trap') ?? undefined,
        },
        post,
      )
        .catch((): Sent => 'failed')
        .then((sent) => {
          // What the visitor typed stays where it is.
          if (sent === 'failed') return tell(get(form, 'data-failed'));
          view.HTMLFormElement.prototype.reset.call(form);
          const thanks = get(form, 'data-thanks');
          // On the way to the thank-you page the form stays as it is, so a second press sends nothing.
          if (thanks) return go(thanks);
          tell(get(form, 'data-sent'));
        });
    });
  }
}
