param([string]$OutputDirectory)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $root 'desktop-bin' }
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
$workspacePrefix = $root.TrimEnd('\') + '\'
if (-not $OutputDirectory.StartsWith($workspacePrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The desktop output must be inside the MaxCut workspace.'
}
$null = New-Item -ItemType Directory -Path $OutputDirectory -Force
$desktopVersion = (Get-Content -LiteralPath (Join-Path $root 'desktop-version.txt') -Raw).Trim()
if ($desktopVersion -notmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'Invalid desktop version.' }

Write-Host "=== Step 1: Building MaxCut Business Edition Production Web Bundle ==="
npm.cmd run build
if ($LASTEXITCODE -ne 0) {
    throw "npm run build failed with exit code $LASTEXITCODE"
}

Write-Host "=== Step 2: Compiling MaxCut $desktopVersion ==="
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) {
    throw "Could not locate .NET Framework csc.exe compiler."
}

$outExe = Join-Path $OutputDirectory 'MaxCut.exe'
$srcCs = Join-Path $root "desktop-bin\Program.cs"
$icoPath = Join-Path $root "desktop-bin\maxcut.ico"
$manifestPath = Join-Path $root "desktop-bin\app.manifest"
$wvCore = Join-Path $root "desktop-bin\Microsoft.Web.WebView2.Core.dll"
$wvWinForms = Join-Path $root "desktop-bin\Microsoft.Web.WebView2.WinForms.dll"
$versionSource = New-TemporaryFile

$cscArgs = @(
    "/nologo",
    "/optimize+",
    "/target:winexe",
    "/platform:x64",
    "/win32icon:$icoPath",
    "/win32manifest:$manifestPath",
    "/r:System.dll",
    "/r:System.Net.Http.dll",
    "/r:System.Security.dll",
    "/r:System.Windows.Forms.dll",
    "/r:System.Drawing.dll",
    "/r:System.Web.Extensions.dll",
    "/r:$wvCore",
    "/r:$wvWinForms",
    "/out:$outExe",
    "$srcCs",
    (Join-Path $root 'desktop-bin\ReportOutput.cs'),
    (Join-Path $root 'desktop-bin\DesktopUpdate.cs'),
    (Join-Path $root 'desktop-bin\AddonProfile.cs'),
    (Join-Path $root 'desktop-bin\UserDataStore.cs'),
    $versionSource.FullName
)

try {
    @"
[assembly: System.Reflection.AssemblyVersion("$desktopVersion")]
[assembly: System.Reflection.AssemblyFileVersion("$desktopVersion")]
[assembly: System.Reflection.AssemblyProduct("MaxCut Business Edition")]
"@ | Set-Content -LiteralPath $versionSource.FullName -Encoding UTF8
    & $csc @cscArgs
    if ($LASTEXITCODE -ne 0) { throw "csc.exe compilation failed with exit code $LASTEXITCODE" }
} finally {
    Remove-Item -LiteralPath $versionSource.FullName -Force
}

Write-Host '=== Step 3: Copying the offline interface and Windows runtime files ==='
$desktopDist = Join-Path $OutputDirectory 'dist'
if (Test-Path -LiteralPath $desktopDist) {
    $resolvedDist = Get-Item -LiteralPath $desktopDist
    if ($resolvedDist.FullName -ne $desktopDist -or -not $resolvedDist.FullName.StartsWith($workspacePrefix, [StringComparison]::OrdinalIgnoreCase) -or ($resolvedDist.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected desktop bundle directory.'
    }
    Remove-Item -LiteralPath $resolvedDist.FullName -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $root 'dist') -Destination $desktopDist -Recurse -Force
$nativeSource = Join-Path $root 'desktop-bin'
if ($OutputDirectory -ne $nativeSource) {
    foreach ($file in @('MaxCut.exe.config', 'maxcut.ico', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
        Copy-Item -LiteralPath (Join-Path $nativeSource $file) -Destination $OutputDirectory
    }
}

Write-Host "=== Success! Standalone offline binary built at: $outExe ==="
