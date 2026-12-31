/** Where pages live, from the site's root. Routing follows this folder. */
export const contentFolder = 'content';

/** The site's own stylesheet, from its root. It loads after Carapace's when the file is there. */
export const siteStylesFile = 'src/styles/custom.css';

/**
 * The site's theme, from its root: named values and fonts, and nothing else. It loads after Carapace's stylesheet
 * and before the site's own. A change to it passes by itself, since a name can't hide or move anything, and a
 * change to any other stylesheet waits for the owner (the levels of change).
 */
export const siteThemeFile = 'src/styles/theme.css';
