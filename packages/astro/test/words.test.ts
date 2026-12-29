import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { toMarkdown } from '../src/markdown.js';
import { registry } from '../src/registry/index.js';
import { settingsFile } from '../src/settings-file.js';
import { daysSaid } from '../src/site.js';
import { defaultWords, siteWords, type Word } from '../src/words.js';

const french: Record<Word, string> = {
  skip: 'Aller au contenu',
  home: 'accueil',
  homePage: 'Accueil',
  menu: 'Principal',
  footerMenu: 'Pied de page',
  menuButton: 'Menu',
  notice: 'Annonce',
  breadcrumb: 'Fil d’Ariane',
  onThisPage: 'Sur cette page',
  inThisSection: 'Dans cette rubrique',
  sectionLink: 'Lien vers cette section',
  published: 'Publié le',
  updated: 'Mis à jour le',
  builtWith: 'Créé avec',
  to: 'à',
  Mon: 'lun',
  Tue: 'mar',
  Wed: 'mer',
  Thu: 'jeu',
  Fri: 'ven',
  Sat: 'sam',
  Sun: 'dim',
  send: 'Envoyer',
  leaveEmpty: 'Laissez ce champ vide',
  captions: 'Sous-titres',
  readMore: 'Lire la suite',
  close: 'Fermer',
  countOf: '{n} sur {total}',
  fullScreen: 'Plein écran',
  linkCopied: 'Lien copié',
  darkColours: 'Couleurs sombres',
  copyCode: 'Copier',
  codeCopied: 'Copié',
  filterNone: 'Aucun résultat',
  formSent: 'Merci. Votre message est parti.',
  formFailed: 'Désolé, votre message n’est pas parti. Réessayez dans un instant.',
  formNote: 'Le formulaire principal a refusé ce message.',
  pages: 'Pages',
  previous: 'Précédent',
  next: 'Suivant',
  page: 'Page',
  directions: 'Itinéraire',
  note: 'Remarque',
  tip: 'Astuce',
  warning: 'Attention',
  error: 'Important',
  formAsks: 'Un formulaire sur cette page demande :',
  formHere: 'Cette page a un formulaire.',
  formButton: 'Son bouton dit',
  required: 'obligatoire',
  oneOf: 'au choix',
};

