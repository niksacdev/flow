# Security and privacy

This is a public repository for a developer preview. Treat every pushed branch, comment, check log and attachment as public. Use fictitious material for examples, recordings, screenshots and reports. Keep real vaults, microphone captures, local settings, plugin keys, models and release archives outside the checkout.

## Before pushing

1. Install Node.js 24, Go 1.27.5 or newer and [Gitleaks](https://github.com/gitleaks/gitleaks/releases) 8.30.1 or newer. Run `npm ci --ignore-scripts`. Inspect any existing Git hook configuration before selecting the repository hooks with `npm run hooks:install`.
2. Inspect `git diff --cached --stat` and `git diff --cached`. Review metadata and contents of binary files separately. The pre-commit hook checks the staged tree with Gitleaks, blocks force-added ignored files, checks whitespace, formatting and types, and runs the unit tests and Go vet locally. It uses the installed dependencies. Reinstall after lockfile changes.
3. Run `gitleaks git --redact --log-opts="origin/main..HEAD" .` on the outgoing commits. Run `npm audit` against the public package list and `govulncheck ./...` from the launcher directory. Run `npm run build` and `npm run test:browser` with a disposable profile. Review the findings before pushing.

A scanner can miss private prose, credentials or identifying media. Hooks can be disabled. Public CI runs too late to prevent disclosure in a push. If a secret is exposed, revoke it immediately, check its use and notify the maintainer privately. Use GitHub private vulnerability reporting when available. Keep private details out of public issues.

## Local model boundaries

The editor limits model and plugin connections to loopback. A local server can log requests. Verify which process owns the port. Browser extensions, device sharing and synced folders can expose data independently. Flow provides no additional disk encryption. Test with disposable vaults and keep backups.

The application chooses tools, validates arguments, limits steps and checks deadlines. The model cannot grant permissions. Each approved Obsidian read is bound to a chosen path and endpoint. Disable the adapter to revoke pending access. An approved result can appear in the answer. Review changes and exports yourself.

For implementation guidance see [OpenAI’s agent safety guidance](https://developers.openai.com/api/docs/guides/agent-builder-safety) and [agent workflow guide](https://developers.openai.com/api/docs/guides/agents/sdk). Flow uses an application-owned TypeScript loop with local models. No hosted session, API key or external tracing service is required. [Agent tests](tests/agent.test.ts) and [Obsidian tests](tests/obsidian.test.ts) exercise these boundaries.

## Mac desktop build

The Electron renderer is isolated and sandboxed. The preload exposes only setup status, selection, cancellation and status events. Only bundled assets are mapped to the editor origin. No port serves the desktop interface. The main process restricts renderer requests to local model endpoints and the optional Obsidian adapter. Managed servers require a random per-launch credential and an identity check. Other user-configured local services have their own trust boundaries.

Desktop downloads use fixed revisions, byte counts, HTTPS distribution hosts and SHA-256 hashes. The disk image has an ad hoc signature for the developer preview. This does not authenticate the publisher. Public distribution requires Developer ID signing, hardened runtime review and Apple notarization. Keep signing material out of the repository and pull request jobs.
