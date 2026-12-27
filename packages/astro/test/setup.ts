// In CI, `carapace check` asks GitHub whether the repository's main branch is protected.
// The tests run the command on fixtures and read its exact output, so they run it as a person
// would, with no network. `protection.test.ts` covers the CI case with a GitHub of its own.
delete process.env.GITHUB_ACTIONS;

// `carapace check` asks npm whether a newer Carapace is out. The tests read its exact output
// and run with no network, so the question is off. `update-line.test.ts` covers it with an npm of its own.
process.env.CARAPACE_NO_UPDATE_LINE = '1';
