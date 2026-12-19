# Chrome Web Store listing

Item ID: `ojpjldmiiibgjnbjfiacaoenfgpdhbbh`
Published version: 0.1.4 (live on Chrome Web Store, updated November 26, 2026). Prepared update: **0.1.5**.
Status: **Prepared locally on December 13, 2026. Awaiting user upload in the developer dashboard.**
Automatic publication after approval: enabled.

- [Developer dashboard](https://chrome.google.com/webstore/devconsole/10ecee90-d360-49ac-9f0c-51eb74e01d7e/ojpjldmiiibgjnbjfiacaoenfgpdhbbh/edit/status)
- [Store listing](https://chromewebstore.google.com/detail/ojpjldmiiibgjnbjfiacaoenfgpdhbbh)

The listing uses the website's logo, two screenshots, and the small promotional tile below. Category: Tools. Language: English. Distribution: free and public. The submission was accepted on September 16. The public listing is now available.

The description below includes automatic X Articles tab opening in 0.1.1, the September 19 clarification separating extension privacy from website statistics, and canonical support/privacy URLs. The 0.1.1 package, description, support/privacy URLs, permission explanation and reviewer instructions were saved and submitted on September 19. The dashboard confirmed **This draft is pending review**. Approval and public rollout remain controlled by Google.

## 0.1.5 (prepared December 13, 2026)

Packages the release after PR #6. The web editor preserves images on archive re-import, asks for a choice when local paths are ambiguous, and handles Windows line endings and chained footnotes. Extension permissions are unchanged.

## 0.1.4 (published November 26, 2026)

Draft review and X Articles now open in the same browser window as the tab that launched them.

This package includes the manifest updates from 0.1.3 and uses the same Chrome permissions.

## 0.1.3 (prepared November 21, 2026)

Metadata-only store refresh to align the Chrome Web Store listing with the `md2xarticle.com` brand and surface existing capabilities clearly:

- Manifest `name`: `Markdown to X Articles — md2xarticle` (36 characters)
- Manifest `description`: `Convert Markdown, Obsidian images, native tables, code blocks, and Mermaid diagrams into unpublished X Article drafts.` (118 characters)
- Action `default_title`: `Open md2xarticle`
- Permissions unchanged (`scripting` + exact host permissions `https://x.com/compose/articles*` and `https://md2xarticle.com/*`).
- Package: `extension/store/article-studio-0.1.3.zip`.

## 0.1.2 (submitted October 15, 2026; published)

Adds cover images, error classification for the create request, a job-status reply to the website, and the opt-in **Create drafts without this review** setting. The description, single purpose, `scripting` justification and reviewer instructions below were updated so they no longer say nothing is uploaded before the review page in every case. The privacy page already described the setting.

- Package: `article-studio-0.1.2.zip` from the store build after type checks and all 93 tests passed. Archived at `~/.local/share/opc-path-releases/2026-10-15/`, SHA-256 `3dd21dcaa0295f9e2346c5c941b6a3efd7c31fc3165fa44a304533d511f67938`.
- Dashboard after upload: Draft 0.1.2, Published 0.1.1, permissions unchanged (`scripting`, host permission).
- Description, single purpose and `scripting` justification were saved and matched this file after a fresh reload. Reviewer instructions were saved (dashboard: saved on October 15, 2026).
- The submission dialog had automatic publication after review checked. A fresh status page showed **Pending review** / **This draft is pending review**.

## Description

Convert Markdown into X (Twitter) Article drafts—with local and Obsidian images, native tables, native code blocks, Mermaid diagrams, and cover images placed automatically.

md2xarticle connects the free local-first editor at md2xarticle.com (and the open-source md2xarticle agent skill for Claude Code / Codex) to your signed-in X Articles session. Prepare and preview your article in the browser, review the handoff in the extension, then confirm draft creation. The companion opens X Articles automatically and creates an unpublished draft for you to review and publish in X.

What it handles:
- Import or paste Markdown and preview how it maps to X Articles before uploading.
- Match local image folders and Obsidian ![[image]] embeds once; uploads PNG, JPEG, WebP, and SVG (rendered to PNG) in document order.
- Keep GFM tables as native X Markdown tables—or render them as crisp PNG images.
- Keep fenced code blocks as native X code blocks and standalone X status URLs as native post embeds.
- Render Mermaid diagrams to 2x PNG images in your browser (no manual screenshots).
- Upload and set a cover image from frontmatter (cover:) or the Images panel.
- Convert footnotes to endnotes and flatten simple nested lists in one click, with line-level diagnostics for anything X cannot represent.
- Works with the open-source md2xarticle agent skill (md2xarticle.com/x-article-agent-skill). The skill prepares the files locally and uses your existing signed-in browser tool. Keep the companion review enabled to confirm each draft.

How to use:
1. Install the extension and open https://md2xarticle.com/.
2. Paste or import a Markdown file (or load the built-in example) and attach your image folder if needed.
3. Click Create X draft, then confirm in the extension's review page (or enable "Create drafts without this review" to skip the extra click on future drafts).
4. Review and publish the resulting draft in X.

Privacy and boundaries:
Markdown and images are prepared locally in your browser without an md2xarticle account. The extension sends your title, body, images, and cover directly to X only after your confirmation in the review page—or straight from Create X draft if you opted into skipping the review. It uses your existing X tab session, never asks for your password, and contains no ads or analytics tracking. Website visit statistics are documented separately at https://md2xarticle.com/privacy.

Creating drafts requires an X account with Articles access; publishing always happens in X. This tool uses X's web editor interfaces, which X may change. md2xarticle is independent and is not affiliated with or endorsed by X Corp.

Website: https://md2xarticle.com/
Agent Skill: https://md2xarticle.com/x-article-agent-skill
Support: https://md2xarticle.com/support
Privacy: https://md2xarticle.com/privacy

## Single purpose

Create an X Article draft, including its prepared images and optional cover, from a Markdown article explicitly handed off by the user at md2xarticle.com. The extension uploads it to the user's existing X Articles session only after the user confirms in the extension's review page, or, if the user turned on the optional Create drafts without this review setting (off by default), after the user chooses Create X draft on the website.

## Permission justifications

scripting: Injects the packaged x-runner.js into a loaded x.com/compose/articles tab after the user confirms Create X draft in the review page, or chooses it on the website when the optional setting that skips the review is on. The extension reuses an existing tab or opens one automatically. The runner uploads the prepared images and optional cover, creates the article draft, and sets its cover using that tab's X session. All executable code is bundled in the extension.

Host permissions: https://md2xarticle.com/* allows the content script to receive a user-initiated article handoff from this exact website. https://x.com/compose/articles* allows the extension to locate the user's X Articles tab and run the bundled draft client there. No content scripts run on unrelated sites. There is no all-sites, tabs, cookies, or upload-host permission.

Remote code: No. All JavaScript is included in the extension. X operation IDs are data read from resource timing or bundled fallback constants; no remote executable code is downloaded or evaluated.

Data disclosures: Website content (article title, body, images and associated file names); authentication information (X anti-forgery token and existing X session used only within the X tab to authenticate the requested operation). No sale, unrelated use, advertising, credit/lending use, or general browsing tracking.

## Reviewer instructions

Saved and submitted for the 0.1.2 reviewer field on October 15 (0 of 500 characters):

> 

Previous 0.1.1 reviewer field (September 19):

> Open https://md2xarticle.com/ > Example > Load example. Wait for preview, then Create X draft: review title, body and 2 images; no upload yet. Confirm to automatically open X Articles and create a draft. Use your own X account with Articles access. If asked, sign in in the X tab and retry from the review. Publishing is separate in X. Discard deletes the local staged job. No Article Studio login needed. Toolbar icon opens the website.

Full workflow for reference:

No Article Studio login or developer-managed service account is required.

1. Install the submitted extension, open https://md2xarticle.com/, and refresh the page if it was already open.
2. Click Example, then Load example. It contains text, a local sample image, a table, and a Mermaid flowchart. Wait for the preview to finish.
3. Click Create X draft in the website. The extension-owned review page opens with the title "A calmer way to publish", the prepared article body, and two image thumbnails. This step performs no X upload.
4. With no X Articles tab open, click Create X draft in the review. The extension opens https://x.com/compose/articles automatically and waits for it to load. If signed out, the X tab is focused and the review asks you to sign in before retrying. Discard staged article deletes the local staged job.
5. To test actual draft creation, use a reviewer-controlled X account with Articles access in the same Chrome profile. X controls account/subscription eligibility; we do not provide or operate X accounts. Repeat steps 2-3 and confirm Create X draft. No pre-opened X tab is required. This uploads the image assets and creates an unpublished X Article. Open the result in X to inspect the text, native table and image order. Publishing is a separate action in X.
6. Clicking the extension toolbar icon opens md2xarticle.com.

The extension uses a packaged @kaitox/x-article client in the X tab's MAIN world. It uses the page's X session, reads ct0 locally, and sends requests directly to X. It does not export credentials to the website or a developer server. X's private editor operation IDs can change, so X integration availability is subject to X's current service.

## Assets and package

- Icon: ../icons/icon-128.png (derived from the website's public/logo.png)
- Screenshots: screenshot-editor.png, screenshot-review.png (1280 × 800)
- Small promotional tile: small-promo.png (440 × 280)
- Package: `extension/store/article-studio-0.1.5.zip`, generated by `bun run build:store`
- Store build output: ../../dist-extension-store/, production origin only
- Development builds retain the localhost origins; do not upload their ZIP.

## Submission validation (September 16, 2026)

- All 47 tests passed, along with type checks, the production build, and the store build.
- Production-only store extension loaded in isolated Chromium against the live website. Bridge handoff, two-asset review, idempotent staging, missing-X-tab preflight, and discard passed.
- A locally intercepted X tab was found with the reduced permissions. The packaged MAIN-world runner blocked creation when authentication was absent. These checks made no requests to X's service and did not create an actual X draft.
- Deployed privacy and support pages returned HTTP 200. Cloudflare's build for `5630055` succeeded.
- Google accepted the ZIP and all required listing fields. Privacy disclosures were checked after saving. The user verified the publisher contact email before submission.
- The isolated `md2x-store-test` browser was closed after the original submission verification. Public availability was subsequently verified on September 19; live X draft creation remains unverified.

