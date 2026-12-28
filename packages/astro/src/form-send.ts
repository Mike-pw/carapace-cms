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
 * A service took the message when it answers with a 2xx status and its
 * answer doesn't say otherwise: Web3Forms says `"success": false`, and
 * Formspree `"ok": false`.
 */
export const browserPost: Post = async (address, fields) => {
  try {
    const answer = await fetch(address, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams(fields.map(([name, value]) => [name, value])),
      signal: AbortSignal.timeout(patience),
    });
    if (!answer.ok) return false;
    const said = (await answer.json().catch(() => undefined)) as { success?: unknown; ok?: unknown } | undefined;
    return !(said && typeof said === 'object' && (said.success === false || said.ok === false));
  } catch {
    return false;
  }
};

const list = (text: string | undefined): unknown[] => {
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
 * however often this runs.
 */
export function watchForms(page: Document, post: Post = browserPost, go: (address: string) => void = (address) => page.defaultView?.location.assign(address)): void {
  for (const form of page.querySelectorAll<HTMLFormElement>('form[data-fallback]')) {
    if (form.dataset.watched !== undefined) continue;
    form.dataset.watched = '';
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const status = form.querySelector<HTMLElement>('.form-status');
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      // One sending at a time: a second press while the first is on its way does nothing.
      if (form.dataset.sending !== undefined) return;
      form.dataset.sending = '';
      if (button) button.disabled = true;
      if (status) status.textContent = '';
      // The page's own FormData, so the form is read by the window it belongs to.
      const Data = page.defaultView?.FormData ?? FormData;
      const fields = [...new Data(form)].flatMap(([name, value]): Pair[] => (typeof value === 'string' ? [[name, value]] : []));
      void deliver(
        {
          main: form.action,
          fallback: form.dataset.fallback ?? '',
          fields,
          own: list(form.dataset.own).map(String),
          fallbackFields: list(form.dataset.fallbackFields).flatMap((field): Pair[] => {
            const { name, value } = (field ?? {}) as { name?: unknown; value?: unknown };
            return typeof name === 'string' && typeof value === 'string' ? [[name, value]] : [];
          }),
          note: form.dataset.note ?? '',
          thanksField: form.dataset.thanksField,
          trap: form.dataset.trap,
        },
        post,
      ).then((sent) => {
        delete form.dataset.sending;
        if (button) button.disabled = false;
        if (sent === 'failed') {
          // What the visitor typed stays where it is.
          if (status) status.textContent = form.dataset.failed ?? '';
          return;
        }
        if (form.dataset.thanks) {
          go(form.dataset.thanks);
          return;
        }
        form.reset();
        if (status) status.textContent = form.dataset.sent ?? '';
      });
    });
  }
}
