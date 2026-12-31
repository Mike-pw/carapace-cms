// The guard's only way to write a log line, and the only file that touches
// the console. A test fails if any other file does.
//
// A line holds the kind of event, the installation's number, the outcome and
// the time taken. It never holds a payload, a token, a title, a file path or
// a name, so the four arguments are typed to make that hard to get wrong:
// `kind` and `outcome` are picked from fixed lists, and the rest are numbers.

export type Kind =
  | 'webhook'
  | 'webhook.pull_request'
  | 'yes.page'
  | 'yes.callback'
  | 'yes.review'
  | 'yes.approve'
  | 'install.callback'
  | 'proof'
  | 'error';

export type Outcome =
  | 'bad-signature'
  | 'not-json'
  | 'ignored'
  | 'passed'
  | 'held'
  | 'held-empty'
  | 'held-fork'
  | 'held-search'
  | 'waiting'
  | 'bad-token'
  | 'bad-body'
  | 'not-installed'
  | 'not-needed'
  | 'refused'
  | 'job-not-done'
  | 'refused-too-big'
  | 'other-base'
  | 'moved'
  | 'check-refused'
  | 'bad-link'
  | 'shown'
  | 'step'
  | 'sign-in-again'
  | 'no-sign-in'
  | 'miss-code'
  | 'miss-app'
  | 'miss-limit-429'
  | 'miss-limit-403'
  | 'miss-limit-word'
  | 'miss-limit-user'
  | 'miss-user'
  | 'miss-other'
  | 'remembered'
  | 'second-ask'
  | 'may'
  | 'may-not'
  | 'stale-commit'
  | 'yes'
  | 'installed'
  | 'github-failed'
  | 'not-set-up'
  | 'crashed';

export function log(kind: Kind, installation: number | null, outcome: Outcome, ms: number): void {
  console.log(JSON.stringify({ kind, installation, outcome, ms }));
}
