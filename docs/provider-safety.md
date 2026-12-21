# Provider & Account Safety Rules

This guide keeps AgentGraph compliant with provider terms (Claude Code, Codex, AGY) so normal subscription usage stays close to running the official CLIs in your own terminal.

## Automated codebase rules

`tests/provider-safety.test.ts` runs as part of `npm test` and blocks changes that introduce the issues behind third-party harness controversies and OAuth bans:

1. **No credential or auth file access** — Do not read, hash, copy, or transmit `~/.claude.json`, `~/.codex/auth.json`, `CLAUDE_CONFIG_DIR`, `credentials.json`, or OAuth tokens.
2. **No OAuth extraction or header spoofing** — Do not send `Authorization`, `x-api-key`, or `anthropic-beta` headers, or mimic official CLI clients over HTTP.
3. **No telemetry or external network calls** — No PostHog, analytics, ingest endpoints, `fetch()`, `http.request`, or `https.request` in `src/` or `obsidian-plugin/`. All frontend `fetch()` calls in `web/src/` must stay relative to `/api/`.
4. **Official CLI execution only** — `src/runners/claude.ts` invokes the unmodified local `claude` binary via `CliRunner` (`execFile` with `shell: false`), inheriting your normal environment.
5. **No hidden automation loops** — No auto-retry loops, background cron scheduling, recursive spawning, or multi-account rotation.

`AGENTS.md` summarizes these rules so coding agents editing this repository follow them automatically.

## Day-to-day usage checklist (stay safe on existing plans)

- **Use the official CLIs as installed** — log in through the native CLI flows and keep them updated. Never paste subscription OAuth tokens into third-party wrappers or proxies.
- **Stay human-paced** — trigger plans and runs when you are actively working. Do not hook `claude -p` into cron jobs or unattended retry loops.
- **Spread work across providers** — keep the default role split (Claude as lead/planner/reviewer, Codex and AGY as workers) so no single subscription takes all parallel load.
- **Keep one account and normal network settings** — avoid rotating multiple subscription accounts, sharing logins, or running through VPNs/unsupported regions.
- **Stop on limits instead of bypassing them** — if a run hits a quota or rate limit, pause or reassign the failed job to another worker role rather than hammering retries.
- **Use an API key only if needed** — if you later build unattended CI/CD or 24/7 automation, set `ANTHROPIC_API_KEY` in your environment so `claude` bills pay-as-you-go (no code change required because `CliRunner` inherits the environment).
