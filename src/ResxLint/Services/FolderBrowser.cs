namespace ResxLint.Services;

record FolderEntry(string Name, string Path, bool IsProject);

/// <param name="Path">Folder being listed; null for the starting list (home folder and drives).</param>
/// <param name="Parent">Null when there is nothing above except the starting list.</param>
record FolderListing(string? Path, string? Parent, FolderEntry[] Folders);

/// <summary>
/// Lists subfolders for the "Add project" dialog. A browser page cannot learn the real path of a folder the user
/// picks, so the tool, which runs on the same computer, lists them itself.
/// </summary>
static class FolderBrowser
{
    // Never a project of the user's own; hiding them keeps the list short.
    static readonly HashSet<string> Hidden = new(StringComparer.OrdinalIgnoreCase) { "bin", "obj", "node_modules", "packages" };

    public static FolderListing List(string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
            return new(null, null, [.. StartingPlaces()]);

        var dir = new DirectoryInfo(System.IO.Path.GetFullPath(path));
        if (!dir.Exists)
            throw new DirectoryNotFoundException($"Folder not found: {path}");

        // Folders without read permission are skipped by the default options.
        var folders = dir.EnumerateDirectories("*", new EnumerationOptions())
            .Where(d => !d.Name.StartsWith('.') && !Hidden.Contains(d.Name))
            .OrderBy(d => d.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select(d => new FolderEntry(d.Name, d.FullName, IsProject(d)));

        return new(dir.FullName, dir.Parent?.FullName, [.. folders]);
    }

    static IEnumerable<FolderEntry> StartingPlaces()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (Directory.Exists(home))
            yield return new(home, home, false);

        foreach (var drive in DriveInfo.GetDrives().Where(d => d.IsReady && d.DriveType is DriveType.Fixed or DriveType.Network or DriveType.Removable))
            yield return new(drive.Name, drive.RootDirectory.FullName, false);
    }

    static bool IsProject(DirectoryInfo dir) =>
        dir.EnumerateFiles("*", new EnumerationOptions())
            .Any(f => f.Extension.ToLowerInvariant() is ".csproj" or ".sln" or ".slnx" or ".resx");
}
