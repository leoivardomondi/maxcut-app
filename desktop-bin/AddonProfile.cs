using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace MaxCutStudio
{
    internal sealed class AddonProfile
    {
        private const int MaxProfileSize = 16384;
        private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("MaxCutStudio.Odoo.Profile.v1");
        private readonly string file;

        internal AddonProfile(string userFolder)
        {
            file = Path.Combine(userFolder, "Addons", "odoo.dat");
        }

        internal string Load()
        {
            byte[] encrypted;
            try
            {
                using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete))
                {
                    if (stream.Length > MaxProfileSize + 4096) throw new IOException("The saved Odoo connection is too large.");
                    using (var buffer = new MemoryStream())
                    {
                        stream.CopyTo(buffer);
                        encrypted = buffer.ToArray();
                    }
                }
            }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
            return Encoding.UTF8.GetString(ProtectedData.Unprotect(encrypted, Entropy, DataProtectionScope.CurrentUser));
        }

        internal void Save(string json)
        {
            if (String.IsNullOrWhiteSpace(json) || Encoding.UTF8.GetByteCount(json) > MaxProfileSize)
                throw new ArgumentException("The Odoo connection settings are invalid.");
            byte[] encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(json), Entropy, DataProtectionScope.CurrentUser);
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string temporaryFile = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            using (var mutex = new Mutex(false, @"Local\MaxCutStudio.OdooProfile"))
            {
                try
                {
                    if (!mutex.WaitOne(TimeSpan.FromSeconds(5))) throw new IOException("MaxCut is already saving a connection.");
                }
                catch (AbandonedMutexException) { }
                try
                {
                    File.WriteAllBytes(temporaryFile, encrypted);
                    if (File.Exists(file)) File.Replace(temporaryFile, file, null);
                    else File.Move(temporaryFile, file);
                }
                finally
                {
                    try { File.Delete(temporaryFile); }
                    finally { mutex.ReleaseMutex(); }
                }
            }
        }
    }
}
