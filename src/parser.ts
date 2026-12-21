import MarkdownIt from "markdown-it";
import { parseDocument } from "yaml";
import { type Task, validateFrontmatter } from "./schema.js";

const markdown = new MarkdownIt({ html: true });

function sections(body: string) {
  const tokens = markdown.parse(body, {});
  const lines = body.split("\n");
  const values = new Map<string, string>();
  let active: string | undefined;
  let start = 0;
  function finish(end: number) {
    if (active === undefined) return;
    // Preserve leading indentation, including Markdown code blocks.
    values.set(active, lines.slice(start, end).join("\n").replace(/^(?:[ \t]*\n)+/, "").trimEnd());
  }
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "heading_open" || token.level !== 0 || !token.map) continue;
    if (token.tag !== "h1" && token.tag !== "h2") continue;
    finish(token.map[0]);
    active = token.tag === "h2" ? tokens[index + 1]?.content : undefined;
    start = token.map[1];
    if (active && ["Spec", "Checklist", "Handoff Summary"].includes(active) && values.has(active)) {
      throw new Error(`Duplicate section ## ${active}`);
    }
  }
  finish(lines.length);
  function required(name: string) {
    const content = values.get(name);
    if (content === undefined) throw new Error(`Missing section ## ${name}`);
    return content;
  }
  const spec = required("Spec");
  if (!spec.trim()) throw new Error("## Spec must not be empty");
  return { spec, checklist: required("Checklist"), handoff: required("Handoff Summary") };
}

function countProgress(checklist: string) {
  const tokens = markdown.parse(checklist, {});
  let total = 0;
  let completed = 0;
  let quoteDepth = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.type === "blockquote_open") quoteDepth++;
    if (token.type === "blockquote_close") quoteDepth--;
    if (quoteDepth || token.type !== "list_item_open") continue;
    if (tokens[index + 1]?.type !== "paragraph_open") continue;
    const marker = tokens[index + 2]?.content.match(/^\[([ xX])\](?:\s|$)/);
    if (!marker) continue;
    total++;
    if (marker[1] !== " ") completed++;
  }
  return { completed, total };
}

export function parseTask(source: string): Task {
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const delimiter = /^---[ \t]*$/;
  if (!delimiter.test(lines[0] ?? "")) throw new Error("Missing YAML frontmatter");
  const end = lines.findIndex((line, index) => index > 0 && delimiter.test(line));
  if (end === -1) throw new Error("Unterminated YAML frontmatter");
  const doc = parseDocument(lines.slice(1, end).join("\n"));
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) throw new Error(`Invalid YAML frontmatter. ${issue.message}`);
  const raw = doc.toJS({ maxAliasCount: 0 });
  // Obsidian stores note links in list properties as quoted wiki links.
  if (Array.isArray(raw?.parent_ids)) {
    raw.parent_ids = raw.parent_ids.map((item: unknown) => typeof item === "string"
      ? /^\[\[(?:tasks\/)?([a-z0-9_-]+)(?:\.md)?\]\]$/.exec(item)?.[1] ?? item
      : item);
  }
  const fields = validateFrontmatter(raw);
  const content = sections(lines.slice(end + 1).join("\n"));
  return { ...fields, ...content, progress: countProgress(content.checklist) };
}
