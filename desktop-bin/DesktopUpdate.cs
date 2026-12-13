using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace MaxCutStudio
{
    internal sealed class DesktopUpdate
    {
        internal const string InstallMutex = @"Local\MaxCutStudio.InstalledDesktop";
        private const string RegistryPath = @"Software\MaxCutStudio\Desktop";
        private const long MaxInstallerSize = 256L * 1024 * 1024;
        private readonly string root;
        private readonly Version installed = typeof(DesktopUpdate).Assembly.GetName().Version;
        private readonly Channel channel;
        private Release latest;
        private string stagedInstaller;
        internal string PendingInstaller { get; private set; }

        public sealed class Channel
        {
            public string manifestUrl { get; set; }
            public string signerSha256 { get; set; }
        }

        public sealed class Release
        {
            public string version { get; set; }
            public string installerUrl { get; set; }
            public string sha256 { get; set; }
            public string notes { get; set; }
        }

        internal DesktopUpdate()
        {
            root = ReadInstallRoot();
            if (root == null) return;
            try
            {
                var settings = new JavaScriptSerializer().Deserialize<Channel>(File.ReadAllText(
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "update-channel.json")));
                Uri feed;
                if (settings != null && Uri.TryCreate(settings.manifestUrl, UriKind.Absolute, out feed) &&
                    IsHttps(feed) && IsSha256(settings.signerSha256)) channel = settings;
            }
            catch (IOException) { }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
        }

        internal bool IsInstalled { get { return root != null; } }
        internal string VersionLabel { get { return installed.ToString(4); } }

        private string ReadInstallRoot()
        {
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RegistryPath))
            {
                string path = key == null ? null : key.GetValue("InstallDir") as string;
                if (String.IsNullOrWhiteSpace(path)) return null;
                string expected = Path.GetFullPath(Path.Combine(path, "versions", VersionLabel));
                return String.Equals(expected, AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)
                    ? Path.GetFullPath(path) : null;
            }
        }

        internal bool HasLauncher { get { return root != null && File.Exists(Path.Combine(root, "MaxCutLauncher.exe")); } }

        internal Dictionary<string, object> Info()
        {
            return new Dictionary<string, object> {
                { "ok", true }, { "version", VersionLabel }, { "installed", IsInstalled }, { "configured", channel != null }, { "hasLauncher", HasLauncher }
            };
        }

        internal void LaunchUpdater(bool autoUpdate = true)
        {
            if (!HasLauncher) throw new InvalidOperationException("MaxCut Launcher was not found. Install MaxCut using MaxCut Setup to enable launcher updates.");
            string launcherPath = Path.Combine(root, "MaxCutLauncher.exe");
            Process.Start(new ProcessStartInfo(launcherPath)
            {
                WorkingDirectory = root,
                Arguments = autoUpdate ? "--update" : "--launcher",
                UseShellExecute = false
            });
        }

        private static bool IsHttps(Uri uri)
        {
            return uri.IsAbsoluteUri && uri.Scheme == Uri.UriSchemeHttps && String.IsNullOrEmpty(uri.UserInfo) &&
                String.IsNullOrEmpty(uri.Fragment);
        }

        private static bool IsSha256(string hash)
        {
            return hash != null && Regex.IsMatch(hash, "\\A[0-9a-fA-F]{64}\\z");
        }

        private static HttpClient NewClient(TimeSpan timeout)
        {
            return new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = timeout };
        }

        internal async Task<Dictionary<string, object>> Check()
        {
            var result = Info();
            if (channel == null) return result;
            var feed = new Uri(channel.manifestUrl);
            string body;
            using (var client = NewClient(TimeSpan.FromSeconds(15)))
            {
                client.MaxResponseContentBufferSize = 64 * 1024;
                body = await client.GetStringAsync(feed);
            }
            Release release = new JavaScriptSerializer().Deserialize<Release>(body);
            Version version;
            Uri installer;
            if (release == null || !Version.TryParse(release.version, out version) || version.Revision < 0 ||
                !IsSha256(release.sha256) || String.IsNullOrWhiteSpace(release.installerUrl) ||
                !Uri.TryCreate(feed, release.installerUrl, out installer) || !IsHttps(installer) ||
                String.Compare(feed.Host, installer.Host, StringComparison.OrdinalIgnoreCase) != 0 || feed.Port != installer.Port ||
                !installer.AbsolutePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("The release manifest is invalid.");
            latest = version > installed ? release : null;
            if (latest != null)
            {
                latest.installerUrl = installer.AbsoluteUri;
                result["availableVersion"] = latest.version;
                result["notes"] = String.IsNullOrWhiteSpace(latest.notes) ? "" : latest.notes.Substring(0, Math.Min(4000, latest.notes.Length));
            }
            return result;
        }

        internal async Task Download()
        {
            Release release = latest;
            if (channel == null || release == null) throw new InvalidOperationException("Check for an update first.");
            string folder = Path.Combine(Path.GetTempPath(), "MaxCutUpdate-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            string file = Path.Combine(folder, "MaxCut-Setup.exe");
            try
            {
                using (var cancellation = new CancellationTokenSource(TimeSpan.FromMinutes(4)))
                using (var client = NewClient(TimeSpan.FromSeconds(25)))
                using (var response = await client.GetAsync(release.installerUrl, HttpCompletionOption.ResponseHeadersRead, cancellation.Token))
                {
                    response.EnsureSuccessStatusCode();
                    if (response.Content.Headers.ContentLength > MaxInstallerSize)
                        throw new InvalidOperationException("The update is larger than the allowed download size.");
                    using (Stream input = await response.Content.ReadAsStreamAsync())
                    using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
                    {
                        var buffer = new byte[81920];
                        int count;
                        long total = 0;
                        while ((count = await input.ReadAsync(buffer, 0, buffer.Length, cancellation.Token)) != 0)
                        {
                            total += count;
                            if (total > MaxInstallerSize) throw new InvalidOperationException("The update is larger than the allowed download size.");
                            await output.WriteAsync(buffer, 0, count, cancellation.Token);
                        }
                    }
                }
                await Task.Run(() => Verify(file, release));
                if (latest != release) throw new InvalidOperationException("A newer update check replaced this download. Check again.");
                DeleteStage(stagedInstaller);
                stagedInstaller = file;
            }
            catch
            {
                DeleteStage(file);
                throw;
            }
        }

        private static void DeleteStage(string file)
        {
            if (String.IsNullOrEmpty(file)) return;
            try { File.Delete(file); Directory.Delete(Path.GetDirectoryName(file)); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        internal async Task PrepareRestart()
        {
            Release release = latest;
            string file = stagedInstaller;
            if (release == null || String.IsNullOrEmpty(file)) throw new InvalidOperationException("Download the update first.");
            int ownId = Process.GetCurrentProcess().Id;
            string rootPrefix = root.TrimEnd('\\') + "\\";
            foreach (Process process in Process.GetProcessesByName("MaxCut"))
            using (process)
            {
                if (process.Id == ownId) continue;
                string path;
                try { path = process.MainModule.FileName; }
                catch (InvalidOperationException) { continue; }
                catch (System.ComponentModel.Win32Exception) { continue; }
                if (path.StartsWith(rootPrefix, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Close the other MaxCut windows before installing the update.");
            }
            await Task.Run(() => Verify(file, release));
            if (latest != release || stagedInstaller != file) throw new InvalidOperationException("The pending update changed. Check again.");
            PendingInstaller = file;
        }

        internal void CancelRestart() { PendingInstaller = null; }

        private void Verify(string file, Release release)
        {
            using (var sha = SHA256.Create())
            {
                using (FileStream stream = File.OpenRead(file))
                    if (!EqualHash(sha.ComputeHash(stream), release.sha256))
                        throw new InvalidOperationException("The update checksum did not match the release manifest.");
                if (!HasTrustedSignature(file)) throw new InvalidOperationException("Windows could not verify the installer's signature.");
                using (var signer = X509Certificate.CreateFromSignedFile(file))
                    if (!EqualHash(sha.ComputeHash(signer.GetRawCertData()), channel.signerSha256))
                        throw new InvalidOperationException("The installer was not signed by the configured MaxCut publisher.");
            }
            if (ReadPackageVersion(file) != new Version(release.version))
                throw new InvalidOperationException("The installer version does not match the release manifest.");
        }

        private static Version ReadPackageVersion(string file)
        {
            var info = FileVersionInfo.GetVersionInfo(file);
            return new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart, info.FilePrivatePart);
        }

        private static bool EqualHash(byte[] actual, string expected)
        {
            return String.Equals(BitConverter.ToString(actual).Replace("-", ""), expected, StringComparison.OrdinalIgnoreCase);
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct TrustFile
        {
            internal int Size;
            [MarshalAs(UnmanagedType.LPWStr)] internal string Path;
            internal IntPtr FileHandle;
            internal IntPtr KnownSubject;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct TrustData
        {
            internal int Size;
            internal IntPtr PolicyCallbackData, SipClientData;
            internal int UiChoice, RevocationChecks, UnionChoice;
            internal IntPtr FileInfo;
            internal int StateAction;
            internal IntPtr StateData, UrlReference;
            internal int ProviderFlags, UiContext;
            internal IntPtr SignatureSettings;
        }

        [DllImport("wintrust.dll", ExactSpelling = true, PreserveSig = true)]
        private static extern int WinVerifyTrust(IntPtr hwnd, ref Guid action, ref TrustData data);

        private static bool HasTrustedSignature(string path)
        {
            var action = new Guid("00AAC56B-CD44-11D0-8CC2-00C04FC295EE");
            var file = new TrustFile { Path = path, Size = Marshal.SizeOf(typeof(TrustFile)) };
            IntPtr pointer = Marshal.AllocHGlobal(file.Size);
            Marshal.StructureToPtr(file, pointer, false);
            try
            {
                var trust = new TrustData {
                    Size = Marshal.SizeOf(typeof(TrustData)), UiChoice = 2, RevocationChecks = 1,
                    UnionChoice = 1, FileInfo = pointer, StateAction = 1, ProviderFlags = 0x80
                };
                try { return WinVerifyTrust(new IntPtr(-1), ref action, ref trust) == 0; }
                finally { trust.StateAction = 2; WinVerifyTrust(new IntPtr(-1), ref action, ref trust); }
            }
            finally
            {
                Marshal.DestroyStructure(pointer, typeof(TrustFile));
                Marshal.FreeHGlobal(pointer);
            }
        }
    }
}
