# Provider & Account Safety Rules

- Invoke provider CLIs (`claude`, `codex`, `agy`) directly via `execFile` with `shell: false`. Never wrap them in proxies, custom harnesses, or spoofed HTTP clients.
- Never read, copy, hash, or transmit provider auth/config files (e.g. `~/.claude.json`, `~/.codex/auth.json`, `CLAUDE_CONFIG_DIR`, OAuth tokens, or session cookies).
- Never add telemetry, analytics, crash reporting, or outbound HTTP requests in `src/`, `web/src/`, or `obsidian-plugin/`. Keep servers bound to `127.0.0.1` and frontend fetches relative to `/api/`.
- Never add automatic retry loops, cron/daemon scheduling, recursive agent spawning, or multi-account rotation on top of consumer CLI subscriptions.
- On quota or auth errors, stop and surface the diagnostic for manual review or reassignment instead of retrying automatically.

See `docs/provider-safety.md` for full rules and day-to-day usage guidance. `tests/provider-safety.test.ts` enforces the static invariants under `npm test`.
