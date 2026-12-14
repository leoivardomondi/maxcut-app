using System;
using System.IO;
using System.Text;
using System.Threading;

namespace MaxCutStudio
{
    /// <summary>
    /// Durable, upgrade-proof storage for workshop contacts, materials, edging,
    /// hardware/labour catalogs, library items, and application settings.
    /// Stored under %LOCALAPPDATA%\MaxCutStudio\UserData\catalog.json (outside the
    /// install directory and WebView2 browser cache) with automatic .bak fallback.
    /// </summary>
    internal sealed class UserDataStore
    {
        private const int MaxDataBytes = 32 * 1024 * 1024; // 32 MB
        private readonly string file;
        private readonly string backupFile;

        internal UserDataStore(string userFolder)
        {
            string dir = Path.Combine(userFolder, "UserData");
            file = Path.Combine(dir, "catalog.json");
            backupFile = Path.Combine(dir, "catalog.json.bak");
        }

        internal string Load()
        {
            string primary = TryReadFile(file);
            if (!string.IsNullOrWhiteSpace(primary)) return primary;
            string backup = TryReadFile(backupFile);
            if (!string.IsNullOrWhiteSpace(backup)) return backup;
            return null;
        }

        private static string TryReadFile(string path)
        {
            try
            {
                using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete))
                {
                    if (stream.Length == 0 || stream.Length > MaxDataBytes) return null;
                    using (var reader = new StreamReader(stream, Encoding.UTF8))
                    {
                        return reader.ReadToEnd();
                    }
                }
            }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
            catch { return null; }
        }

        internal void Save(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
                throw new ArgumentException("User data payload is empty.");
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            if (bytes.Length > MaxDataBytes)
                throw new ArgumentException("User data payload exceeds the 32 MB limit.");

            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string temporaryFile = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            using (var mutex = new Mutex(false, @"Local\MaxCutStudio.UserDataStore"))
            {
                try
                {
                    if (!mutex.WaitOne(TimeSpan.FromSeconds(5)))
                        throw new IOException("MaxCut is already saving workshop data.");
                }
                catch (AbandonedMutexException) { }

                try
                {
                    File.WriteAllBytes(temporaryFile, bytes);
                    if (File.Exists(file))
                    {
                        File.Replace(temporaryFile, file, backupFile, true);
                    }
                    else
                    {
                        File.Move(temporaryFile, file);
                    }
                }
                finally
                {
                    try { if (File.Exists(temporaryFile)) File.Delete(temporaryFile); } catch { }
                    mutex.ReleaseMutex();
                }
            }
        }
    }
}
