import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import test from "node:test";

const repoRoot = resolve(import.meta.dirname, "../..");
const codeExts = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile() && codeExts.has(extname(entry.name))) files.push(full);
  }
  return files;
}

const forbiddenBackendAndPlugin: [RegExp, string][] = [
  [/claude\.json|auth\.json|credentials\.json|CLAUDE_CONFIG_DIR/i, "credential/auth file access"],
  [/\b(posthog|mixpanel|amplitude|sentry|telemetry|analytics)\b|ingest\./i, "telemetry or analytics"],
  [/\b(oauth|anthropic-beta|x-api-key)\b|authorization\s*:/i, "OAuth or provider header handling"],
  [/\bfetch\s*\(|(?:https?|node:https?)\.request\s*\(/i, "outbound HTTP call"],
];

const forbiddenWeb: [RegExp, string][] = [
  [/claude\.json|auth\.json|credentials\.json|CLAUDE_CONFIG_DIR/i, "credential/auth file access"],
  [/\b(posthog|mixpanel|amplitude|sentry|telemetry|analytics)\b|ingest\./i, "telemetry or analytics"],
  [/\b(oauth|anthropic-beta|x-api-key)\b/i, "OAuth or provider header handling"],
];

function assertLocalUrlsOnly(file: string, content: string) {
  for (const match of content.matchAll(/https?:\/\/[^\s"'`<>)]*/gi)) {
    const url = match[0];
    // Allow local host-header parsing (`http://${value}`) and origin comparison (`"http://" + req.headers.host`).
    if (url === "http://${value}" || url === "http://") continue;
    // Allow synthetic URL base parsing and dynamic port prefixes like `"http://127.0.0.1:" + port`.
    assert.match(
      url,
      /^https?:\/\/(127\.0\.0\.1|localhost)(:\d*|\/|$)/i,
      `${relative(repoRoot, file)} contains non-local URL: ${url}`,
    );
  }
}

test("backend and plugin avoid credential reads, telemetry, OAuth spoofing, and outbound HTTP", () => {
  const files = [...walk(join(repoRoot, "src")), ...walk(join(repoRoot, "obsidian-plugin"))];
  assert.ok(files.length > 0);
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const rel = relative(repoRoot, file);
    for (const [pattern, reason] of forbiddenBackendAndPlugin) {
      assert.ok(!pattern.test(content), `${rel} violates provider safety rule (${reason})`);
    }
    assertLocalUrlsOnly(file, content);
  }
});

test("web frontend keeps fetches relative to /api and avoids telemetry or non-local URLs", () => {
  const files = walk(join(repoRoot, "web", "src"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const rel = relative(repoRoot, file);
    for (const [pattern, reason] of forbiddenWeb) {
      assert.ok(!pattern.test(content), `${rel} violates provider safety rule (${reason})`);
    }
    for (const match of content.matchAll(/\bfetch\s*\(\s*(["'`])([^"'`]*)\1/g)) {
      const target = match[2]!;
      assert.ok(target.startsWith("/api/"), `${rel} fetches non-API target: ${target}`);
    }
    assertLocalUrlsOnly(file, content);
  }
});

test("claude runner invokes the official local CLI without a shell", () => {
  const claude = readFileSync(join(repoRoot, "src", "runners", "claude.ts"), "utf8");
  assert.match(claude, /new CliRunner\("claude",\s*\["-p",\s*"--no-session-persistence"\]\)/);
  const proc = readFileSync(join(repoRoot, "src", "runners", "process.ts"), "utf8");
  assert.match(proc, /shell:\s*false/);
  const server = readFileSync(join(repoRoot, "src", "server.ts"), "utf8");
  assert.match(server, /\.listen\([^,]+,\s*"127\.0\.0\.1"/);
});
