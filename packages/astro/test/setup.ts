// In CI, `carapace check` asks GitHub whether the repository's main branch is protected.
// The tests run the command on fixtures and read its exact output, so they run it as a person
// would, with no network. `protection.test.ts` covers the CI case with a GitHub of its own.
delete process.env.GITHUB_ACTIONS;
