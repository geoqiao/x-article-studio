---
name: md2xarticle
description: Prepare finished Markdown, images and a cover in md2xarticle.com, then create and verify a human-reviewed X Article draft through its Chrome companion. Publishing is a separately authorized action in X.
---

# Markdown → X Article draft

Prepare the user's approved article and return the verified unpublished draft URL.

## 1. Prepare locally

Run with Node 20+:

```bash
node <skill-dir>/scripts/prepare.mjs /path/to/article.md [--images <attachments folder>] [--cover <image>] [--endnotes] [--flatten-lists] [--allow-wikilinks]
```

The script uses the website's content checks and outputs JSON without opening a browser or creating a draft. Exit code 0 with `ok: true` means preflight passed. Exit code 1 means fix the listed `problems` before continuing. Exit code 2 indicates invalid usage. Read `warnings` and `notes` and report anything that affects the draft.

- `article` is the original file. `loaded` is the Markdown to use, including any conversions or downloaded image references on a temporary copy.
- `images` lists absolute paths for the body images in article order. `coverInput` is the absolute path to attach as a cover, or `null`. If `cover` is a URL and `coverInput` is `null`, the editor loads the cover from frontmatter.
- `url` is the editor URL and defaults to `https://md2xarticle.com/`.

## 2. Create a draft with the available browser

Use any browser-use tool that can operate in a desktop Chromium session signed in to the intended X account with Articles access and the [md2xarticle companion](https://chromewebstore.google.com/detail/ojpjldmiiibgjnbjfiacaoenfgpdhbbh) enabled (0.1.2+ for covers and status). Recommend leaving **Create drafts without this review** off so the user can confirm each draft.

1. Open the editor in that profile. **Import Markdown** using `loaded` and `images` together, or import `loaded` first, then attach `images` through **Images → Add images**. For text-only articles you can paste `loaded` into **Markdown source**. When pasting, check the title and clear any cover or attachments left from an earlier article.
2. If `coverInput` is set, select it through **Images → Cover → Choose cover** (or **Replace cover**). Wait for **Preview up to date**, an enabled **Create X draft**, and a ready cover preview if one is expected (`#article-cover[data-state="ready"]`). Check the preview's title and assets. Resolve any issues displayed above it (`#draft-issues`) before proceeding.
3. With the user's authorization, click the editor's **Create X draft** once. When the editor says **Waiting for your confirmation in the companion review**, have the user check the staged article and click **Create X draft** in the companion tab. If the user already enabled **Create drafts without this review**, creation starts directly. Leave the setting as the user configured it and follow the job under the editor toolbar without waiting for a confirmation prompt.
4. Wait through **Opening X Articles** or **Uploading images to X**. On **Draft created in X**, follow **Open draft in X**, use the [draft verification checklist](#draft-verification-checklist), and return the draft URL. The editor's `#draft-status` exposes `data-status`, `data-draft-url` and `data-error-code` for tools that can read the DOM.

| What you see | What to do |
| --- | --- |
| Companion setup dialog | Enable or install the companion in that same profile and reload the editor. For older versions that lack cover or job status, update the companion before staging. |
| `failed` | Read the message in the editor or companion. For sign-in, have the user sign into X and retry in the companion if offered. For content rejected by X, revise with user approval and prepare again. |
| `uncertain`, timeout or lost status | Check the companion review and the X Articles list before attempting again. The previous draft may exist. |
| `missing` | The staged job is gone. Check the review and X Articles before staging another copy. |

**Browser tools.** Examples include Ego Lite, browser plugins for ChatGPT, Claude or Playwright, and an agent's built-in browser-use capability. If the editor button's tooltip or accessible name differs from its visible label, locate it by the visible text **Create X draft**. Use the tool's file chooser or the inputs named **Import Markdown file**, **Add image files** and **Choose cover image**. If the tool cannot access the companion tab, choose local files or reach the intended session, hand that step to the user.

### Draft verification checklist

- **Image captions and ALT.** List image occurrences in article order, including each placement of a reused image. For each source caption, confirm the native X caption is saved on the matching image before removing duplicate caption text from the body. Fill the separate ALT field only on request.
- **Read-back and resume.** Record the draft edit URL and the last block confirmed saved. For an authorized fix to an existing draft, read back the current version, preserve manual edits, change only the specified blocks, and recheck adjacent paragraphs. If an upload or save stalls in the X editor, verify the save state and cursor position before resuming from the last saved block. Avoid overwrites and duplicate pastes. Bulk replacement from revised Markdown is outside this workflow.
- **X reading preview.** After creation or revision, check the title and body against the approved article, then open X **Preview** and spot-check (1) the first paragraph after each image or code block for unintended quote formatting, (2) the final paragraph for completeness, (3) code indentation and blank lines, (4) the first and last cells of tables, (5) image order and matching captions, and (6) cover cropping with the approved cover and assets. Check both edges of wide images and horizontal Mermaid diagrams. If a diagram is cropped, prefer a more compact or vertical layout.

## 3. Manual fallback

1. Run preflight and give the user the verified `loaded` path and any `images` and `coverInput`.
2. The user opens [md2xarticle.com](https://md2xarticle.com/) in their signed-in Chromium browser with the companion, pastes the prepared Markdown (or imports it with its assets), checks the preview and clicks **Create X draft**. They confirm in the companion review and use **Open draft in X** to follow the [draft verification checklist](#draft-verification-checklist).

## Fixing `problems`

Each problem names a line or a file. Prefer the lossless flags over editing text:

- `nested-list` → re-run with `--flatten-lists` (simple nested lists become one level; complex ones still need editing).
- `footnote` → re-run with `--endnotes` (references become `[n]`, notes move to the end after a divider).
- Image not found → pass `--images <folder>`: the folder is searched by path suffix, then by file name. Obsidian embeds like `![[shot.png]]` are supported; the attachments folder is where Obsidian stores them.
- Raw HTML, images inside lists, quotes or tables, relative links → edit the Markdown with the user's agreement.
- Wrong format or over 40 MiB → convert or shrink into a temporary copy (macOS: `sips -s format png in.gif --out out.png`, `sips -Z 2400 in.png --out out.png`) and point a temporary copy of the Markdown at it. SVG and images between 5 and 40 MiB need nothing: the website converts and downscales them.

## Images and cover

- Body images: local paths are resolved relative to the article, then searched under the article folder and `--images`. Remote `https` images are downloaded by `prepare.mjs` into a temporary folder, so the host's CORS policy does not matter.
- Cover, first match wins: `--cover`, frontmatter `cover: path`, a `cover.png|jpg|jpeg|webp` beside the article. With none of these, `coverCandidates` lists files whose name contains "cover" in the folders that hold the article's own images. Never pick one silently: show the candidates to the user, ask which to use (or none), then re-run with `--cover <path>`. If there is still no cover, say so in the final report. X shows covers at about 5:2.

## Boundaries

- Recommend the companion's per-draft review. When it is enabled, the user confirms the draft in the companion.
- Never click **Publish** in X Articles. The companion creates drafts only. A person reviews the exact version and publishes manually with separate approval.
- `warnings` are not blockers (inline code styling, task lists, wikilinks, shell pipes, downscaled images). Report them; do not rewrite the article to silence them unless the user asks.
- Check the previous result in X before another attempt when creation is uncertain.
- `scripts/studio-core.mjs` is generated from the website's source by `bun run build:skill`; do not edit it by hand.
