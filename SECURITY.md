# Reporting a security problem

If you find a way past one of Carapace's protections, please tell us in private first, so it can be fixed before anyone uses it.

Write to **security@performantweb.com**. Please don't open a public issue for it.

## What counts

- Content that runs code: at build, in `carapace check`, or in a visitor's browser.
- A change that gets past `carapace check` or the check on the built pages when it shouldn't.
- A change outside `content/` that the Carapace Guard lets through without the owner's approval.
- An approval the owner didn't give: a way to approve as someone else, or without signing in.
- Anything the guard keeps, logs or shows that it says it doesn't. [The privacy page](https://carapace-cms.com/privacy/) has the list.

## What helps

- The version of `@carapace-cms/astro`, from `package.json`.
- The smallest file or change that shows the problem.
- What you expected, and what happened.

## What to expect

Carapace is made by one developer. You'll get a reply, usually within a few days, and credit in the fix if you'd like it. There is no bounty.

## What is already known

[The security model](https://carapace-cms.com/docs/security-model/) says what each layer stops and what it doesn't. Two limits are written there and aren't new reports.

- Without the guard, the checks run from the change's own copy, so they stop a mistake and not a change to the checks themselves.
- An agent that drives the owner's own signed-in browser can click anything the owner can.
