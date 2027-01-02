import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser, onWarningStopParsing } from '@xmldom/xmldom';
import { html, parse, type DefaultTreeAdapterTypes } from 'parse5';
import { describe, expect, it } from 'vitest';
import { runBuild, withBuildFixture } from './build-fixture';

const origin = 'https://md2xarticle.com';
const sitemapNamespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const sitemapUrl = `${origin}/sitemap.xml`;
const guidePaths = [
  '/x-article-tables',
  '/mermaid-diagrams-x-articles',
  '/markdown-images-x-articles',
  '/x-article-agent-skill',
];

function validateRobots(robots: string) {
  const agents = new Set<string>();
  let inRules = false;
  let hasPublicGroup = false;
  let linksSitemap = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.split('#', 1)[0].trim();
    if (!line) continue;
    const directive = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    assert(directive, `Invalid robots.txt directive: ${line}`);
    const [, field, value] = directive;
    switch (field.toLowerCase()) {
      case 'user-agent':
        assert(/^(\*|[a-z_-]+)$/i.test(value), `Invalid robots.txt user-agent: ${value}`);
        if (inRules) agents.clear();
        inRules = false;
        agents.add(value);
        hasPublicGroup ||= value === '*';
        break;
      case 'allow':
      case 'disallow':
        assert(agents.size && (!value || /^\/\S*$/.test(value)), `Invalid robots.txt rule: ${line}`);
        inRules = true;
        break;
      case 'sitemap':
        assert(URL.canParse(value) && /^https?:\/\//i.test(value), `Invalid robots.txt sitemap URL: ${value}`);
        linksSitemap ||= value === sitemapUrl;
        break;
    }
  }
  assert(hasPublicGroup, 'robots.txt must define a wildcard user-agent group');
  assert(linksSitemap, `robots.txt must reference ${sitemapUrl}`);
}

function sitemapEntries(xml: string) {
  const document = new DOMParser({ onError: onWarningStopParsing }).parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  assert(root?.localName === 'urlset' && root.namespaceURI === sitemapNamespace && !document.doctype,
    'sitemap.xml must have a sitemap <urlset> root');
  const entries = Array.from(root.children);
  assert(entries.length > 0, 'sitemap.xml must list public URLs');
  const locations = entries.map(entry => {
    assert(entry.localName === 'url' && entry.namespaceURI === sitemapNamespace, 'Expected a sitemap <url> entry');
    const loc = Array.from(entry.children).filter(child => child.localName === 'loc' && child.namespaceURI === sitemapNamespace);
    assert(loc.length === 1 && !loc[0].children.length, 'Each sitemap entry must have one text <loc>');
    const href = loc[0].textContent?.trim() ?? '';
    assert(URL.canParse(href), `Invalid sitemap URL: ${href}`);
    const url = new URL(href);
    assert(url.origin === origin && href === `${origin}${url.pathname}`, `Unexpected sitemap URL: ${href}`);
    return { url, lastModified: entry.getElementsByTagNameNS(sitemapNamespace, 'lastmod')[0]?.textContent };
  });
  assert.equal(new Set(locations.map(({ url }) => url.href)).size, locations.length, 'sitemap.xml contains duplicate URLs');
  return locations;
}

function htmlElements(parent: DefaultTreeAdapterTypes.ParentNode): DefaultTreeAdapterTypes.Element[] {
  return parent.childNodes.flatMap(node => 'tagName' in node ? [node, ...htmlElements(node)] : []);
}

function structuredData(elements: DefaultTreeAdapterTypes.Element[]) {
  const script = elements.find(element => element.tagName === 'script'
    && element.attrs.some(attribute => attribute.name === 'type' && attribute.value === 'application/ld+json'));
  assert(script, 'Expected a JSON-LD script');
  return JSON.parse(script.childNodes.map(node => 'value' in node ? node.value : '').join(''));
}

