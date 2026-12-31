<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Working on Two Laptops (T470 and X390)

- **At the start of every chat:** `bin/check-origin` checks whether `origin/main` is ahead. Claude runs it by itself (a hook in `.claude/settings.json`); in Antigravity, run it first. It updates a clean `main` by fast-forward and prints nothing when all is well. If it says it changed nothing (uncommitted changes, or new commits on both sides), stop and tell the user before working. Never stash, reset or rebase without asking.
- **Switching laptops without deploying:** pushing `main` deploys to production, so when the user asks to move unfinished or undeployed work, commit it and push to a side branch: `git push origin HEAD:sync/<t470|x390>`. Vercel builds nothing on `sync/*`. On the other laptop, fetch and `git merge --ff-only origin/sync/<name>`.
- **The repo is public, side branches included.** Before any push, check that the commits hold no player details, keys or chat transcripts.
- **Chats and memory** are not in git; Syncthing copies them between the laptops. `ai-threads handoff` (`/handoff`) exports this laptop's chats to `.handoff/`, and `/threads` picks them up. Lasting project rules live in `.handoff/memory/`, a link to Claude's memory folder: read its `MEMORY.md`, if there is one, at the start of each chat. If a `*.sync-conflict-*` file appears in either, merge it into the original and delete it.
- **Not synced:** the local database and the `.env*` files.
