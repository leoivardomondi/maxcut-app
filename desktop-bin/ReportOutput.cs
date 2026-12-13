using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MaxCutStudio
{
    internal static class ReportOutput
    {
        [DllImport("shell32.dll")]
        private static extern int SHGetKnownFolderPath(ref Guid folderId, uint flags, IntPtr token, out IntPtr path);

        public static async Task<Dictionary<string, object>> RunAsync(
            CoreWebView2Environment environment, string html, string defaultFileName, bool savePdf)
        {
            try
            {
                byte[] pdf;
                using (var window = new Form())
                {
                    var view = new WebView2 { Dock = DockStyle.Fill };
                    window.Controls.Add(view);
                    await LoadReportAsync(view, environment, html);
                    pdf = await RenderPdfAsync(view.CoreWebView2);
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

        private static async Task LoadReportAsync(WebView2 view, CoreWebView2Environment environment, string html)
        {
            const string reportUrl = "https://report.maxcut.local/document";
            await view.EnsureCoreWebView2Async(environment);
            var core = view.CoreWebView2;
            core.Settings.IsScriptEnabled = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NavigationStarting += (sender, args) => args.Cancel = args.Uri != reportUrl;
            core.AddWebResourceRequestedFilter(reportUrl, CoreWebView2WebResourceContext.Document);
            core.WebResourceRequested += (sender, args) => {
                args.Response = environment.CreateWebResourceResponse(
                    new MemoryStream(Encoding.UTF8.GetBytes(html), false), 200, "OK",
                    "Content-Type: text/html; charset=UTF-8\r\n" +
                    "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:\r\n" +
                    "Cache-Control: no-store");
            };
            var loaded = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            core.NavigationCompleted += (sender, args) => loaded.TrySetResult(args.IsSuccess);
            core.ProcessFailed += (sender, args) => loaded.TrySetResult(false);
            core.Navigate(reportUrl);
            if (await Task.WhenAny(loaded.Task, Task.Delay(15000)) != loaded.Task || !await loaded.Task)
                throw new InvalidOperationException("The print document could not be loaded.");
        }

        private static async Task<byte[]> RenderPdfAsync(CoreWebView2 core)
        {
            // Print with the document's CSS page sizes, including label rolls and mixed-orientation batches.
            var output = core.CallDevToolsProtocolMethodAsync("Page.printToPDF",
                "{\"preferCSSPageSize\":true,\"printBackground\":true,\"displayHeaderFooter\":false," +
                "\"marginTop\":0,\"marginRight\":0,\"marginBottom\":0,\"marginLeft\":0}");
            if (await Task.WhenAny(output, Task.Delay(45000)) != output)
                throw new TimeoutException("The report took too long to generate.");
            var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            var data = json.Deserialize<Dictionary<string, string>>(await output)["data"];
            return Convert.FromBase64String(data);
        }
    }
}
