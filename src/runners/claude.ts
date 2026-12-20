import { CliRunner } from "./process.js";

export const claudeRunner = new CliRunner("claude", ["-p", "--no-session-persistence"]);
