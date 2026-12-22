using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Net;
using System.Net.NetworkInformation;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Double-click app for AgentGraph. The shortcut passes the AgentGraph folder (older shortcuts add "board"
// or "team", which is ignored). It rebuilds when the sources changed, replaces a server running an older
// build, opens the app window and, when that window closes, stops the server it started.
internal static class AgentGraphLauncher
{
    const int Port = 4173;
    static readonly string Host = "http://127.0.0.1:" + Port;

    static bool Listening()
    {
        foreach (var ep in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            if (ep.Port == Port && (ep.Address.Equals(IPAddress.Loopback) || ep.Address.Equals(IPAddress.Any)))
                return true;
        return false;
    }

    static DateTime Newest(string root, params string[] paths)
    {
        var newest = DateTime.MinValue;
        foreach (var path in paths) {
            string full = Path.Combine(root, path);
            var files = Directory.Exists(full) ? Directory.GetFiles(full, "*", SearchOption.AllDirectories)
                : File.Exists(full) ? new[] { full } : new string[0];
            foreach (var file in files) {
                var time = File.GetLastWriteTimeUtc(file);
                if (time > newest) newest = time;
            }
        }
        return newest;
    }

    /// <summary>When the current build was made: the older of the server and web outputs, or MinValue.</summary>
    static DateTime Built(string root)
    {
        string cli = Path.Combine(root, "dist", "src", "cli.js"), web = Path.Combine(root, "web", "dist", "index.html");
        if (!File.Exists(cli) || !File.Exists(web)) return DateTime.MinValue;
        var a = File.GetLastWriteTimeUtc(cli); var b = File.GetLastWriteTimeUtc(web);
        return a < b ? a : b;
    }

    static void Build(string root)
    {
        using (var note = new Form { Text = "AgentGraph", Width = 360, Height = 120, ControlBox = false,
            FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterScreen })
        {
            note.Controls.Add(new Label { Text = "Building AgentGraph…", Dock = DockStyle.Fill, TextAlign = System.Drawing.ContentAlignment.MiddleCenter });
            note.Show();
            var info = new ProcessStartInfo("cmd.exe", "/d /c npm run build && npm run build:web") {
                WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            using (var build = Process.Start(info))
            {
                var output = build.StandardOutput.ReadToEndAsync();
                var errors = build.StandardError.ReadToEndAsync();
                while (!build.WaitForExit(100)) Application.DoEvents();
                if (build.ExitCode != 0) {
                    string log = output.Result + errors.Result;
                    throw new Exception("The build failed. Run npm run build in " + root + " for details.\n\n" +
                        (log.Length > 1500 ? log.Substring(log.Length - 1500) : log));
                }
            }
        }
    }

    /// <summary>AgentGraph servers on the launcher's port, as process id and start time.</summary>
    static List<KeyValuePair<int, DateTime>> Servers()
    {
        var found = new List<KeyValuePair<int, DateTime>>();
        using (var query = new ManagementObjectSearcher("SELECT ProcessId, CommandLine, CreationDate FROM Win32_Process WHERE Name='node.exe'"))
            foreach (ManagementObject p in query.Get()) {
                string cmd = (string)p["CommandLine"] ?? "";
                var port = Regex.Match(cmd, @"--port\s+(\d+)");
                if (!Regex.IsMatch(cmd, @"cli\.js""? (team )?serve") || (port.Success && port.Groups[1].Value != Port.ToString())) continue;
                found.Add(new KeyValuePair<int, DateTime>(Convert.ToInt32(p["ProcessId"]),
                    ManagementDateTimeConverter.ToDateTime((string)p["CreationDate"]).ToUniversalTime()));
            }
        return found;
    }

    static string Get(string path)
    {
        var request = (HttpWebRequest)WebRequest.Create(Host + path);
        request.Proxy = null;  // loopback only, never through a proxy
        request.AllowAutoRedirect = false;
        request.Timeout = 6000;
        try {
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
                return reader.ReadToEnd();
        } catch (WebException) { return null; }
    }

    /// <summary>True while a task run or team delegation is in progress, so the server must not be stopped.</summary>
    static bool Busy()
    {
        // Quotes inside task text arrive escaped (\"), so these patterns only match real JSON fields.
        string graph = Get("/api/graph"), team = Get("/api/team");
        return (graph != null && graph.Contains("\"state\":\"running\"")) ||
               (team != null && Regex.IsMatch(team, "\"status\":\"(running|planning|reviewing)\""));
    }

    static int StartServer(string root)
    {
        string node = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
        if (!File.Exists(node)) throw new FileNotFoundException("Cannot find Node.js at " + node);
        var info = new ProcessStartInfo(node, "dist/src/cli.js serve --port " + Port) {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        var server = Process.Start(info);
        var ready = server.StandardOutput.ReadLineAsync();
        if (!ready.Wait(15000)) throw new Exception("The local server did not start within 15 seconds.");
        if (ready.Result == null)
            throw new Exception("AgentGraph could not start. " +
                (server.WaitForExit(1000) ? server.StandardError.ReadToEnd() : "Check port " + Port));
        return server.Id;
    }

    static void CheckProject(string root)
    {
        string body = Get("/api/team");
        var data = body == null ? null : new JavaScriptSerializer { MaxJsonLength = 16777216 }.Deserialize<Dictionary<string, object>>(body);
        if (data == null || !data.ContainsKey("projects"))
            throw new Exception("A different service is using port " + Port + ". Close it and open AgentGraph again.");
        int index = 0;
        foreach (string project in (System.Collections.IEnumerable)data["projects"]) {
            if (String.Equals(project, root, StringComparison.OrdinalIgnoreCase)) {
                if (index != 0) throw new Exception("Select this project in the AgentGraph window already open at " + Host);
                return;
            }
            index++;
        }
        throw new Exception("AgentGraph is already open for a different repository on port " + Port + ".");
    }

    /// <summary>Opens an Edge app window and returns its process, or opens the default browser and returns null.</summary>
    static Process OpenWindow()
    {
        foreach (var dir in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                                    Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) }) {
            string edge = Path.Combine(dir, "Microsoft", "Edge", "Application", "msedge.exe");
            if (!File.Exists(edge)) continue;
            // A profile of its own gives the window its own Edge process, so the launcher can tell when it closes.
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AgentGraph", "edge");
            return Process.Start(new ProcessStartInfo(edge, "--app=" + Host + "/ --user-data-dir=\"" + profile +
                "\" --no-first-run --no-default-browser-check") { UseShellExecute = false });
        }
        Process.Start(new ProcessStartInfo(Host + "/") { UseShellExecute = true });
        return null;
    }

    [STAThread]
    static int Main(string[] args)
    {
        try {
            if (args.Length < 1 || args.Length > 2) throw new Exception("Open AgentGraph using the desktop shortcut.");
            string root = Path.GetFullPath(args[0]).TrimEnd('\\');
            if (!File.Exists(Path.Combine(root, "package.json"))) throw new Exception("Not an AgentGraph folder: " + root);

            if (Newest(root, "src", Path.Combine("web", "src"), Path.Combine("web", "index.html"), "package.json") > Built(root)) Build(root);
            DateTime built = Built(root);

            // A server started before the current build serves old code: replace it unless it is mid-run.
            bool replaced = false;
            foreach (var server in Servers())
                if (server.Value < built && !Busy()) {
                    try { Process.GetProcessById(server.Key).Kill(); } catch (ArgumentException) { /* already gone */ }
                    replaced = true;
                }
            for (int i = 0; replaced && i < 50 && Listening(); i++) Thread.Sleep(100);

            int started = Listening() ? 0 : StartServer(root);
            CheckProject(root);
            var window = OpenWindow();
            if (window == null || started == 0) return 0;
            window.WaitForExit();
            // shortcut: a run still going on keeps the server alive until the next launch replaces it.
            if (!Busy()) try { Process.GetProcessById(started).Kill(); } catch (ArgumentException) { /* already gone */ }
            return 0;
        } catch (Exception e) {
            MessageBox.Show(e.Message, "AgentGraph could not open", MessageBoxButtons.OK,
                MessageBoxIcon.Error, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly);
            return 1;
        }
    }
}
