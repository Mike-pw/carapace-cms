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
}