function validateGuide(source: string, url: URL, lastModified: string | null | undefined, authorId: string) {
  const elements = htmlElements(parse(source));
  const data = structuredData(elements);
  expect(data['@context']).toBe('https://schema.org');
  const article = data['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'TechArticle');
  const breadcrumbs = data['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'BreadcrumbList');
  const headline = elements.find(element => element.tagName === 'h1')?.childNodes
    .map(node => 'value' in node ? node.value : '').join('').trim();
  const description = elements.find(element => element.tagName === 'meta'
    && element.attrs.some(attribute => attribute.name === 'name' && attribute.value === 'description'))
    ?.attrs.find(attribute => attribute.name === 'content')?.value ?? '';

  expect(article).toMatchObject({
    mainEntityOfPage: url.href,
    headline,
    description,
    author: { '@type': 'Person', '@id': authorId, name: 'Geo Qiao' },
  });
  // Update both dates when the guide content or structured data changes.
  expect(lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(article.dateModified).toBe(lastModified);
  expect(breadcrumbs.itemListElement).toEqual([
    { '@type': 'ListItem', position: 1, name: 'md2xarticle', item: `${origin}/` },
    { '@type': 'ListItem', position: 2, name: headline, item: url.href },
  ]);
  if (url.pathname === '/x-article-agent-skill') {
    expect(description.length).toBeGreaterThanOrEqual(145);
    expect(description.length).toBeLessThanOrEqual(155);
    for (const term of ['Claude Code', 'Codex', 'Agent Skill', 'X Articles']) {
      expect(description).toContain(term);
    }
  }
}

function validatePage(source: string, href: string) {
  const elements = htmlElements(parse(source)).filter(element => element.namespaceURI === html.NS.HTML);
  const attr = (element: DefaultTreeAdapterTypes.Element, name: string) =>
    element.attrs.find(attribute => attribute.name === name)?.value ?? '';
  const tags = (name: string) => elements.filter(element => element.tagName === name);
  const inHead = (element: DefaultTreeAdapterTypes.Element) =>
    element.parentNode && 'tagName' in element.parentNode && element.parentNode.tagName === 'head';

  assert.equal(tags('h1').length, 1, `${href} must have exactly one <h1>`);
  const titles = tags('title').filter(inHead);
  assert(titles.length === 1 && titles[0].childNodes.some(node => 'value' in node && node.value.trim()),
    `${href} must have a non-empty <title>`);
  const descriptions = tags('meta').filter(element => inHead(element) && attr(element, 'name').toLowerCase() === 'description');
  assert(descriptions.length === 1 && attr(descriptions[0], 'content').trim(),
    `${href} must have a non-empty meta description`);
  const canonicals = tags('link').filter(element => attr(element, 'rel').toLowerCase().split(/\s+/).includes('canonical'));
  assert(canonicals.length === 1 && inHead(canonicals[0]), `${href} must have exactly one canonical link in <head>`);
  assert.equal(attr(canonicals[0], 'href'), href, `${href} canonical must match the sitemap URL`);
  const noindex = tags('meta').find(element => {
    const name = attr(element, 'name').trim();
    return /^(robots|[\w-]*bot[\w-]*|slurp)$/i.test(name) &&
      /(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(attr(element, 'content'));
  });
  assert(!noindex, `${href} contains a noindex directive`);
}

function validateStaticSeo(robots: string, sitemap: string, pages: ReadonlyMap<string, string>) {
  validateRobots(robots);
  const locations = sitemapEntries(sitemap);
  for (const { url } of locations) {
    const path = decodeURIComponent(url.pathname.slice(1));
    // Cloudflare serves clean URLs from .html files and directory index pages.
    const candidates = !path || path.endsWith('/') ? [`${path}index.html`]
      : path.endsWith('.html') ? [path] : [`${path}.html`, `${path}/index.html`];
    const file = candidates.find(candidate => pages.has(candidate));
    assert(file, `sitemap URL has no static HTML: ${url.href} (checked ${candidates.join(', ')})`);
    validatePage(pages.get(file)!, url.href);
  }
  return locations.length;
}

describe('production website SEO', () => {
  it('serves every sitemap URL as indexable HTML in the production dist', () => withBuildFixture(async cwd => {
    await runBuild(cwd, 'build:production');
    const dist = join(cwd, 'dist');
    const read = (path: string) => readFileSync(join(dist, path), 'utf8');
    const pages = new Map(globSync('**/*.html', { cwd: dist }).map(path => [path, read(path)]));
    const sitemap = read('sitemap.xml');
    const count = validateStaticSeo(read('robots.txt'), sitemap, pages);
    const authorId = structuredData(htmlElements(parse(read('index.html')))).author['@id'];
    expect(authorId).toBe('https://geoqiao.me/#person');
    const entries = sitemapEntries(sitemap);
    for (const path of guidePaths) {
      const entry = entries.find(({ url }) => url.pathname === path);
      assert(entry, `Missing guide in sitemap: ${path}`);
      validateGuide(read(`${path.slice(1)}.html`), entry.url, entry.lastModified, authorId);
    }
    console.info(`Production SEO: robots.txt, sitemap.xml, and ${count} canonical HTML pages verified`);
  }), 120_000);
});

describe('static SEO validator', () => {
  const robots = `User-agent: *\nAllow: /\nSitemap: ${sitemapUrl}\n`;
  const href = `${origin}/guide`;
  const sitemap = `<urlset xmlns="${sitemapNamespace}"><url><loc>${href}</loc></url></urlset>`;
  const page = `<!doctype html><html><head><title>Guide</title><meta name="description" content="Guide description">
    <link rel="canonical" href="${href}"></head><body><h1>Guide</h1></body></html>`;

  it('accepts valid HTML and ignores heading markup in comments and scripts', () => {
    const source = page.replace('</body>', '<!-- <h1>comment</h1> --><script>const markup = "<h1>inert</h1>";</script></body>');
    expect(validateStaticSeo(robots, sitemap, new Map([['guide.html', source]]))).toBe(1);
  });

  it.each([
    ['two headings', '<h1>Guide</h1>', '<h1>Guide</h1><h1>Second</h1>', 'exactly one <h1>'],
    ['wrong canonical', `href="${href}"`, `href="${origin}/wrong"`, 'canonical must match'],
    ['duplicate canonical', '</head>', `<link rel="canonical" href="${href}"></head>`, 'exactly one canonical'],
    ['noindex', '</head>', '<meta content="FOLLOW, NOINDEX" name="robots"></head>', 'contains a noindex'],
    ['crawler-specific noindex', '</head>', '<meta name="googlebot" content="noindex"></head>', 'contains a noindex'],
    ['blank title', '<title>Guide</title>', '<title>&nbsp;</title>', 'non-empty <title>'],
    ['blank description', 'content="Guide description"', 'content="  "', 'non-empty meta description'],
  ])('rejects HTML with %s', (_case, original, replacement, message) => {
    const pages = new Map([['guide.html', page.replace(original, replacement)]]);
    expect(() => validateStaticSeo(robots, sitemap, pages)).toThrow(message);
  });

  it('rejects a sitemap URL without a corresponding HTML file', () => {
    expect(() => validateStaticSeo(robots, sitemap.replace(href, `${origin}/missing`), new Map([['guide.html', page]])))
      .toThrow(`sitemap URL has no static HTML: ${origin}/missing`);
  });

  it('rejects malformed sitemap XML', () => {
    expect(() => sitemapEntries(sitemap.replace('</url>', '</wrong>'))).toThrow();
  });

  it('rejects malformed robots.txt and an incorrect sitemap declaration', () => {
    expect(() => validateRobots(robots.replace('Allow:', 'Allow'))).toThrow('Invalid robots.txt directive');
    expect(() => validateRobots(robots.replace(sitemapUrl, `${origin}/wrong.xml`))).toThrow('robots.txt must reference');
  });
});
