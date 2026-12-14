using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MaxCutStudio
{
    internal static class ReportOutput
    {
        private const string ReportUrl = "https://report.maxcut.local/document";
        private static readonly SemaphoreSlim RenderLock = new SemaphoreSlim(1, 1);
        private static Form warmForm;
        private static WebView2 warmView;
        private static string currentHtml = "";
        private static TaskCompletionSource<bool> currentLoadTcs;

        [DllImport("shell32.dll")]
        private static extern int SHGetKnownFolderPath(ref Guid folderId, uint flags, IntPtr token, out IntPtr path);

        /// <summary>
        /// Pre-warms a reusable hidden WebView2 renderer in the background right after startup
        /// so clicking Print / Continue Printing skips the 2-4 second cold Chromium startup.
        /// </summary>
        public static async Task WarmUpAsync(CoreWebView2Environment environment)
        {
            await RenderLock.WaitAsync();
            try
            {
                await EnsureWarmViewAsync(environment);
            }
            catch
            {
                ResetWarmView();
            }
            finally
            {
                RenderLock.Release();
            }
        }

        public static async Task<Dictionary<string, object>> RunAsync(
            CoreWebView2Environment environment, string html, string defaultFileName, bool savePdf)
        {
            await RenderLock.WaitAsync();
            try
            {
                byte[] pdf = null;
                bool needsRetry = false;
                try
                {
                    await EnsureWarmViewAsync(environment);
                    await LoadHtmlIntoWarmViewAsync(html);
                    pdf = await RenderPdfAsync(warmView.CoreWebView2);
                }
                catch
                {
                    needsRetry = true;
                }
                if (needsRetry)
                {
                    // One clean retry with a fresh WebView2 if the warm renderer was recycled
                    ResetWarmView();
                    await EnsureWarmViewAsync(environment);
                    await LoadHtmlIntoWarmViewAsync(html);
                    pdf = await RenderPdfAsync(warmView.CoreWebView2);
                }

                var folder = savePdf ? GetDownloadsFolder() : Path.Combine(Path.GetTempPath(), "MaxCut", "Reports");
                var pdfPath = await Task.Run(() => WritePdf(folder, defaultFileName, pdf));
                if (!savePdf)
                {
                    using (Process.Start(new ProcessStartInfo(pdfPath) { UseShellExecute = true, Verb = "open" })) { }
                }
                return new Dictionary<string, object> {
                    { "ok", true }, { "fileName", Path.GetFileName(pdfPath) }, { "filePath", pdfPath }
                };
            }
            catch (Exception ex)
            {
                return new Dictionary<string, object> {
                    { "ok", false }, { "error", (savePdf ? "Could not save the PDF to Downloads. " :
                        "Could not open the report in the default PDF viewer. You can still use Save PDF. ") + ex.Message }
                };
            }
            finally
            {
                currentHtml = "";
                RenderLock.Release();
            }
        }

        private static async Task EnsureWarmViewAsync(CoreWebView2Environment environment)
        {
            if (warmView != null && !warmView.IsDisposed && warmView.CoreWebView2 != null)
            {
                return;
            }
            ResetWarmView();

            warmForm = new Form
            {
                ShowInTaskbar = false,
                FormBorderStyle = FormBorderStyle.None,
                StartPosition = FormStartPosition.Manual,
                Location = new System.Drawing.Point(-32000, -32000),
                Size = new System.Drawing.Size(800, 600),
                Opacity = 0,
            };
            warmView = new WebView2 { Dock = DockStyle.Fill };
            warmForm.Controls.Add(warmView);
            // Create native handle without stealing focus or showing a window
            var _ = warmForm.Handle;

            await warmView.EnsureCoreWebView2Async(environment);
            var core = warmView.CoreWebView2;
            core.Settings.IsScriptEnabled = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NavigationStarting += (sender, args) =>
            {
                if (args.Uri != ReportUrl && args.Uri != "about:blank")
                {
                    args.Cancel = true;
                }
            };
            core.AddWebResourceRequestedFilter(ReportUrl, CoreWebView2WebResourceContext.Document);
            core.WebResourceRequested += (sender, args) =>
            {
                args.Response = environment.CreateWebResourceResponse(
                    new MemoryStream(Encoding.UTF8.GetBytes(currentHtml ?? ""), false), 200, "OK",
                    "Content-Type: text/html; charset=UTF-8\r\n" +
                    "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:\r\n" +
                    "Cache-Control: no-store");
            };
            core.NavigationCompleted += (sender, args) =>
            {
                var tcs = currentLoadTcs;
                if (tcs != null) tcs.TrySetResult(args.IsSuccess);
            };
            core.ProcessFailed += (sender, args) =>
            {
                var tcs = currentLoadTcs;
                if (tcs != null) tcs.TrySetResult(false);
                ResetWarmView();
            };
        }

        private static void ResetWarmView()
        {
            try { if (warmView != null) warmView.Dispose(); } catch { }
            try { if (warmForm != null) warmForm.Dispose(); } catch { }
            warmView = null;
            warmForm = null;
            currentLoadTcs = null;
        }

        private static async Task LoadHtmlIntoWarmViewAsync(string html)
        {
            currentHtml = html ?? "";
            var loaded = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            currentLoadTcs = loaded;
            warmView.CoreWebView2.Navigate(ReportUrl);
            try
            {
                if (await Task.WhenAny(loaded.Task, Task.Delay(15000)) != loaded.Task || !await loaded.Task)
                    throw new InvalidOperationException("The print document could not be loaded.");
            }
            finally
            {
                currentLoadTcs = null;
            }
        }

        private static async Task<byte[]> RenderPdfAsync(CoreWebView2 core)
        {
            // Print with the document's CSS page sizes, including label rolls and mixed-orientation batches.
            var output = core.CallDevToolsProtocolMethodAsync("Page.printToPDF",
                "{\"preferCSSPageSize\":true,\"printBackground\":true,\"displayHeaderFooter\":false," +
                "\"marginTop\":0,\"marginRight\":0,\"marginBottom\":0,\"marginLeft\":0}");
            if (await Task.WhenAny(output, Task.Delay(45000)) != output)
                throw new TimeoutException("The report took too long to generate.");
            string jsonText = await output;
            // Fast extraction of the base64 "data" property off the UI thread (10-20x faster than JavaScriptSerializer)
            return await Task.Run(() =>
            {
                const string marker = "\"data\":\"";
                int start = jsonText.IndexOf(marker, StringComparison.Ordinal);
                if (start < 0) throw new InvalidOperationException("PDF output payload was missing data.");
                start += marker.Length;
                int end = jsonText.IndexOf('"', start);
                if (end < 0) throw new InvalidOperationException("PDF output payload was malformed.");
                return Convert.FromBase64String(jsonText.Substring(start, end - start));
            });
        }

        private static string GetDownloadsFolder()
        {
            const uint dontVerify = 0x00004000;
            var downloads = new Guid("374DE290-123F-4565-9164-39C4925E467B");
            IntPtr path;
            int result = SHGetKnownFolderPath(ref downloads, dontVerify, IntPtr.Zero, out path);
            try
            {
                Marshal.ThrowExceptionForHR(result);
                return Marshal.PtrToStringUni(path);
            }
            finally
            {
                Marshal.FreeCoTaskMem(path);
            }
        }

        private static string WritePdf(string directory, string suggestedName, byte[] pdf)
        {
            Directory.CreateDirectory(directory);
            var name = Path.GetFileNameWithoutExtension(suggestedName);
            foreach (char character in Path.GetInvalidFileNameChars()) name = name.Replace(character, '_');
            name = name.Trim(' ', '.');
            if (name.Length == 0) name = "MaxCut Report";

            var temporaryPath = Path.Combine(directory, Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                File.WriteAllBytes(temporaryPath, pdf);
                for (int index = 0; ; index++)
                {
                    var suffix = index == 0 ? "" : " (" + index + ")";
                    var path = Path.Combine(directory, name + suffix + ".pdf");
                    try { File.Move(temporaryPath, path); return path; }
                    catch (IOException) { if (!File.Exists(path)) throw; }
                }
            }
            finally
            {
                if (File.Exists(temporaryPath)) File.Delete(temporaryPath);
            }
        }
    }
}
