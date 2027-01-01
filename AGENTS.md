# X Article Studio project rules

- This is an independent Git repository. Confirm the repository root and current branch before editing. Use an isolated feature branch or worktree and leave the primary checkout on a clean `main`.
- Use Bun for dependency installation and project scripts, and `cf` for Cloudflare builds and deployments. Keep `bun.lock` authoritative and avoid introducing `pnpm` or `npm` into the project workflow. Run `bun run check` and `bun run test` before review.
- Keep draft text and attachments in the browser. Never send them to a project server, analytics service or third-party processing service. The companion sends content only to X when the user explicitly starts the X draft handoff.
- Before publishing or promoting the extension, verify the live version on the [Chrome Web Store listing](https://chromewebstore.google.com/detail/ojpjldmiiibgjnbjfiacaoenfgpdhbbh). Match public claims to that version and its available features.