describe('the site’s language and words, from content/site.json', () => {
  test('a site that says nothing is in English, with Carapace’s own words', () => {
    expect(siteWords(undefined)).toEqual({ lang: 'en', words: defaultWords });
    expect(siteWords({ name: 'My site' })).toEqual({ lang: 'en', words: defaultWords });
  });

  test('a site sets its language and any of the words, and keeps Carapace’s for the rest', () => {
    const { lang, words } = siteWords({ lang: 'pt-BR', words: { send: 'Enviar' } });
    expect(lang).toBe('pt-BR');
    expect(words.send).toBe('Enviar');
    expect(words.skip).toBe('Skip to content');
  });

  test.each([
    [{ lang: 'French' }, 'content/site.json: "lang" must be a language tag, such as "lang": "fr" or "lang": "pt-BR".'],
    [{ lang: 12 }, '"lang" must be a language tag'],
    [{ words: ['Envoyer'] }, '"words" must be an object, such as "words": { "send": "Envoyer" }.'],
    [{ words: { sendd: 'Envoyer' } }, '"words" has "sendd", and Carapace writes no such word. Did you mean "send"?'],
    [{ words: { send: '' } }, '"words" needs text for "send", such as "send": "Send".'],
  ])('%j stops the build in plain words', (raw, message) => {
    expect(() => siteWords(raw)).toThrow(message);
  });

  test('opening days are said in the site’s words', () => {
    expect(daysSaid(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], french)).toBe('lun à ven');
    expect(daysSaid(['Sat', 'Sun'], french)).toBe('sam, dim');
    expect(daysSaid(['Mon', 'Tue', 'Wed'])).toBe('Mon to Wed');
  });

  test('the Markdown copy of a page with no words of the site’s reads as it does with Carapace’s own', () => {
    const forms = { contact: { action: 'https://forms.example/f', fields: [{ name: 'email', label: 'Email', type: 'email' as const, required: true, options: [{ label: 'A', value: 'A' }], value: '', autocomplete: undefined }], submit: undefined, thanks: undefined, trap: undefined } };
    const page = '{% callout type="tip" %}\nBook early.\n{% /callout %}\n\n{% form name="contact" /%}\n';
    const plain = toMarkdown(page, registry, { forms } as never);
    expect(plain).toContain('**Tip**');
    expect(plain).toContain('(required)');
    expect(toMarkdown(page, registry, { forms, words: defaultWords } as never)).toBe(plain);
    const inFrench = toMarkdown(page, registry, { forms, words: french } as never);
    for (const word of ['Astuce', 'Un formulaire sur cette page demande :', 'au choix', '(obligatoire)', 'Son bouton dit “Envoyer”']) expect(inFrench).toContain(word);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('a site in French', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-words/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    for (const file of readdirSync(path.join(root, 'content'))) if (file.endsWith('.mdoc')) rmSync(path.join(root, 'content', file));
    writeFileSync(
      path.join(root, 'content/site.json'),
      JSON.stringify({
        name: 'Vélos du Quai',
        lang: 'fr',
        words: french,
        nav: [{ label: 'Atelier', href: '/' }],
        footer: 'Réparations et vélos en ville.',
        business: { phone: '+33 1 23 45 67 89', address: { street: '3 quai de la Loire', city: 'Nantes' }, hours: [{ days: ['Tue', 'Wed', 'Thu', 'Fri', 'Sat'], opens: '09:00', closes: '18:00' }] },
      }),
    );
    writeFileSync(path.join(root, settingsFile), JSON.stringify({ forms: { contact: { endpoint: 'https://forms.example/f', trap: 'site', fields: [{ name: 'email', label: 'Courriel', type: 'email', required: true }] } } }));
    writeFileSync(
      path.join(root, 'content/index.mdoc'),
      '---\ntitle: Atelier\ndescription: Un atelier de réparation de vélos au bord du quai, ouvert du mardi au samedi.\n---\n\n# Atelier\n\nNous réparons tous les vélos.\n\n{% callout type="warning" %}\nNous sommes fermés les jours fériés.\n{% /callout %}\n\n{% form name="contact" %}\nÉcrivez-nous.\n{% /form %}\n\n{% business /%}\n',
    );
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site in French didn't build.\n${stdout}${stderr}`);
    }
  }, 180_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('says its language on the page', () => {
    expect(built('index.html')).toContain('<html lang="fr">');
  });

  test('holds the site’s own words where Carapace writes one', () => {
    const html = built('index.html');
    for (const said of ['>Aller au contenu</a>', 'aria-label="Vélos du Quai, accueil"', 'aria-label="Principal"', 'aria-label="Pied de page"', 'Créé avec <a', '<li>mar à sam, 09:00 à 18:00</li>', '<label>Laissez ce champ vide <input', '<button type="submit">Envoyer</button>', '>Itinéraire</a>']) {
      expect(html).toContain(said);
    }
  });

  test('holds none of Carapace’s English words, in the page or in its Markdown copy', () => {
    // What a visitor reads or hears: the text of the page, and the names a screen reader says.
    const html = built('index.html');
    const body = html.slice(html.indexOf('<body'));
    const read = `${body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')} ${[...body.matchAll(/aria-label="([^"]*)"/g)].map(([, label]) => label).join(' ')}`;
    for (const text of [read, built('index.md')]) {
      for (const english of Object.values(defaultWords)) {
        expect(text, english).not.toMatch(new RegExp(`(^|[^\\p{L}])${english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'u'));
      }
    }
    expect(built('index.md')).toContain('**Attention**');
    expect(built('index.md')).toContain('*Son bouton dit “Envoyer”.*');
    expect(built('index.md')).toContain('- mar à sam, 09:00 à 18:00');
    expect(built('index.md')).toContain('[Itinéraire](https://www.google.com/maps/search/?api=1&query=3%20quai%20de%20la%20Loire%2C%20Nantes)');
  });
});
