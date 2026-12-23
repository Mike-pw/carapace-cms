// The pages in content/, for the files that list them: the RSS feed and llms.txt.
import { getCollection } from 'astro:content';

/** Every page a search engine or an agent may list. No drafts, nothing marked noindex. */
export const listedPages = () => getCollection('pages', ({ data }) => !data.draft && !data.noindex);

/** The address of a page. content/about.mdoc is /about/, content/blog/index.mdoc is /blog/. */
export const address = (page) => (page.id === 'index' ? '/' : `/${page.id.replace(/\/index$/, '')}/`);

/** Whether a page is in a folder of content/, or is that folder's own page. '/blog/' holds every post and the blog's front page. */
export const within = (page, folder) => address(page).startsWith(folder);
