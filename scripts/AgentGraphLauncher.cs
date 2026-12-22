using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Windows.Forms;

// The desktop shortcut supplies the project root. Older shortcuts also pass "board" or "team"; both now open the one app.
internal static class AgentGraphLauncher
{
    const int Port = 4173;

    static bool Listening(int port)
    {
        foreach (var ep in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            if (ep.Port == port && (ep.Address.Equals(IPAddress.Loopback) || ep.Address.Equals(IPAddress.Any)))
                return true;
        return false;
    }

    static void StartServer(string root)
    {
        string node = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
        if (!File.Exists(node)) throw new FileNotFoundException("Cannot find Node.js at " + node);
        var info = new ProcessStartInfo(node, "dist/src/cli.js serve --port " + Port) {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        using (var server = Process.Start(info))
        {
            var ready = server.StandardOutput.ReadLineAsync();
            if (!ready.Wait(15000)) throw new Exception("The local server did not start within 15 seconds.");
            if (ready.Result == null)
                throw new Exception("AgentGraph could not start. " +
                    (server.WaitForExit(1000) ? server.StandardError.ReadToEnd() : "Check port " + Port));
        }
    }

    static string Dashboard(string root)
    {
        string host = "http://127.0.0.1:" + Port;
        if (!File.Exists(Path.Combine(root, "dist", "src", "cli.js")) ||
            !File.Exists(Path.Combine(root, "web", "dist", "index.html")))
            throw new Exception("Missing AgentGraph build in " + root + ". Run npm run build and npm run build:web.");
        if (!Listening(Port)) StartServer(root);

        // Only check the loopback API and never follow redirects.
        var check = (HttpWebRequest)WebRequest.Create(host + "/api/team");
        check.Proxy = null;
        check.AllowAutoRedirect = false;
        check.Timeout = 6000;
        Dictionary<string,object> data;
        try {
            using (var response = check.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
                data = new JavaScriptSerializer { MaxJsonLength = 16777216 }.Deserialize<Dictionary<string,object>>(reader.ReadToEnd());
        } catch (WebException) {
            data = null;
        }
        if (data == null || !data.ContainsKey("projects"))
            throw new Exception("An older AgentGraph server or a different service is using port " + Port +
                ". Close it (or its console window) and open AgentGraph again.");
        int index = 0;
        foreach (string project in (System.Collections.IEnumerable)data["projects"]) {
            if (String.Equals(project, root, StringComparison.OrdinalIgnoreCase)) {
                if (index != 0) throw new Exception("Select this project in the AgentGraph window already open at " + host);
                return host + "/";
            }
            index++;
        }
        throw new Exception("AgentGraph is already open for a different repository on port " + Port + ".");
    }

    [STAThread]
    static int Main(string[] args)
    {
        try {
            if (args.Length < 1 || args.Length > 2)
                throw new Exception("Open AgentGraph using the desktop shortcut.");
            string url = Dashboard(Path.GetFullPath(args[0]));
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            return 0;
        } catch (Exception e) {
            MessageBox.Show(e.Message, "AgentGraph could not open", MessageBoxButtons.OK,
                MessageBoxIcon.Error, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly);
            return 1;
        }
    }
}
