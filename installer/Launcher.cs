using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;

static class Launcher
{
    private const string InstallKey = @"Software\MaxCutStudio\Desktop";

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(InstallKey))
            {
                string current = key == null ? null : key.GetValue("CurrentVersion") as string;
                string previous = key == null ? null : key.GetValue("PreviousVersion") as string;
                string executable = FindBuild(root, current) ?? FindBuild(root, previous);
                if (executable == null) throw new InvalidOperationException("MaxCut installation files could not be found. Run MaxCut Setup to repair the installation.");
                if (args.Length == 1 && args[0] == "--check-install") return 0;
                string file = args.Length == 1 && File.Exists(args[0]) ? Path.GetFullPath(args[0]) : null;
                Process.Start(new ProcessStartInfo(executable) {
                    WorkingDirectory = Path.GetDirectoryName(executable),
                    Arguments = file == null ? "" : "\"" + file + "\"",
                    UseShellExecute = false
                });
                return 0;
            }
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "MaxCut", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string FindBuild(string root, string version)
    {
        Version number;
        if (!Version.TryParse(version, out number) || number.Revision < 0 || version != number.ToString(4)) return null;
        string dir = Path.Combine(root, "versions", version);
        string executable = Path.Combine(dir, "MaxCut.exe");
        return File.Exists(executable) && File.Exists(Path.Combine(dir, "dist", "index.html")) ? executable : null;
    }
}
