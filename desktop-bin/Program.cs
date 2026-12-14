using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

namespace MaxCutStudio
{
    static class Program
    {
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetProcessDpiAwarenessContext(int dpiFlag);

        [DllImport("shcore.dll", SetLastError = true)]
        private static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            try
            {
                try
                {
                    // -4 = DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
                    SetProcessDpiAwarenessContext(-4);
                }
                catch
                {
                    try
                    {
                        // 2 = PROCESS_PER_MONITOR_DPI_AWARE
                        SetProcessDpiAwareness(2);
                    }
                    catch
                    {
                        try { SetProcessDPIAware(); } catch { }
                    }
                }

                string initialFilePath = null;
                bool enableDevTools = false;

                if (args != null)
                {
                    foreach (string arg in args)
                    {
                        if (string.IsNullOrWhiteSpace(arg)) continue;
                        if (string.Equals(arg, "--devtools", StringComparison.OrdinalIgnoreCase))
                        {
                            enableDevTools = true;
                        }
                        else if (initialFilePath == null && File.Exists(arg))
                        {
                            initialFilePath = Path.GetFullPath(arg);
                        }
                    }
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var updates = new DesktopUpdate();
                using (var installMutex = updates.IsInstalled ? new Mutex(false, DesktopUpdate.InstallMutex) : null)
                    Application.Run(new MainForm(initialFilePath, enableDevTools, updates));
                if (updates.PendingInstaller != null)
                {
                    Process.Start(new ProcessStartInfo(updates.PendingInstaller) {
                        Arguments = "/SILENT /NORESTART /MAXCUTRESTART",
                        UseShellExecute = true
                    });
                }
            }
            catch (Exception ex)
            {
                try
                {
                    File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), ex.ToString());
                }
                catch { }
                MessageBox.Show(ex.ToString(), "MaxCut Crash");
            }
        }
    }

    public class SplashForm : Form
    {
        private readonly Image logoImage;
        private readonly float scale;

        public SplashForm(string distDir)
        {
            using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
            {
                scale = Math.Max(1.0f, g.DpiX / 96.0f);
            }

            this.FormBorderStyle = FormBorderStyle.None;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.TopMost = true;
            this.ShowInTaskbar = false;
            this.DoubleBuffered = true;
            this.BackColor = Color.FromArgb(68, 68, 68);
            this.Size = new Size((int)Math.Round(162 * scale), (int)Math.Round(156 * scale));

            try
            {
                string pngPath = distDir != null ? Path.Combine(distDir, "favicon.png") : null;
                if (!string.IsNullOrEmpty(pngPath) && File.Exists(pngPath))
                {
                    using (var fs = new FileStream(pngPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (var raw = Image.FromStream(fs))
                    {
                        logoImage = new Bitmap(raw);
                    }
                }
                else
                {
                    string icoPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "maxcut.ico");
                    if (File.Exists(icoPath))
                    {
                        using (var ico = new Icon(icoPath, 128, 128))
                        {
                            logoImage = ico.ToBitmap();
                        }
                    }
                }
            }
            catch
            {
                logoImage = null;
            }
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;

            string title = "LOADING MAXCUT...";
            using (Font font = new Font("Segoe UI", 13.5f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            {
                Rectangle textRect = new Rectangle(
                    0,
                    (int)Math.Round(20 * scale),
                    this.ClientSize.Width,
                    (int)Math.Round(24 * scale)
                );
                TextRenderer.DrawText(
                    g,
                    title,
                    font,
                    textRect,
                    Color.White,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding
                );
            }

            if (logoImage != null)
            {
                int imgSize = (int)Math.Round(78 * scale);
                int ix = (this.ClientSize.Width - imgSize) / 2;
                int iy = (int)Math.Round(54 * scale);
                g.DrawImage(logoImage, new Rectangle(ix, iy, imgSize, imgSize));
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && logoImage != null)
            {
                logoImage.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    public class MainForm : Form
    {
        private WebView2 webView;
        private SplashForm splashForm;
        private bool splashDismissed = false;
        private readonly string initialFilePath;
        private readonly bool enableDevTools;
        private bool initialFileConsumed = false;
        private bool allowImmediateClose = false;
        private readonly JavaScriptSerializer jsonSerializer;
        private readonly DesktopUpdate updates;
        private readonly AddonProfile addonProfile = new AddonProfile(Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MaxCutStudio"));
        private readonly UserDataStore userDataStore = new UserDataStore(Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MaxCutStudio"));

        internal MainForm(string initialFilePath, bool enableDevTools, DesktopUpdate updates)
        {
            this.initialFilePath = initialFilePath;
            this.enableDevTools = enableDevTools;
            this.updates = updates;
            this.jsonSerializer = new JavaScriptSerializer();
            this.jsonSerializer.MaxJsonLength = 64 * 1024 * 1024; // 64MB for large projects / base64

            this.Text = "MaxCut Business Edition " + updates.VersionLabel + " (New Job)";
            this.Size = new Size(1366, 820);
            this.MinimumSize = new Size(1024, 680);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.WindowState = FormWindowState.Maximized;
            this.BackColor = Color.FromArgb(240, 240, 240);
            this.Opacity = 0;

            string iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "maxcut.ico");
            if (File.Exists(iconPath))
            {
                try { this.Icon = new Icon(iconPath); } catch { }
            }

            try
            {
                splashForm = new SplashForm(ResolveDistDirectory());
                splashForm.Show();
                splashForm.Refresh();
            }
            catch { }

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            this.Controls.Add(webView);

            this.Load += MainForm_Load;
            this.FormClosing += MainForm_FormClosing;
        }

        private void DismissSplashAndReveal()
        {
            if (splashDismissed) return;
            splashDismissed = true;
            try
            {
                if (!this.IsDisposed)
                {
                    this.Opacity = 1;
                    this.Activate();
                }
            }
            catch { }
            try
            {
                if (splashForm != null && !splashForm.IsDisposed)
                {
                    splashForm.Close();
                    splashForm.Dispose();
                    splashForm = null;
                }
            }
            catch { }
        }

        private string ResolveDistDirectory()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string bundled = Path.Combine(baseDir, "dist");
            if (updates.IsInstalled) return File.Exists(Path.Combine(bundled, "index.html")) ? bundled : null;
            string[] candidates = new string[]
            {
                bundled,
                Path.GetFullPath(Path.Combine(baseDir, "..", "dist")),
                Path.GetFullPath(Path.Combine(baseDir, "..", "..", "dist"))
            };

            foreach (string dir in candidates)
            {
                if (Directory.Exists(dir) && File.Exists(Path.Combine(dir, "index.html")))
                {
                    return dir;
                }
            }
            return null;
        }

        private void MainForm_FormClosing(object sender, FormClosingEventArgs e)
        {
            if (allowImmediateClose) return;

            if (this.Text != null && this.Text.Contains("*"))
            {
                DialogResult res = MessageBox.Show(
                    "The current job has unsaved changes, would you like to save them now?",
                    "Save Changes",
                    MessageBoxButtons.YesNoCancel,
                    MessageBoxIcon.Question
                );

                if (res == DialogResult.Cancel)
                {
                    updates.CancelRestart();
                    e.Cancel = true;
                    return;
                }
                else if (res == DialogResult.Yes)
                {
                    // Cancel synchronous close so the async JS save + SaveFileDialog can finish cleanly
                    e.Cancel = true;
                    try
                    {
                        if (webView != null && webView.CoreWebView2 != null)
                        {
                            webView.CoreWebView2.ExecuteScriptAsync(
                                "window.dispatchEvent(new CustomEvent('maxcut-trigger-save-and-close'))"
                            );
                        }
                    }
                    catch
                    {
                        allowImmediateClose = true;
                        this.Close();
                    }
                }
            }
        }

        private async void MainForm_Load(object sender, EventArgs e)
        {
            // Safety fallback: never stay hidden if WebView2 takes too long
            var splashFallback = new System.Windows.Forms.Timer { Interval = 8000 };
            splashFallback.Tick += (s, args) =>
            {
                splashFallback.Stop();
                splashFallback.Dispose();
                DismissSplashAndReveal();
            };
            splashFallback.Start();

            try
            {
                string distDir = ResolveDistDirectory();
                if (distDir == null)
                {
                    DismissSplashAndReveal();
                    MessageBox.Show(
                        "MaxCut production UI bundle (dist/index.html) was not found.\n\nPlease run build-desktop.ps1 or npm run build first.",
                        "MaxCut Business Edition",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    this.Close();
                    return;
                }

                string userDataFolder = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "MaxCutStudio", "WebView2Data"
                );
                Directory.CreateDirectory(userDataFolder);

                var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                await webView.EnsureCoreWebView2Async(env);

                webView.CoreWebView2.Settings.AreDevToolsEnabled = enableDevTools;
                webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = enableDevTools;
                webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                webView.CoreWebView2.Settings.IsZoomControlEnabled = false;

                // Serve built dist/ completely offline with zero Node/Vite dependency!
                webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "maxcut.local",
                    distDir,
                    CoreWebView2HostResourceAccessKind.Allow
                );

                webView.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;

                webView.CoreWebView2.DocumentTitleChanged += (s, args) =>
                {
                    if (!string.IsNullOrEmpty(webView.CoreWebView2.DocumentTitle))
                    {
                        this.Text = webView.CoreWebView2.DocumentTitle;
                    }
                };

                webView.CoreWebView2.NavigationCompleted += (s, args) =>
                {
                    if (splashDismissed) return;
                    var revealTimer = new System.Windows.Forms.Timer { Interval = 220 };
                    revealTimer.Tick += (ts, targs) =>
                    {
                        revealTimer.Stop();
                        revealTimer.Dispose();
                        DismissSplashAndReveal();
                    };
                    revealTimer.Start();
                };

                // Detect if another MaxCut window/process is already active
                Process currentProc = Process.GetCurrentProcess();
                Process[] maxcutProcesses = Process.GetProcessesByName(currentProc.ProcessName);
                bool isAnotherInstance = maxcutProcesses.Length > 1;

                string instanceId = Guid.NewGuid().ToString("N");
                string targetUrl = "https://maxcut.local/index.html?windowId=" + instanceId + "&appVersion=" + updates.VersionLabel;
                if (isAnotherInstance && string.IsNullOrEmpty(initialFilePath))
                {
                    targetUrl += "&newJob=true";
                }

                webView.Source = new Uri(targetUrl);

                // Pre-warm the hidden PDF print renderer after initial UI load so Print -> Continue is near-instant
                var _warmTask = System.Threading.Tasks.Task.Delay(1500).ContinueWith(_ =>
                {
                    if (!this.IsDisposed)
                    {
                        try { this.BeginInvoke((Action)(() => { var __ = ReportOutput.WarmUpAsync(env); })); }
                        catch { }
                    }
                });
            }
            catch (Exception ex)
            {
                DismissSplashAndReveal();
                try
                {
                    File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), ex.ToString());
                }
                catch { }
                MessageBox.Show(
                    "Failed to initialize MaxCut Desktop Engine: " + ex.Message,
                    "MaxCut Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }

        private void PostResponse(Dictionary<string, object> payload)
        {
            try
            {
                if (webView != null && webView.CoreWebView2 != null)
                {
                    string json = jsonSerializer.Serialize(payload);
                    webView.CoreWebView2.PostWebMessageAsString(json);
                }
            }
            catch { }
        }

        private async void CoreWebView2_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string requestId = null;
            try
            {
                Uri sourceUri;
                if (!Uri.TryCreate(e.Source, UriKind.Absolute, out sourceUri) ||
                    sourceUri.Scheme != "https" || sourceUri.Host != "maxcut.local") return;
                string raw = e.TryGetWebMessageAsString();
                if (string.IsNullOrWhiteSpace(raw)) return;

                var msg = jsonSerializer.Deserialize<Dictionary<string, object>>(raw);
                if (msg == null) return;

                object reqObj;
                if (msg.TryGetValue("requestId", out reqObj) && reqObj != null)
                {
                    requestId = reqObj.ToString();
                }

                object actObj;
                string action = msg.TryGetValue("action", out actObj) && actObj != null ? actObj.ToString() : "";

                if (action == "outputReport")
                {
                    var response = await ReportOutput.RunAsync(webView.CoreWebView2.Environment,
                        Convert.ToString(msg["content"]), Convert.ToString(msg["defaultFileName"]),
                        object.Equals(msg["savePdf"], true));
                    response["requestId"] = requestId;
                    PostResponse(response);
                    return;
                }

                if (action == "readOriginalMaxCut")
                {
                    string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                        "MaxCut Software", "MaxCut");
                    if (msg.ContainsKey("browse") && object.Equals(msg["browse"], true))
                    {
                        using (var dialog = new FolderBrowserDialog { Description = "Select the original MaxCut data folder", ShowNewFolderButton = false })
                        {
                            if (Directory.Exists(folder)) dialog.SelectedPath = folder;
                            if (dialog.ShowDialog(this) != DialogResult.OK)
                            {
                                PostResponse(new Dictionary<string, object> {
                                    { "requestId", requestId }, { "ok", false }, { "canceled", true }
                                });
                                return;
                            }
                            folder = dialog.SelectedPath;
                        }
                    }
                    var files = new Dictionary<string, string>();
                    long bytes = 0;
                    Action<string, string> read = (key, path) =>
                    {
                        if (!File.Exists(path)) return;
                        long size = new FileInfo(path).Length;
                        if (size > 4 * 1024 * 1024 || bytes + size > 12 * 1024 * 1024 || files.Count >= 256)
                            throw new InvalidOperationException("The original MaxCut data is too large to import in one operation.");
                        bytes += size;
                        files.Add(key, File.ReadAllText(path));
                    };
                    foreach (string name in new[] { "Settings", "SheetMaterials", "EdgingMaterials",
                        "HardwareMaterials", "LabourResources", "Customers" })
                        read(name + ".xml", Path.Combine(folder, name + ".xml"));
                    string library = Path.Combine(folder, "Library");
                    Action<string, int> readLibrary = null;
                    readLibrary = (directory, depth) =>
                    {
                        if (depth > 8 || (File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0) return;
                        foreach (string path in Directory.EnumerateFiles(directory, "*.mclib"))
                            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0)
                                read("Library/" + path.Substring(library.Length + 1).Replace('\\', '/'), path);
                        foreach (string child in Directory.EnumerateDirectories(directory))
                            readLibrary(child, depth + 1);
                    };
                    if (Directory.Exists(library)) readLibrary(library, 0);
                    PostResponse(new Dictionary<string, object> {
                        { "requestId", requestId }, { "ok", files.Count > 0 }, { "files", files },
                        { "error", files.Count > 0 ? null : "No original MaxCut data was found in this folder." }
                    });
                    return;
                }

                if (action == "getOdooProfile" || action == "saveOdooProfile")
                {
                    string profile = null;
                    if (action == "getOdooProfile") profile = addonProfile.Load();
                    else addonProfile.Save(msg.ContainsKey("profile") ? msg["profile"] as string : null);
                    PostResponse(new Dictionary<string, object> {
                        { "requestId", requestId }, { "ok", true }, { "profile", profile }
                    });
                    return;
                }

                if (action == "getUserData" || action == "saveUserData")
                {
                    string data = null;
                    if (action == "getUserData") data = userDataStore.Load();
                    else userDataStore.Save(msg.ContainsKey("data") ? msg["data"] as string : null);
                    PostResponse(new Dictionary<string, object> {
                        { "requestId", requestId }, { "ok", true }, { "data", data }
                    });
                    return;
                }

                if (action == "getDesktopInfo" || action == "checkDesktopUpdate")
                {
                    var result = action == "getDesktopInfo" ? updates.Info() : await updates.Check();
                    result["requestId"] = requestId;
                    PostResponse(result);
                    return;
                }
                if (action == "downloadDesktopUpdate" || action == "prepareDesktopUpdate" || action == "launchDesktopUpdater" || action == "openDesktopLauncher")
                {
                    if (action == "downloadDesktopUpdate") await updates.Download();
                    else if (action == "prepareDesktopUpdate") await updates.PrepareRestart();
                    else if (action == "launchDesktopUpdater") updates.LaunchUpdater(true);
                    else updates.LaunchUpdater(false);
                    PostResponse(new Dictionary<string, object> { { "requestId", requestId }, { "ok", true } });
                    return;
                }

                if (action == "httpRequest")
                {
                    Uri target;
                    string url = msg.ContainsKey("url") ? Convert.ToString(msg["url"]) : "";
                    if (!Uri.TryCreate(url, UriKind.Absolute, out target) || target.Scheme != "https" ||
                        !string.IsNullOrEmpty(target.UserInfo))
                        throw new InvalidOperationException("Odoo requires an HTTPS server URL.");
                    string method = msg.ContainsKey("method") ? Convert.ToString(msg["method"]) : "POST";
                    if (method != "GET" && method != "POST" && method != "PUT" && method != "DELETE")
                        throw new InvalidOperationException("Unsupported HTTP method.");
                    using (var handler = new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
                    using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(25) })
                    using (var request = new HttpRequestMessage(new HttpMethod(method), target))
                    {
                        if (method != "GET" && msg.ContainsKey("body") && msg["body"] != null)
                            request.Content = new StringContent(Convert.ToString(msg["body"]), Encoding.UTF8, "application/json");
                        var headers = msg.ContainsKey("headers") ? msg["headers"] as Dictionary<string, object> : null;
                        if (headers != null)
                        {
                            foreach (var header in headers)
                            {
                                if (header.Key.Equals("Authorization", StringComparison.OrdinalIgnoreCase) ||
                                    header.Key.Equals("X-Odoo-Database", StringComparison.OrdinalIgnoreCase))
                                    request.Headers.Add(header.Key, Convert.ToString(header.Value));
                                else if (header.Key.Equals("User-Agent", StringComparison.OrdinalIgnoreCase) ||
                                         header.Key.Equals("Accept", StringComparison.OrdinalIgnoreCase))
                                    request.Headers.TryAddWithoutValidation(header.Key, Convert.ToString(header.Value));
                            }
                        }
                        using (var response = await client.SendAsync(request))
                        {
                            string responseBody = await response.Content.ReadAsStringAsync();
                            string prefix = target.Host.Equals("api.github.com", StringComparison.OrdinalIgnoreCase) ? "GitHub" : "Odoo";
                            PostResponse(new Dictionary<string, object> {
                                { "requestId", requestId }, { "ok", response.IsSuccessStatusCode },
                                { "status", (int)response.StatusCode }, { "body", responseBody },
                                { "error", response.IsSuccessStatusCode ? null : prefix + " HTTP " + (int)response.StatusCode }
                            });
                        }
                    }
                    return;
                }

                if (action == "confirmCloseReady")
                {
                    object allowObj;
                    bool allow = msg.TryGetValue("allowClose", out allowObj) && allowObj is bool && (bool)allowObj;
                    if (allow)
                    {
                        allowImmediateClose = true;
                        this.BeginInvoke((Action)(() => this.Close()));
                    }
                    else updates.CancelRestart();
                    return;
                }

                if (action == "getInitialFile")
                {
                    if (!initialFileConsumed && !string.IsNullOrEmpty(initialFilePath) && File.Exists(initialFilePath))
                    {
                        initialFileConsumed = true;
                        bool isZipPack = initialFilePath.EndsWith(".mcpack", StringComparison.OrdinalIgnoreCase);
                        string content = isZipPack
                            ? Convert.ToBase64String(File.ReadAllBytes(initialFilePath))
                            : File.ReadAllText(initialFilePath, Encoding.UTF8);

                        PostResponse(new Dictionary<string, object>
                        {
                            { "requestId", requestId },
                            { "ok", true },
                            { "filePath", initialFilePath },
                            { "fileName", Path.GetFileName(initialFilePath) },
                            { "content", content },
                            { "isBase64", isZipPack }
                        });
                    }
                    else
                    {
                        PostResponse(new Dictionary<string, object>
                        {
                            { "requestId", requestId },
                            { "ok", false }
                        });
                    }
                    return;
                }

                if (action == "saveFile")
                {
                    string filePath = msg.ContainsKey("filePath") && msg["filePath"] != null ? msg["filePath"].ToString() : null;
                    string content = msg.ContainsKey("content") && msg["content"] != null ? msg["content"].ToString() : "";
                    if (string.IsNullOrWhiteSpace(filePath))
                    {
                        PostResponse(new Dictionary<string, object>
                        {
                            { "requestId", requestId },
                            { "ok", false },
                            { "error", "Missing filePath" }
                        });
                        return;
                    }

                    File.WriteAllText(filePath, content, new UTF8Encoding(false));
                    PostResponse(new Dictionary<string, object>
                    {
                        { "requestId", requestId },
                        { "ok", true },
                        { "filePath", filePath },
                        { "fileName", Path.GetFileName(filePath) }
                    });
                    return;
                }

                if (action == "saveFileAs")
                {
                    string defaultFileName = msg.ContainsKey("defaultFileName") && msg["defaultFileName"] != null
                        ? msg["defaultFileName"].ToString()
                        : "MaxCut_Job.mc3";
                    string content = msg.ContainsKey("content") && msg["content"] != null
                        ? msg["content"].ToString()
                        : "";
                    string filter = msg.ContainsKey("filter") && msg["filter"] != null
                        ? msg["filter"].ToString()
                        : "MaxCut Files (*.mc3)|*.mc3|All Files (*.*)|*.*";

                    using (var dlg = new SaveFileDialog())
                    {
                        dlg.Title = "Save MaxCut Job As";
                        dlg.Filter = filter;
                        dlg.FileName = defaultFileName;
                        dlg.DefaultExt = "mc3";
                        dlg.AddExtension = true;

                        if (dlg.ShowDialog(this) == DialogResult.OK)
                        {
                            File.WriteAllText(dlg.FileName, content, new UTF8Encoding(false));
                            PostResponse(new Dictionary<string, object>
                            {
                                { "requestId", requestId },
                                { "ok", true },
                                { "filePath", dlg.FileName },
                                { "fileName", Path.GetFileName(dlg.FileName) }
                            });
                        }
                        else
                        {
                            PostResponse(new Dictionary<string, object>
                            {
                                { "requestId", requestId },
                                { "ok", false },
                                { "canceled", true }
                            });
                        }
                    }
                    return;
                }

                if (action == "findProjectFile")
                {
                    string fileName = msg.ContainsKey("fileName") && msg["fileName"] != null ? msg["fileName"].ToString().Trim() : "";
                    string foundPath = null;
                    if (!string.IsNullOrEmpty(fileName))
                    {
                        string baseName = fileName.EndsWith(".mc3", StringComparison.OrdinalIgnoreCase)
                            ? fileName.Substring(0, fileName.Length - 4)
                            : fileName;
                        var candidates = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
                        {
                            baseName + ".mc3",
                            baseName.Replace(' ', '_') + ".mc3",
                            baseName.Replace('_', ' ') + ".mc3",
                        };
                        string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                        string[] folders = new string[]
                        {
                            Path.Combine(userProfile, "Downloads"),
                            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                            Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                        };
                        foreach (string folder in folders)
                        {
                            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) continue;
                            foreach (string candidate in candidates)
                            {
                                string full = Path.Combine(folder, candidate);
                                if (File.Exists(full))
                                {
                                    foundPath = full;
                                    break;
                                }
                            }
                            if (foundPath != null) break;
                        }
                    }
                    PostResponse(new Dictionary<string, object>
                    {
                        { "requestId", requestId },
                        { "ok", foundPath != null },
                        { "filePath", foundPath }
                    });
                    return;
                }

                if (action == "openFilePath")
                {
                    string filePath = msg.ContainsKey("filePath") && msg["filePath"] != null
                        ? msg["filePath"].ToString()
                        : "";

                    if (!string.IsNullOrEmpty(filePath) && File.Exists(filePath))
                    {
                        bool isZipPack = filePath.EndsWith(".mcpack", StringComparison.OrdinalIgnoreCase);
                        string content = isZipPack
                            ? Convert.ToBase64String(File.ReadAllBytes(filePath))
                            : File.ReadAllText(filePath, Encoding.UTF8);

                        PostResponse(new Dictionary<string, object>
                        {
                            { "requestId", requestId },
                            { "ok", true },
                            { "filePath", filePath },
                            { "fileName", Path.GetFileName(filePath) },
                            { "content", content },
                            { "isBase64", isZipPack }
                        });
                    }
                    else
                    {
                        PostResponse(new Dictionary<string, object>
                        {
                            { "requestId", requestId },
                            { "ok", false },
                            { "error", "File not found: " + filePath }
                        });
                    }
                    return;
                }

                if (action == "openFile")
                {
                    string filter = msg.ContainsKey("filter") && msg["filter"] != null
                        ? msg["filter"].ToString()
                        : "MaxCut Files (*.mc3;*.mcx;*.mcpack;*.json)|*.mc3;*.mcx;*.mcpack;*.json|All Files (*.*)|*.*";

                    using (var dlg = new OpenFileDialog())
                    {
                        dlg.Title = "Open MaxCut Job";
                        dlg.Filter = filter;
                        dlg.CheckFileExists = true;

                        if (dlg.ShowDialog(this) == DialogResult.OK)
                        {
                            bool isZipPack = dlg.FileName.EndsWith(".mcpack", StringComparison.OrdinalIgnoreCase);
                            string content = isZipPack
                                ? Convert.ToBase64String(File.ReadAllBytes(dlg.FileName))
                                : File.ReadAllText(dlg.FileName, Encoding.UTF8);

                            PostResponse(new Dictionary<string, object>
                            {
                                { "requestId", requestId },
                                { "ok", true },
                                { "filePath", dlg.FileName },
                                { "fileName", Path.GetFileName(dlg.FileName) },
                                { "content", content },
                                { "isBase64", isZipPack }
                            });
                        }
                        else
                        {
                            PostResponse(new Dictionary<string, object>
                            {
                                { "requestId", requestId },
                                { "ok", false },
                                { "canceled", true }
                            });
                        }
                    }
                    return;
                }
            }
            catch (Exception ex)
            {
                if (requestId != null)
                {
                    PostResponse(new Dictionary<string, object>
                    {
                        { "requestId", requestId },
                        { "ok", false },
                        { "error", ex.Message }
                    });
                }
            }
        }
    }
}
