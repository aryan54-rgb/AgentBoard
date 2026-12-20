import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { isId } from "./schema.js";

interface WorktreeTask {
  id: string;
  branch: string;
  worktree: string;
}

function git(cwd: string, args: string[]): string;
function git(cwd: string, args: string[], allowMissing: true): string | undefined;
function git(cwd: string, args: string[], allowMissing = false): string | undefined {
  // Never let an inherited Git hook environment redirect a checkout or index.
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_PREFIX"]) {
    delete env[key];
  }
  const result = spawnSync("git", args, { cwd, env, encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  if (allowMissing && result.status === 1) return undefined;
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `Git ${args[0]} failed in ${cwd}`);
  }
  return result.stdout.replace(/\r?\n$/, "");
}

function repository(root: string) {
  const dir = realpathSync.native(root);
  const top = git(dir, ["rev-parse", "--show-toplevel"]);
  if (relative(dir, top)) throw new Error("Run AgentGraph from the Git repository root");

  // NUL delimiters preserve spaces, Unicode and newlines in worktree paths.
  const records = git(dir, ["worktree", "list", "--porcelain", "-z"])
    .split("\0\0").filter(Boolean).map((record) => {
      const [location, ...fields] = record.split("\0");
      return {
        path: resolve(location.slice("worktree ".length)),
        branch: fields.find(field => field.startsWith("branch refs/heads/"))?.slice("branch refs/heads/".length),
        locked: fields.some(field => /^locked( |$)/.test(field)),
      };
    });
  return { dir, records };
}

function target(repo: ReturnType<typeof repository>, task: WorktreeTask) {
  const { id, branch, worktree } = task;
  if (!isId(id) || branch !== `feat/${id}` || worktree !== `../wt-${id}`) {
    throw new Error(`Invalid task worktree configuration for ${id}`);
  }
  const path = resolve(repo.dir, worktree);
  const record = repo.records.find(entry => !relative(entry.path, path));
  const stat = lstatSync(path, { throwIfNoEntry: false });
  const managed = record && record !== repo.records[0] && relative(repo.dir, path) !== ""
    && record.branch === branch && stat?.isDirectory() && !stat.isSymbolicLink()
    && lstatSync(join(path, ".git"), { throwIfNoEntry: false })?.isFile();
  return { path, record, stat, managed };
}

export function listWorktrees(root: string, tasks: WorktreeTask[]) {
  const repo = repository(root);
  return tasks.flatMap(task => {
    const { path, managed } = target(repo, task);
    return managed ? [{ id: task.id, branch: task.branch, path }] : [];
  });
}

function checkCheckout(repo: ReturnType<typeof repository>, task: WorktreeTask, removing: boolean) {
  const { path, record, managed } = target(repo, task);
  if (!managed) throw new Error(`No matching AgentGraph worktree at ${path}`);
  if (record?.locked) throw new Error(`Worktree is locked: ${path}`);

  // A stale registration can point at a replacement checkout. Verify both sides.
  const commonDir = (dir: string) => git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (relative(commonDir(repo.dir), commonDir(path)) ||
      git(path, ["symbolic-ref", "HEAD"]) !== `refs/heads/${task.branch}`) {
    throw new Error(`Unexpected repository or branch at ${path}`);
  }
  // Git can silently discard ignored files on removal, even without --force.
  const status = git(path, ["status", "--porcelain", "--untracked-files=normal",
    "--ignore-submodules=none", ...(removing ? ["--ignored=matching"] : [])]);
  if (status) throw new Error(`Worktree is not clean: ${path}\n${status}`);
  return path;
}

export function createWorktree(root: string, task: WorktreeTask): string {
  const repo = repository(root);
  const { path, record, stat } = target(repo, task);
  if (record) return checkCheckout(repo, task, false);
  if (stat) throw new Error(`Worktree path already exists: ${path}`);
  if (!git(repo.dir, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], true)) {
    throw new Error("Create an initial Git commit before adding a worktree");
  }
  const existing = git(repo.dir, ["show-ref", "--verify", "--quiet", `refs/heads/${task.branch}`], true);
  const args = existing === undefined ? ["-b", task.branch, path, "HEAD"] : [path, task.branch];
  git(repo.dir, ["worktree", "add", ...args]);
  // Verify the resulting checkout before handing it to a runner, including after Git hooks.
  return checkCheckout(repository(repo.dir), task, false);
}

export function removeWorktree(root: string, task: WorktreeTask): void {
  const repo = repository(root);
  const path = checkCheckout(repo, task, true);
  git(repo.dir, ["worktree", "remove", path]);
}

// Git exposes this lock to other AgentGraph processes and refuses normal removal.
export async function runInWorktree<T>(
  root: string,
  task: WorktreeTask,
  run: (cwd: string) => Promise<T>,
): Promise<T> {
  const path = createWorktree(root, task);
  git(root, ["worktree", "lock", "--reason", `AgentGraph ${task.id} (pid ${process.pid})`, path]);
  try {
    return await run(path);
  } finally {
    git(root, ["worktree", "unlock", path]);
  }
}
