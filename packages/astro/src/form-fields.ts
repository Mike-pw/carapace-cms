/**
 * What a form is drawn from. In a file of its own, with nothing imported, so
 * the block registry can read it without pulling in the checks.
 */

/** The closed list of field types, and what each is in HTML. */
export const fieldTypes = ['text', 'email', 'phone', 'long-text', 'choice', 'checkbox', 'number', 'date', 'hidden'] as const;
export type FieldType = (typeof fieldTypes)[number];

/** A field, ready to draw. */
export interface DrawnField {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** For a choice: what the visitor reads, and what is sent. */
  options: { label: string; value: string }[];
  /** For a hidden field and a checkbox: what is sent. */
  value: string;
  autocomplete?: string;
}

/** A form, ready to draw. */
export interface DrawnForm {
  action: string;
  fields: DrawnField[];
  submit?: string;
  trap?: string;
  /** The hidden field that tells the form service where to send the visitor. */
  thanks?: { name: string; value: string };
  /** The site's own page a visitor lands on after sending, from the site's root: `/thanks/`. */
  thanksPage?: string;
  /**
   * A second place for the message when the first refuses it or can't be
   * reached: its address, and the fixed values it needs in place of the first's.
   * A form with one is sent by a script, and posts the plain way with scripts off.
   */
  fallback?: { action: string; fields: { name: string; value: string }[] };
}
