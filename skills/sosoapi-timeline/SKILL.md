---
name: sosoapi-timeline
description: Launch a local Story Timeline and multi-platform preview studio for reviewing chronological multi-timezone social waves side-by-side before publishing. Runs strictly on 127.0.0.1 without publishing.
---

Use Node.js 22.20 or newer. Run `node SKILL_DIR/scripts/timeline.mjs` with the commands below, where `SKILL_DIR` is the installation directory of this skill.

## Commands

- **Demo tour:** `node SKILL_DIR/scripts/timeline.mjs serve --demo`
  Opens a disposable multi-timezone demo featuring fictional brands (`Field Notes` and `Paper Kite`) with X, Threads, and LinkedIn side-by-side previews.
- **Review a local plan:** `node SKILL_DIR/scripts/timeline.mjs serve --plan ./timeline.json [--media-root ./media] [--port 0]`
  Loads a validated campaign timeline JSON and streams local images and MP4/WebM videos over `HTTP 206` byte-range requests bound strictly to `127.0.0.1`.
- **Validate a plan without serving:** `node SKILL_DIR/scripts/timeline.mjs validate --plan ./timeline.json`

## Review workflow

1. Keep the server running only during review and share its printed loopback URL (`http://127.0.0.1:PORT/#TOKEN`) only with the local user on the same machine.
2. Group related platform adaptations under one Story Drop in `drops[]` and link each scheduled slot via `dropId` in `slots[]`.
3. Provide explicit `whySplit`, `whyShort`, `whyFull`, and `gapAfter` scheduling reasons so timezone windows and cooldown spacing are transparent on screen.
4. Keep private campaign plans, personal handles, and raw MP4 files outside public Git repositories.
5. Approval buttons inside the studio export a structured review queue summary only; they never schedule or publish posts automatically. Hand off approved posts to `meta-browser-post` or the SosoAPI CLI separately.
