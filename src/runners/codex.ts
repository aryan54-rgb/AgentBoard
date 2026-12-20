import { CliRunner } from "./process.js";

export const codexRunner = new CliRunner("codex", [
  "exec", "--sandbox", "workspace-write", "--ephemeral", "-",
]);
