# Double-click entry point for the AgentGraph desktop window (canvas and agent teams).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$url = 'http://127.0.0.1:4173'
try {
    Set-Location -LiteralPath $root
    if (!(Test-Path -LiteralPath '.\dist\src\cli.js') -or !(Test-Path -LiteralPath '.\web\dist\index.html')) {
        throw "AgentGraph needs a build. Run npm run build and npm run build:web in $root."
    }

    if (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue) {
        $existing = Invoke-RestMethod -Uri "$url/api/team" -MaximumRedirection 0 -TimeoutSec 5
        if ($existing.projects -notcontains $root -or !$existing.roles) {
            throw 'Port 4173 is used by a different project, an older AgentGraph server or another service.'
        }
    } else {
        # Wait for the CLI's listening message before opening Edge. Only the server is hidden.
        $node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
        if (!(Test-Path -LiteralPath $node)) { $node = (Get-Command node.exe).Source }
        $info = New-Object System.Diagnostics.ProcessStartInfo
        $info.FileName = $node
        $info.WorkingDirectory = $root
        $info.Arguments = 'dist/src/cli.js serve --port 4173'
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        $server = [System.Diagnostics.Process]::Start($info)
        $ready = $server.StandardOutput.ReadLineAsync()
        if (!$ready.Wait(15000)) { throw "AgentGraph did not report startup within 15 seconds. Check $url." }
        if ($ready.Result -ne "AgentGraph on $url") {
            if ($server.WaitForExit(1000)) { throw "Server failed to start. $($server.StandardError.ReadToEnd())" }
            throw "Unexpected startup response. $($ready.Result)"
        }
    }

    foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if (!$base) { continue }
        $edge = Join-Path $base 'Microsoft\Edge\Application\msedge.exe'
        if (Test-Path -LiteralPath $edge) {
            Start-Process -FilePath $edge -ArgumentList "--app=$url/" -WindowStyle Normal
            exit 0
        }
    }
    Start-Process "$url/"
} catch {
    $shell = New-Object -ComObject WScript.Shell
    [void]$shell.Popup($_.Exception.Message, 0, 'AgentGraph startup failed', 16)
    exit 1
}
