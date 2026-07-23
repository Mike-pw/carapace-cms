import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { faqJsonLd } from '../structured-data.ts';
import { loadAdopterConfig } from '../resolve-override.ts';

const { SITE_NAME } = await loadAdopterConfig();

export interface RenderedAbout {
  html: string;
  jsonLdContents: string[];
}

// Placeholder content — a stand-in so the top nav has a real destination to
// preview against, not a filled-out About page. Replace with real copy
// whenever that's written. The FAQ items are placeholder too, but the
// FAQPage JSON-LD wiring around them is real — the pattern to copy when
// real FAQ copy replaces these.
const PLACEHOLDER_FAQS = [
  {
    question: `What is ${SITE_NAME}?`,
    answer: `${SITE_NAME} is a git-native CMS: content lives in a git repo, edits happen through an MCP server, and the site itself is a static build with no database and no CMS server to run.`,
  },
  {
    question: 'Do I need to run a database or a CMS server?',
    answer: 'No. Content is stored as files in a git repository, and the site is a static build — there is no server-side runtime serving requests for regular visitors.',
  },
  {
    question: 'How do edits get published?',
    answer: 'An author (human or AI agent) calls MCP tools to create or edit content, which commits directly to the content repository. Publishing merges the change and triggers a rebuild.',
  },
  {
    question: 'Why does the setup process need access to my GitHub account?',
    answer: `A single GitHub App is installed with write access to your content repository only — never the app repository your site's own code lives in. It's what lets edits (yours or an AI agent's) get committed and published, and it's the same credential that proves who you are when you sign in — it doesn't do anything with your GitHub account beyond those two things.`,
  },
  {
    question: 'Why does setup need access to my Cloudflare account?',
    answer: 'To create the handful of resources your site actually runs on — a KV namespace for sign-in sessions, the secrets your Workers need, and the deployments themselves. The access requested is scoped to exactly those things (account info, Workers, KV, and Pages), not blanket control over your whole Cloudflare account.',
  },
  {
    question: 'Why do I need to connect Cloudflare to GitHub separately?',
    answer: `That's a one-time step in Cloudflare's own dashboard, not something ${SITE_NAME} can do on your behalf — it's what lets Cloudflare pull your app repository and rebuild your site automatically every time something is published.`,
  },
  {
    question: "Why do I have to add the connector to Claude's settings myself?",
    answer: "Registering an MCP connector happens in Claude's own settings, not on any external site — there's no way for a setup flow to do that step for you. Everything before it is designed to get you to that one paste-and-click moment with nothing else left to configure.",
  },
];

export function renderAbout(canonicalUrl: string): RenderedAbout {
  const faqItems = PLACEHOLDER_FAQS.map(
    ({ question, answer }) => `<div class="faq-item">
<h3>${escapeHtml(question)}</h3>
<p>${escapeHtml(answer)}</p>
</div>`,
  ).join('\n');

  const body = `<main class="home" id="main-content" data-pagefind-body>
<h1>About</h1>
<p>This is placeholder copy for the About page — swap it out for the real thing whenever it's ready.</p>
<p>${escapeHtml(SITE_NAME)} is a git-native CMS: content lives in a git repo, edits happen through an MCP server, and the site itself is a static build with no database and no CMS server to run.</p>
<h2>FAQ</h2>
${faqItems}
</main>`;

  const jsonLdContents = [JSON.stringify(faqJsonLd(PLACEHOLDER_FAQS))];
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: `About — ${SITE_NAME}`,
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
