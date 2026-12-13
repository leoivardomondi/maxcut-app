<#
.SYNOPSIS
Builds a Windows setup. With a code-signing certificate and an HTTPS
ManifestUrl, it also builds the installer and latest.json for that channel.
Publish the signed installer next to latest.json, then replace latest.json
after the installer upload is complete. Increase desktop-version.txt for
each release. Clients accept the certificate used to build their channel.
#>
param(
    [string]$InnoCompiler = 'ISCC.exe',
    [string]$WebViewInstaller,
    [string]$ManifestUrl,
    [string]$SigningThumbprint,
    [string]$SignTool = 'signtool.exe',
    [string]$ReleaseNotes = ''
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Set-Location $root
$version = (Get-Content -LiteralPath (Join-Path $root 'desktop-version.txt') -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'Invalid desktop version.' }
$compiler = (Get-Command $InnoCompiler -CommandType Application -ErrorAction Stop).Source
$release = Join-Path $root 'release'
if ($SigningThumbprint) { $release = Join-Path $release 'signed' }
$null = New-Item -ItemType Directory -Path $release -Force
$stage = Join-Path $release ('.stage-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $stage
$packageName = "MaxCut-Setup-$version.exe"
$productRegistryKey = 'Software\MaxCutStudio\Desktop'

try {
    if ($ManifestUrl) {
        $manifestUri = [Uri]::new($ManifestUrl)
        if (-not $manifestUri.IsAbsoluteUri -or $manifestUri.Scheme -ne 'https' -or $manifestUri.UserInfo -or $manifestUri.Fragment) {
            throw 'The update manifest base must be an HTTPS URL.'
        }
        if (-not $SigningThumbprint) { throw 'A production update channel requires a code-signing certificate.' }
    }
    if ($SigningThumbprint) {
        $sign = (Get-Command $SignTool -CommandType Application -ErrorAction Stop).Source
        $SigningThumbprint = $SigningThumbprint.Replace(' ', '')
        $certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$SigningThumbprint"
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $pin = [BitConverter]::ToString($sha.ComputeHash($certificate.RawData)).Replace('-', '') }
        finally { $sha.Dispose() }
    }

    $app = Join-Path $stage 'app'
    & (Join-Path $root 'build-desktop.ps1') -OutputDirectory $app
    if ($ManifestUrl) {
        @{ manifestUrl = $ManifestUrl; signerSha256 = $pin } | ConvertTo-Json -Compress |
            Set-Content -LiteralPath (Join-Path $app 'update-channel.json') -Encoding ASCII
    }
    $csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $launcher = Join-Path $stage 'MaxCutLauncher.exe'
    & $csc /nologo /optimize+ /target:winexe /platform:x64 /r:System.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll "/win32icon:$root\desktop-bin\maxcut.ico" "/out:$launcher" (Join-Path $root 'installer\Launcher.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Could not compile the MaxCut launcher.' }

    $arguments = @("/DAppVersion=$version", "/DStaging=$stage", "/DInstallKey=$productRegistryKey", "/O$stage")
    if ($WebViewInstaller) {
        $webViewPath = (Resolve-Path -LiteralPath $WebViewInstaller).Path
        $runtimeSignature = Get-AuthenticodeSignature -LiteralPath $webViewPath
        if ($runtimeSignature.Status -ne 'Valid' -or $runtimeSignature.SignerCertificate.Subject -notmatch '(?i)\bO=Microsoft Corporation\b') {
            throw 'The optional WebView2 installer must be signed by Microsoft.'
        }
        $arguments += "/DWebViewInstaller=$webViewPath"
    }
    if ($SigningThumbprint) {
        foreach ($file in @($launcher, (Join-Path $app 'MaxCut.exe'))) {
            & $sign sign /sha1 $SigningThumbprint /fd SHA256 /tr 'http://timestamp.digicert.com' /td SHA256 $file
            if ($LASTEXITCODE -ne 0) { throw 'Failed to sign the MaxCut executable.' }
        }
    }
    & $compiler @arguments (Join-Path $root 'installer\MaxCut.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup compilation failed.' }
    $package = Join-Path $stage $packageName
    if ($SigningThumbprint) {
        & $sign sign /sha1 $SigningThumbprint /fd SHA256 /tr 'http://timestamp.digicert.com' /td SHA256 $package
        if ($LASTEXITCODE -ne 0 -or (Get-AuthenticodeSignature -LiteralPath $package).Status -ne 'Valid') { throw 'Failed to sign or verify the MaxCut installer.' }
    }
    Move-Item -LiteralPath $package -Destination (Join-Path $release $packageName) -Force
    if ($ManifestUrl) {
        @{
            version = $version; installerUrl = $packageName;
            sha256 = (Get-FileHash -LiteralPath (Join-Path $release $packageName) -Algorithm SHA256).Hash.ToLowerInvariant();
            notes = $ReleaseNotes
        } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $release 'latest.json') -Encoding UTF8
    }
    Write-Host "Installer: $release\$packageName"
    if (-not $SigningThumbprint) { Write-Host 'Unsigned local installer. This package cannot be used for in-app updates.' }
} finally {
    $actual = Get-Item -LiteralPath $stage -ErrorAction SilentlyContinue
    if ($actual -and $actual.FullName.StartsWith($release + '\.stage-', [StringComparison]::OrdinalIgnoreCase) -and
        $actual.Parent.FullName -eq $release -and -not ($actual.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $actual.FullName -Recurse -Force
    }
}
