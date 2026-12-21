import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** Edge ships with Windows; shortcut: no Chrome/macOS/Linux lookup, those just print the URL. */
export function appWindowCommand(url: string, env = process.env, platform = process.platform) {
  if (platform !== "win32") return undefined;
  for (const base of [env["ProgramFiles(x86)"], env["ProgramFiles"]]) {
    const exe = base && join(base, "Microsoft", "Edge", "Application", "msedge.exe");
    if (exe && existsSync(exe)) return { exe, args: ["--app=" + url] };
  }
  return undefined;
}

/** Opens url in a chromeless app window. Returns false when no browser is found (caller has printed the URL). */
export function openAppWindow(url: string): boolean {
  const cmd = appWindowCommand(url);
  if (!cmd) return false;
  execFile(cmd.exe, cmd.args, { shell: false, windowsHide: true }).unref();
  return true;
}
