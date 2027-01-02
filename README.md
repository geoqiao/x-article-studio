# md2xarticle

Status: **active** · Started: **2026-09-15**

- **Web editor:** <https://md2xarticle.com>
- **Agent skill (Claude Code, Codex & coding agents):** [`skills/md2xarticle`](skills/md2xarticle/SKILL.md) · [Setup guide](https://md2xarticle.com/x-article-agent-skill)
- **Chrome companion:** [Chrome Web Store](https://chromewebstore.google.com/detail/ojpjldmiiibgjnbjfiacaoenfgpdhbbh) (v0.1.4)
- **Repository:** <https://github.com/geoqiao/x-article-studio>

A local-first Markdown-to-X-Articles web app and coding-agent skill inspired by MD2X’s editing workflow and built on Kaitox’s MIT-licensed article converter. It matches local and Obsidian (`![[image]]`) images, renders Mermaid diagrams to 2× PNG, keeps **native X tables, native code blocks, and standalone X post embeds** (with optional PNG tables), uploads an optional cover image, and creates an unpublished X Article draft through a small Chromium companion.

**The local editor, exports and companion work. Draft creation in a real X account was confirmed by the owner on 2026-10-01.** Final rendering of every format remains under X's control. X’s private editor interfaces and account access remain the live integration boundary.

### Quick install: Agent skill

Use [`skills/md2xarticle`](skills/md2xarticle/SKILL.md) to turn a finished `.md` file into an unpublished X Article draft from Claude Code, Codex, or any agent that supports `SKILL.md` (no npm install required; see [md2xarticle.com/x-article-agent-skill](https://md2xarticle.com/x-article-agent-skill)):

```sh
git clone https://github.com/geoqiao/x-article-studio.git
ln -s "$PWD/x-article-studio/skills/md2xarticle" ~/.agents/skills/md2xarticle
```

## Run locally

Requires Node 22.12+ and Bun 1.3.13. Bun installs dependencies and runs the project commands. The build and test tools use Node.

```sh
git clone https://github.com/geoqiao/x-article-studio.git
cd x-article-studio
bun install --frozen-lockfile
bun run build:extension
bun run dev
```

Open <http://127.0.0.1:4318>. No backend, API key, paid image generator, or relay server is needed. Rendering and saved drafts use the browser. Fonts are self-hosted.

1. Paste Markdown into the left editor, use **Import Markdown**, or drop a `.md`/`.markdown` file into the editor. H1 is optional. Edit **Article title** above the preview; its automatic value uses frontmatter, the first H1, the filename, or “Untitled article”.
2. The preview updates automatically, including Mermaid and attached images. Add pictures through **Images**, or paste/drop them into the editor. For local Markdown (including Obsidian), use **Match image folder** once: choose the image folder or its parent. Only referenced images are attached; the Markdown stays unchanged. Individual files also match longer relative paths when their filenames are unambiguous.
3. Use the **Tables** selector above the preview to keep native tables or render PNGs. The **Table** and **Diagram** toolbar buttons insert examples at the cursor.
4. **Copy title** copies the separate title. **Copy body** copies formatted rich text with X's two heading levels, emphasis, links, lists, and quotes. Use regular Paste in the X Articles body field. Plain-text applications receive readable prose, with list markers and link destinations. If clipboard permissions are blocked, selection copying is tried automatically; the final fallback lets you select and copy the formatted body. Copy individual PNGs from **Images** at the image markers; clipboard pasting does not automatically upload images. X has no pasteable table block, so Copy body sends each native-table row as a list item (first cell in bold, the other cells labeled by their column header); native tables require **Create X draft**.
5. **Create X draft** uses the companion to upload and place all images automatically. It first opens the companion’s review; confirmation there starts the X write. Companion 0.1.2 adds an opt-in setting on that review to create drafts without it; progress and the draft link then appear under the toolbar. A cover comes from frontmatter `cover:` or **Images → Cover**. Publishing remains separate.

All blocking issues appear together above the preview, with repair actions and links to the editor's line numbers. A line link selects the affected source block and highlights its gutter number, including on phones. Simple nested lists offer **Convert to one level**, preserving all items for review. There is no manual preparation step.

**Copy body** remains available while images are missing or preparing; each image becomes a labeled placement marker. Known text-loss constructs still require correction before copying. **Export ZIP** downloads a complete portable article when ready; otherwise it downloads a clearly named `-source-backup.zip` with unchanged Markdown, selected local files, attachment mappings, and outstanding issues. Source backups exclude remote images not selected locally and require manual reattachment when restored. **Save Markdown** always downloads the original source. **How to use** contains a short guide and the test/limitation notes.

Every ordinary image or missing-image placeholder has **Replace image / Choose image** directly beneath it. After a replacement, **Undo change** restores the previous choice (one step per image during the current session). **Fix image** still opens its card in the Images drawer. Image choices persist across reloads; undo history does not. Changing a shared image source updates all its occurrences.

**Import Markdown starts a fresh article**, including when selecting the same file again. Previous attachments, manual image replacements, undo, and rendered previews are cleared. Select **Match image folder** again for that import, or drop the Markdown and its images together. Refreshing the page resumes the current saved draft with its selected images; it does not perform a new import.

Relative paths are valid; importing a `.md` file simply does not grant the website access to neighboring local files. You do not need to rewrite paths as absolute paths. Folder matching works with the innermost image folder, `assets`, or a parent folder. It prefers matching directory suffixes and asks for a specific file when names are ambiguous. Selecting the correct folder also repairs earlier incorrect replacements.

## Standalone HTML preview

Run `bun run build:html`, then open the generated `article-studio-preview.html` directly in a Chromium browser. It bundles the editor, JavaScript, CSS, fonts, Mermaid, and license notices into one file. No server or CDN is required for local editing, image preparation, rendering, or ZIP export. The example renders automatically on opening.

The generated HTML is ignored by Git. Remote images still need network access and CORS permission. Browser policies determine whether drafts persist from local files; ZIP export provides a portable backup. X handoff is available through the full app and companion, not the standalone file.

Test-coverage notes are under **How to use**. Main browser workflows were tested in Chrome, including offline rendering; draft creation in a real X account was confirmed on 2026-10-01; exhaustive format/browser coverage and X's final rendering of each format remain unverified.

## Connect the companion

Install the [Chrome companion](https://chromewebstore.google.com/detail/ojpjldmiiibgjnbjfiacaoenfgpdhbbh) from the Chrome Web Store for the production website. The public listing offers version 0.1.4, updated November 26, 2026. It supports covers and the optional **Create drafts without this review** setting. Refresh the website after installation or update. The store build is limited to the production origin; local development uses the unpacked build below.

Build with `bun run build:extension`, then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist-extension/`. The app also offers the generated `article-studio-bridge.zip`; extract it before loading.

The companion automatically reuses or opens <https://x.com/compose/articles> after confirmation in its review page, waits for the tab to load, then continues creation using the X session. You do not need to open X beforehand. If sign-in is needed, finish it in the X tab and retry from the review. Your account still needs Articles access.

The default development build accepts `http://127.0.0.1:4318` and `http://localhost:4318`. Production builds also accept `https://md2xarticle.com`. These are separate browser storage origins; drafts and attachments do not automatically move between them.

The web page can stage a bundle, query connection status, and read the outcome of a job it staged. Draft creation requires the extension’s review action unless automatic creation was enabled on the review page. Images upload sequentially; their returned media IDs are inserted at the corresponding document positions. Any image failure prevents draft creation. A definite refusal from X (4xx, including its firewall) can be retried directly. An ambiguous create result requires checking X before another attempt. A retry may re-upload images already uploaded by a previous failed attempt.

See [extension instructions](extension/README.md) and [architecture](docs/architecture.md).

## Agent skill

Copy or symlink the [`skills/md2xarticle`](skills/md2xarticle/SKILL.md) directory into your agent's skills folder. With Node 20+, the skill validates approved Markdown and returns the paths to the prepared Markdown, images and optional cover without opening a browser. The agent uses any existing browser tool that controls your signed-in Chromium profile with the md2xarticle companion enabled. If browser automation is unavailable, open md2xarticle.com, paste the prepared Markdown or import it with its assets, and select **Create X draft**. Keep the companion's per-draft review enabled and confirm each draft there. The agent checks the draft in X and returns its URL when browser access is available. Only a person can publish in X after approving the exact version. See the [setup guide](https://md2xarticle.com/x-article-agent-skill).

## Format support

| Input | Treatment |
| --- | --- |
| Local PNG/JPEG/WebP | Attach once; companion uploads and places body images automatically |
| Remote images | Download in browser, then upload; CORS restrictions require a local replacement |
| GFM tables | Native X Markdown entity; optional automatic PNG conversion |
| Standalone Mermaid fences | Local SVG → PNG; companion uploads and places the result |
| Paragraphs, emphasis, links, simple lists, quotes, dividers | Native article blocks and formatting |
| Fenced code | Native Markdown entity; highlighting depends on X |
| H1/H2/H3 | Title plus two body heading levels |
| H4–H6, inline code, task checkboxes | Reduced heading depth / lost monospace or checkbox state, with warnings |
| Simple nested lists | Explicit one-click conversion to single-level items; review before handoff |
| HTML `<br>` outside tables / comments | Converted to line breaks / omitted without modifying original source |
| Footnotes | Convert to endnotes button: references become [n], notes move after a divider at the end |
| Obsidian `![[image]]` embeds and `[[wikilinks]]` | Embeds become images; wikilinks are flagged (check can be turned off) |
| Other HTML, complex list blocks, nested images/diagrams | Blocked where the converter would lose content |
| Math | Source kept as plain text/code, with a warning; use an image for rendered notation |
| Cover | Uploaded and set on the draft by companion 0.1.2+ |
| SVG and images over 5 MiB | SVG rendered to PNG; large images downscaled, with a note |
| ALT descriptions, GIF/video | Not implemented by this prototype; set or convert separately |

The distinction between X platform capabilities and this bridge’s limitations matters. For example, **X’s official API documents LaTeX and native tables**. This prototype implements tables through Kaitox’s private adapter, but not LaTeX. See the [complete compatibility matrix and sources](docs/compatibility.md).

The [draft-flow UX audit](docs/draft-flow-2026-09-23.md) records which conditions still block creation and how users recover.

## Limits and storage

- Up to 200,000 Markdown characters, a 2,000-character single-line title, 40 prepared assets, 5 MiB per image after automatic downscaling (40 MiB source), and 20 MiB total. These are prototype limits, not a statement of all X limits.
- In Chromium browsers the opened .md file and image folder are remembered (File System Access API): **Reload** re-reads the file after you edit it elsewhere and keeps your image choices, and the next article from the same folder matches its images automatically. Other browsers use the standard file inputs.
- Native code/table source has a conservative 10,000-character preflight budget. X documents a weighted Markdown budget; the app’s raw-character check is an approximation, and X remains authoritative.
- Table PNGs support up to 10 columns and 150 rows within canvas size limits. Split large tables and check readability on a phone.
- Mermaid is static in X. Its editable source remains in the locally saved draft. ZIP Markdown references the prepared PNG.
- Public image fetches omit cookies, reject redirects, and need CORS permission. Private or login-protected URLs should be downloaded and attached locally.
- The current draft and attachments persist in IndexedDB. **Load example** replaces them. ZIP export is a portable backup; it is not ZIP import support.
- Staged bundles persist separately in extension IndexedDB until discarded or completed. The extension retains result metadata after completion to avoid repeating the same job.

## Build and deployment

```sh
bun run check
bun run test
bun run build
```

`dist/` is the static web app. `dist-extension/` is the unpacked companion. `public/article-studio-bridge.zip` is generated before Vite copies public assets into the web build.

The production app at <https://md2xarticle.com> uses Cloudflare Workers Static Assets. Cloudflare CLI `cf@1.1.0` runs under Node `22.23.2`, and Bun `1.3.13` installs the workspace dependencies. The two Workers have separate project directories so `cf` can package them independently. Wrangler is installed as the bundler used by `cf`.

- [`cloudflare/apex/cloudflare.config.ts`](cloudflare/apex/cloudflare.config.ts) defines `md2xarticle` and its custom domain. [`cloudflare/apex/wrangler.config.ts`](cloudflare/apex/wrangler.config.ts) points the bundler to `dist/`. `bun run cloudflare:build` runs the full website and companion build before packaging the assets with `cf build`.
- [`cloudflare/www/cloudflare.config.ts`](cloudflare/www/cloudflare.config.ts) defines `md2xarticle-www` and its custom domain. This Worker redirects to the HTTPS apex with 301 and preserves the path and query string.

Run the preflight from the repository root. GitHub Actions also runs these checks on pull requests.

```sh
bun install --frozen-lockfile
bun run test
bun run cloudflare:build
bun run deploy --dry-run
bun run cloudflare:apex deploy --dry-run
bun run cloudflare:www build
bun run deploy:www --dry-run
bun run cloudflare:www deploy --dry-run
```

Use the following settings when switching the existing apex Worker to the new deployment entry point. The `www` Worker has its own deployment and can use the same shared settings if connected to Git.

| Workers Builds setting | Value |
| --- | --- |
| Repository and root directory | `geoqiao/x-article-studio`, `/` |
| Production branch | `main` |
| Non-production branch builds | Disabled |
| Include paths | `*` |
| Build variables | `NODE_VERSION=22.23.2`, `BUN_VERSION=1.3.13`, `SKIP_DEPENDENCY_INSTALL=true` |
| Apex build command | `node -v && bun -v && bun install --frozen-lockfile && bun run test && bun run cloudflare:build` |
| Apex deploy command | `test "$WORKERS_CI" = 1 && test "$WORKERS_CI_BRANCH" = main && test "$(git rev-parse HEAD)" = "$WORKERS_CI_COMMIT_SHA" && bun run deploy` |
| `www` build command, if connected to Git | `node -v && bun -v && bun install --frozen-lockfile && bun run cloudflare:www build` |
| `www` deploy command, if connected to Git | `test "$WORKERS_CI" = 1 && test "$WORKERS_CI_BRANCH" = main && test "$(git rev-parse HEAD)" = "$WORKERS_CI_COMMIT_SHA" && bun run deploy:www` |

The deploy scripts publish the prebuilt output for their respective Worker. For an approved manual deployment, authenticate with `cf login` using the matching project script, build the target, and run its deploy script without `--dry-run`. Cloudflare's Git integration supplies credentials for Workers Builds.

Cloudflare manages DNS and TLS for both custom domains. The zone's **Always Use HTTPS** setting redirects HTTP requests while preserving paths and query strings. HTML and the companion ZIP are revalidated on each request. Content-hashed assets get long-lived browser caching.

The production build supplies `ARTICLE_STUDIO_ORIGIN` from the shell. Reload the unpacked extension after rebuilding and refresh the web app to use the new origin. Future Chrome Web Store package and listing updates remain separate from website deployment.

The public app serves code and fonts; Markdown parsing, image preparation, and saved drafts stay in the browser. Opening a remote image URL still makes a request to its host. Prepared article content goes to X only from the companion: on the confirmed review action, or on **Create X draft** when automatic creation is enabled there.

The homepage ships a static header with the H1 and product links in `index.html`; the editor replaces it on mount, and the crawlable guide follows below. Crawlers receive the title, workflow, links and application metadata without executing JavaScript. The 1200×630 social image has an editable SVG source in `public/og/md2xarticle.svg`.

Website visit statistics use the reviewed local client in `public/telemetry.js`, injected into the three built HTML pages. It only sends on `https://md2xarticle.com`, honors DNT/GPC, preserves the existing VibeCafé visitor ID and sends only the v1 page-view payload without cookies or a referrer. This one-way request uses `no-cors`; the client never reads a response or claims server ingestion succeeded. Local previews and the companion send no VibeCafé events. See `/privacy` and the [September 19 verification and release notes](docs/seo-fixes-2026-09-19.md).

## Google Search Console

The [md2xarticle.com Domain property](https://search.google.com/search-console?resource_id=sc-domain%3Amd2xarticle.com) was verified on September 16, 2026 under the owner's Google account. Cloudflare Domain Connect added the Google verification TXT record through a one-time authorization. Keep that DNS record to retain verification; it is managed outside this repository.

[robots.txt](public/robots.txt) allows crawling and advertises [sitemap.xml](public/sitemap.xml). The sitemap lists the homepage, the four task guides (`/x-article-tables`, `/mermaid-diagrams-x-articles`, `/markdown-images-x-articles`, `/x-article-agent-skill`), `/support`, and `/privacy`; these are the public pages' final URLs after Cloudflare's HTML redirects. The homepage keeps the editor on the first screen and follows it with a static, crawlable guide and FAQ. Guide claims must stay consistent with [docs/compatibility.md](docs/compatibility.md). The deployment for `849486e` passed its build. The live sitemap returned HTTP 200 with `application/xml` and passed XML validation.

Google accepted the sitemap submission and the homepage indexing request. The homepage was added to Google's priority crawl queue; inclusion in search results is not yet confirmed. The sitemap report initially showed “Couldn't fetch.” Google's subsequent live URL test reported “URL is available to Google,” and its tested source contained the correct three-URL XML. The sitemap was resubmitted once after that successful live fetch; its report still showed the earlier fetch status at handoff. Check the [Sitemaps report](https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Amd2xarticle.com) after Google reprocesses it.

When a task guide changes substantially, update its JSON-LD `dateModified` and the corresponding sitemap `lastmod` to the same date. The production SEO test checks that they match.

## Implementation and evidence

The logo (a document page marked with the Markdown `#`) is available as [SVG](public/logo.svg) and [512-pixel PNG](public/logo.png). The header and favicon share the SVG; the standalone preview embeds it.

- [How Kaitox works and what this app changes](docs/architecture.md)
- [Syntax support, restrictions, and primary sources](docs/compatibility.md)
- [Verification record](docs/verification.md)
- [Third-party licenses](public/THIRD_PARTY_NOTICES.txt)

Core packages are pinned to `@kaitox/x-article@0.6.0`, `marked@18.0.5`, and `mermaid@11.16.0`. Kaitox’s repository, npm release, and browser-store release are distinct artifacts; this project uses the npm converter/client, not its full extension or branding.

## Browser support policy

The web editor targets current stable Chrome, Edge, Firefox, and Safari, including iOS Safari. This is a development target; verification records identify the browsers actually tested. File and folder pickers use capability detection with ordinary file inputs as the fallback. New scheduling APIs must retain a lightweight fallback. The companion and automatic X draft handoff target desktop Chromium with the extension installed; the standalone HTML remains self-contained for local editing and export.
