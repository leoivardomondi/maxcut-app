using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

static class Launcher
{
    private const string InstallKey = @"Software\MaxCutStudio\Desktop";
    private const string AppMutexName = @"Local\MaxCutStudio.InstalledDesktop";
    private const string GithubLatestApi = "https://api.github.com/repos/leoivardomondi/maxcut-app/releases/latest";
    private const string GithubReleasesPage = "https://github.com/leoivardomondi/maxcut-app/releases/latest";

    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            if (args.Length == 1 && args[0] == "--check-install")
            {
                return FindInstalledExecutable(root) != null ? 0 : 1;
            }
            if (args.Length >= 1 && (args[0] == "--launcher" || args[0] == "--update"))
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new LauncherForm(root, args[0] == "--update"));
                return 0;
            }

            string executable = FindInstalledExecutable(root);
            if (executable == null)
            {
                throw new InvalidOperationException(
                    "MaxCut installation files could not be found. Run MaxCut Setup to repair the installation.");
            }
            string file = args.Length == 1 && File.Exists(args[0]) ? Path.GetFullPath(args[0]) : null;
            StartMaxCut(executable, file);
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "MaxCut", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    internal static void StartMaxCut(string executable, string file)
    {
        Process.Start(new ProcessStartInfo(executable)
        {
            WorkingDirectory = Path.GetDirectoryName(executable),
            Arguments = file == null ? "" : "\"" + file + "\"",
            UseShellExecute = false
        });
    }

    internal static string ReadRegistryValue(string name)
    {
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(InstallKey))
        {
            return key == null ? null : key.GetValue(name) as string;
        }
    }

    internal static string FindInstalledExecutable(string root)
    {
        string current = ReadRegistryValue("CurrentVersion");
        string previous = ReadRegistryValue("PreviousVersion");
        return FindBuild(root, current) ?? FindBuild(root, previous);
    }

    internal static string FindBuild(string root, string version)
    {
        Version number;
        if (String.IsNullOrWhiteSpace(version) || !Version.TryParse(version, out number) ||
            number.Revision < 0 || version != number.ToString(4))
        {
            return null;
        }
        string dir = Path.Combine(root, "versions", version);
        string executable = Path.Combine(dir, "MaxCut.exe");
        return File.Exists(executable) && File.Exists(Path.Combine(dir, "dist", "index.html")) ? executable : null;
    }

    internal sealed class GithubReleaseInfo
    {
        public string Version;
        public string Notes;
        public string InstallerName;
        public string InstallerUrl;
        public string Sha256Url;
        public string HtmlUrl;
    }

    private sealed class LauncherForm : Form
    {
        private readonly string root;
        private readonly bool autoUpdate;
        private readonly Label titleLabel;
        private readonly Label versionLabel;
        private readonly Label statusLabel;
        private readonly ProgressBar progressBar;
        private readonly TextBox notesBox;
        private readonly Button updateBtn;
        private readonly Button launchBtn;
        private readonly Button rollbackBtn;
        private readonly Button recheckBtn;
        private readonly Button closeBtn;
        private GithubReleaseInfo latestRelease;
        private bool busy;

        public LauncherForm(string installRoot, bool startAutoUpdate)
        {
            root = installRoot;
            autoUpdate = startAutoUpdate;

            Text = "MaxCut Launcher";
            ClientSize = new Size(520, 400);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(245, 246, 248);
            Font = new Font("Segoe UI", 9f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var banner = new Panel
            {
                Dock = DockStyle.Top,
                Height = 56,
                BackColor = Color.FromArgb(228, 232, 238),
                Padding = new Padding(16, 10, 16, 8)
            };
            titleLabel = new Label
            {
                Text = "MaxCut Business Edition — Launcher & Updates",
                Font = new Font("Segoe UI", 12f, FontStyle.Bold),
                ForeColor = Color.FromArgb(20, 20, 20),
                AutoSize = true,
                Location = new Point(14, 8)
            };
            string currentVer = ReadRegistryValue("CurrentVersion") ?? "Unknown";
            versionLabel = new Label
            {
                Text = "Installed version: " + currentVer,
                ForeColor = Color.FromArgb(70, 70, 70),
                AutoSize = true,
                Location = new Point(15, 33)
            };
            banner.Controls.Add(titleLabel);
            banner.Controls.Add(versionLabel);
            Controls.Add(banner);

            statusLabel = new Label
            {
                Text = "Checking GitHub for the latest MaxCut release...",
                Location = new Point(16, 68),
                Size = new Size(488, 20),
                ForeColor = Color.FromArgb(30, 30, 30)
            };
            Controls.Add(statusLabel);

            progressBar = new ProgressBar
            {
                Location = new Point(16, 92),
                Size = new Size(488, 18),
                Style = ProgressBarStyle.Marquee
            };
            Controls.Add(progressBar);

            notesBox = new TextBox
            {
                Location = new Point(16, 120),
                Size = new Size(488, 180),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.White,
                Text = "Connecting to GitHub Releases..."
            };
            Controls.Add(notesBox);

            updateBtn = new Button
            {
                Text = "Update && Launch",
                Location = new Point(16, 314),
                Size = new Size(134, 30),
                Enabled = false,
                BackColor = Color.FromArgb(0, 120, 215),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            updateBtn.Click += async (s, e) => await RunUpdateAsync();
            Controls.Add(updateBtn);

            launchBtn = new Button
            {
                Text = "Launch Installed",
                Location = new Point(158, 314),
                Size = new Size(122, 30)
            };
            launchBtn.Click += (s, e) =>
            {
                string exe = FindInstalledExecutable(root);
                if (exe != null)
                {
                    StartMaxCut(exe, null);
                    Close();
                }
                else
                {
                    MessageBox.Show("Installed MaxCut build not found.", "MaxCut Launcher", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };
            Controls.Add(launchBtn);

            string prev = ReadRegistryValue("PreviousVersion");
            bool canRollback = !String.IsNullOrWhiteSpace(prev) && FindBuild(root, prev) != null;
            rollbackBtn = new Button
            {
                Text = "Rollback",
                Location = new Point(288, 314),
                Size = new Size(88, 30),
                Enabled = canRollback
            };
            rollbackBtn.Click += (s, e) => DoRollback();
            Controls.Add(rollbackBtn);

            recheckBtn = new Button
            {
                Text = "Recheck Latest Version",
                Location = new Point(16, 350),
                Size = new Size(160, 30)
            };
            recheckBtn.Click += async (s, e) => await CheckForUpdatesAsync(false);
            Controls.Add(recheckBtn);

            closeBtn = new Button
            {
                Text = "Close",
                Location = new Point(420, 314),
                Size = new Size(84, 30)
            };
            closeBtn.Click += (s, e) => Close();
            Controls.Add(closeBtn);

            Shown += async (s, e) => await CheckForUpdatesAsync(true);
        }

        private void DoRollback()
        {
            string prev = ReadRegistryValue("PreviousVersion");
            string exe = FindBuild(root, prev);
            if (exe == null) return;
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(InstallKey))
            {
                if (key != null) key.SetValue("CurrentVersion", prev, RegistryValueKind.String);
            }
            StartMaxCut(exe, null);
            Close();
        }

        private void SetBusy(bool isBusy, bool marquee)
        {
            busy = isBusy;
            updateBtn.Enabled = !isBusy && latestRelease != null && IsNewerThanInstalled(latestRelease.Version);
            launchBtn.Enabled = !isBusy;
            recheckBtn.Enabled = !isBusy;
            closeBtn.Enabled = !isBusy;
            progressBar.Style = marquee ? ProgressBarStyle.Marquee : ProgressBarStyle.Continuous;
            if (!isBusy && !marquee) progressBar.Value = 0;
        }

        private bool IsNewerThanInstalled(string candidate)
        {
            Version installedVer, latestVer;
            string current = ReadRegistryValue("CurrentVersion") ?? "0.0.0.0";
            return Version.TryParse(current, out installedVer) &&
                   Version.TryParse(candidate, out latestVer) &&
                   latestVer > installedVer;
        }

        private async Task CheckForUpdatesAsync(bool allowAutoUpdate)
        {
            SetBusy(true, true);
            try
            {
                latestRelease = await FetchLatestGithubReleaseAsync();
                string current = ReadRegistryValue("CurrentVersion") ?? "0.0.0.0";
                if (latestRelease == null)
                {
                    statusLabel.Text = "No published Windows release found on GitHub yet.";
                    notesBox.Text = "You can launch your installed version offline at any time.";
                    SetBusy(false, false);
                    return;
                }

                if (IsNewerThanInstalled(latestRelease.Version))
                {
                    statusLabel.Text = "Update available: v" + latestRelease.Version + " (installed: v" + current + ")";
                    notesBox.Text = String.IsNullOrWhiteSpace(latestRelease.Notes)
                        ? "MaxCut " + latestRelease.Version + " is ready to install."
                        : latestRelease.Notes.Replace("\r\n", "\n").Replace("\n", "\r\n");
                    SetBusy(false, false);
                    if (autoUpdate && allowAutoUpdate)
                    {
                        await RunUpdateAsync();
                    }
                }
                else
                {
                    statusLabel.Text = "MaxCut is up to date (v" + current + ").";
                    notesBox.Text = String.IsNullOrWhiteSpace(latestRelease.Notes)
                        ? "You are running the latest published version."
                        : latestRelease.Notes.Replace("\r\n", "\n").Replace("\n", "\r\n");
                    SetBusy(false, false);
                }
            }
            catch (Exception ex)
            {
                statusLabel.Text = "Could not check GitHub Releases (offline or unreachable).";
                notesBox.Text = ex.Message + "\r\n\r\nYou can still launch MaxCut offline or check: " + GithubReleasesPage;
                SetBusy(false, false);
            }
        }

        private async Task RunUpdateAsync()
        {
            if (busy || latestRelease == null || String.IsNullOrWhiteSpace(latestRelease.InstallerUrl)) return;
            SetBusy(true, false);
            progressBar.Style = ProgressBarStyle.Continuous;
            progressBar.Value = 5;

            try
            {
                string tempDir = Path.Combine(Path.GetTempPath(), "MaxCutUpdate");
                Directory.CreateDirectory(tempDir);
                string installerPath = Path.Combine(tempDir, latestRelease.InstallerName);

                statusLabel.Text = "Downloading " + latestRelease.InstallerName + "...";
                await DownloadFileAsync(latestRelease.InstallerUrl, installerPath, pct =>
                {
                    if (!IsDisposed)
                    {
                        BeginInvoke((Action)(() =>
                        {
                            progressBar.Value = Math.Max(5, Math.Min(85, 5 + (int)(pct * 0.80)));
                        }));
                    }
                });

                if (!String.IsNullOrWhiteSpace(latestRelease.Sha256Url))
                {
                    statusLabel.Text = "Verifying SHA-256 checksum...";
                    progressBar.Value = 88;
                    string expectedHash = await FetchExpectedSha256Async(latestRelease.Sha256Url);
                    string actualHash = ComputeSha256(installerPath);
                    if (!String.Equals(expectedHash, actualHash, StringComparison.OrdinalIgnoreCase))
                    {
                        try { File.Delete(installerPath); } catch { }
                        throw new InvalidOperationException("Downloaded installer failed SHA-256 verification. Update aborted.");
                    }
                }

                statusLabel.Text = "Waiting for MaxCut to close...";
                progressBar.Value = 92;
                await Task.Run(() => WaitForAppExit(15000));

                statusLabel.Text = "Installing MaxCut " + latestRelease.Version + "...";
                progressBar.Value = 98;
                Process.Start(new ProcessStartInfo(installerPath)
                {
                    Arguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /MAXCUTRESTART",
                    UseShellExecute = true
                });
                Close();
            }
            catch (Exception ex)
            {
                statusLabel.Text = "Update failed.";
                MessageBox.Show("MaxCut update could not be completed:\n\n" + ex.Message,
                    "MaxCut Launcher", MessageBoxButtons.OK, MessageBoxIcon.Error);
                SetBusy(false, false);
            }
        }

        private static void WaitForAppExit(int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                bool createdNew;
                using (var m = new Mutex(false, AppMutexName, out createdNew))
                {
                    if (createdNew) return;
                }
                Thread.Sleep(350);
            }
        }

        private static HttpClient CreateHttpClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromMinutes(4);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MaxCut-Launcher/2.9.6");
            client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
            return client;
        }

        private static async Task<GithubReleaseInfo> FetchLatestGithubReleaseAsync()
        {
            using (var client = CreateHttpClient())
            {
                string json = await client.GetStringAsync(GithubLatestApi);
                var serializer = new JavaScriptSerializer();
                var rootObj = serializer.DeserializeObject(json) as Dictionary<string, object>;
                if (rootObj == null) return null;

                string tag = (rootObj.ContainsKey("tag_name") ? rootObj["tag_name"] as string : "") ?? "";
                string version = tag.Trim().TrimStart('v', 'V');
                string body = (rootObj.ContainsKey("body") ? rootObj["body"] as string : "") ?? "";
                string htmlUrl = (rootObj.ContainsKey("html_url") ? rootObj["html_url"] as string : GithubReleasesPage) ?? GithubReleasesPage;

                string installerName = null;
                string installerUrl = null;
                string sha256Url = null;
                var assets = rootObj.ContainsKey("assets") ? rootObj["assets"] as IEnumerable : null;
                if (assets != null)
                {
                    foreach (var item in assets)
                    {
                        var asset = item as Dictionary<string, object>;
                        if (asset == null) continue;
                        string name = (asset.ContainsKey("name") ? asset["name"] as string : "") ?? "";
                        string url = (asset.ContainsKey("browser_download_url") ? asset["browser_download_url"] as string : "") ?? "";
                        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) &&
                            name.StartsWith("MaxCut-Setup-", StringComparison.OrdinalIgnoreCase))
                        {
                            installerName = name;
                            installerUrl = url;
                        }
                        else if (name.EndsWith(".exe.sha256", StringComparison.OrdinalIgnoreCase) &&
                                 name.StartsWith("MaxCut-Setup-", StringComparison.OrdinalIgnoreCase))
                        {
                            sha256Url = url;
                        }
                    }
                }

                if (String.IsNullOrWhiteSpace(installerUrl)) return null;
                return new GithubReleaseInfo
                {
                    Version = version,
                    Notes = body,
                    InstallerName = installerName,
                    InstallerUrl = installerUrl,
                    Sha256Url = sha256Url,
                    HtmlUrl = htmlUrl
                };
            }
        }

        private static async Task DownloadFileAsync(string url, string destination, Action<double> onProgress)
        {
            using (var client = CreateHttpClient())
            using (var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead))
            {
                response.EnsureSuccessStatusCode();
                long total = response.Content.Headers.ContentLength ?? -1L;
                using (var input = await response.Content.ReadAsStreamAsync())
                using (var output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    var buffer = new byte[65536];
                    long readTotal = 0;
                    int read;
                    while ((read = await input.ReadAsync(buffer, 0, buffer.Length)) > 0)
                    {
                        await output.WriteAsync(buffer, 0, read);
                        readTotal += read;
                        if (total > 0) onProgress((double)readTotal / total * 100.0);
                    }
                }
            }
        }

        private static async Task<string> FetchExpectedSha256Async(string shaUrl)
        {
            using (var client = CreateHttpClient())
            {
                string content = (await client.GetStringAsync(shaUrl)).Trim();
                var match = Regex.Match(content, @"\b([0-9a-fA-F]{64})\b");
                if (!match.Success) throw new InvalidOperationException("Release SHA-256 checksum file is invalid.");
                return match.Groups[1].Value;
            }
        }

        private static string ComputeSha256(string path)
        {
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(path))
            {
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
            }
        }
    }
}
