import { execFile } from "node:child_process";
import type { Runner, RunnerInput } from "./types.js";

export class CliRunner implements Runner {
  constructor(
    readonly executable: string,
    readonly args: readonly string[],
    /** Append the prompt as the last argument instead of writing it to stdin (agy -p needs this). */
    readonly promptAsArg = false,
  ) {}

  run({ prompt, cwd }: RunnerInput): Promise<string> {
    return new Promise((resolve, reject) => {
      let inputError: Error | undefined;
      const child = execFile(
        this.executable,
        this.promptAsArg ? [...this.args, prompt] : this.args,
        { cwd, shell: false, windowsHide: true, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            const reason = error.signal ?? error.code ?? error.message;
            const detail = error.code === "ENOENT"
              ? "Check that the CLI is on PATH and the worktree exists."
              : (stderr.trim() || stdout.trim()).slice(-4096);
            reject(new Error(`${this.executable} failed (${reason}). ${detail}`.trim(), { cause: error }));
          } else if (inputError) {
            reject(inputError);
          } else {
            resolve(stdout);
          }
        },
      );
      // Early exits can break the pipe. Prefer the CLI's exit diagnostic when available.
      child.stdin?.on("error", (error) => { inputError = error; });
      child.stdin?.end(this.promptAsArg ? "" : prompt, "utf8");
    });
  }
}
