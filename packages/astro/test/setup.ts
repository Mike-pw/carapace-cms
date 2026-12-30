// In CI, `carapace check` asks GitHub whether the repository's main branch is protected.
// The tests run the command on fixtures and read its exact output, so they run it as a person
// would, with no network. `protection.test.ts` covers the CI case with a GitHub of its own.
delete process.env.GITHUB_ACTIONS;

// `carapace check` asks npm whether a newer Carapace is out. The tests read its exact output
// and run with no network, so the question is off. `update-line.test.ts` covers it with an npm of its own.
process.env.CARAPACE_NO_UPDATE_LINE = '1';

// Run by hand, `carapace check` adds new addresses to the site's content/addresses.txt. The
// tests run it on fixtures in this repository, so that is off. `addresses.test.ts` covers it on copies.
process.env.CARAPACE_NO_ADDRESS_LIST = '1';
// The browser pass has tests of its own. Every other test that runs the check would start a Chrome.
process.env.CARAPACE_NO_BROWSER = '1';
