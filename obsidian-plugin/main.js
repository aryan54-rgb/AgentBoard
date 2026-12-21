const { Plugin, Modal, Notice } = require("obsidian");
const { execFile } = require("node:child_process");
const path = require("node:path");

module.exports = class AgentGraphPlugin extends Plugin {
  onload() {
    const vault = this.app.vault.adapter.getBasePath?.();
    if (!vault || path.basename(vault) !== ".agentgraph") {
      new Notice("Open the .agentgraph directory as your vault.");
      return;
    }
    const cwd = path.dirname(vault);
    const cli = path.join(cwd, "dist", "src", "cli.js");
    const command = (id, name, callback) => this.addCommand({ id, name, callback });
    const invoke = (...args) => {
      new Notice(`AgentGraph · ${args.join(" ")}`);
      execFile("node", [cli, ...args], { cwd, shell: false, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
        (err, stdout, stderr) => {
          const modal = new Modal(this.app);
          modal.titleEl.setText(err ? "AgentGraph failed" : "AgentGraph · " + args.join(" "));
          const output = err?.code === "ENOENT" ? "Check the project path and make Node.js 24+ available on PATH."
            : err ? stderr || err.message : stdout;
          modal.contentEl.createEl("pre", { text: output });
          modal.open();
        });
    };
    const activeTask = () => {
      const file = this.app.workspace.getActiveFile();
      if (!file || !/^tasks\/[^/]+\.md$/i.test(file.path)) return;
      const task = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (typeof task?.id === "string" && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(task.id)) return task;
    };
    command("validate", "Validate graph", () => invoke("validate"));
    command("sync", "Refresh vault views", () => invoke("obsidian", "sync"));
    command("board", "Open local board", () => require("electron").shell.openExternal("http://127.0.0.1:4173/"));
    command("preview", "Preview active task prompt", () => {
      const task = activeTask();
      if (!task) return new Notice("Open a task with a valid ID in tasks/.");
      invoke("context", task.id);
    });
    command("execute", "Run active task with confirmation", () => {
      const task = activeTask();
      if (!task) return new Notice("Open a task with a valid ID in tasks/.");
      const { id, runner } = task;
      const modal = new Modal(this.app);
      modal.titleEl.setText(`Run ${id} with ${runner}?`);
      modal.contentEl.createEl("p", {
        text: "This launches a live agent using the saved task. It can change files, send project data to a provider and consume quota.",
      });
      modal.contentEl.createEl("button", { text: "Cancel" }).onclick = () => modal.close();
      modal.contentEl.createEl("button", { text: "Run live", cls: "mod-warning" }).onclick = () => {
        modal.close();
        const current = activeTask();
        if (!current || current.id !== id || current.runner !== runner) {
          return new Notice("Task changed. Review it before running.");
        }
        invoke("run", id, "--execute");
      };
      modal.open();
    });
  }
};
