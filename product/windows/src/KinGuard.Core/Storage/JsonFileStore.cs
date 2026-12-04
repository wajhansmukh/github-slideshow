using System.Text.Json;
using KinGuard.Core.Contract;

namespace KinGuard.Core.Storage;

/// <summary>
/// Crash-safe JSON persistence: write to a temp file, flush, then atomically replace. Directory ACLs
/// (SYSTEM + Administrators only on Windows) are the Service's responsibility.
/// </summary>
public static class JsonFileStore
{
    public static T? Load<T>(string path) where T : class
    {
        try
        {
            if (!File.Exists(path)) return null;
            using var fs = File.OpenRead(path);
            return JsonSerializer.Deserialize<T>(fs, KinGuardJson.Options);
        }
        catch (JsonException) { return null; } // corrupt → caller falls back to defaults (and should log)
        catch (IOException) { return null; }
    }

    public static void Save<T>(string path, T value) => WriteAllBytesAtomic(path, JsonSerializer.SerializeToUtf8Bytes(value, KinGuardJson.Indented));

    public static void WriteAllBytesAtomic(string path, byte[] bytes)
    {
        var dir = Path.GetDirectoryName(Path.GetFullPath(path))!;
        Directory.CreateDirectory(dir);
        var tmp = path + ".tmp";
        using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            fs.Write(bytes);
            fs.Flush(flushToDisk: true);
        }
        File.Move(tmp, path, overwrite: true);
    }
}
