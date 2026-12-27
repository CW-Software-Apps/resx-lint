using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace ResxLint.Services;

/// <summary>
/// The only place that adds, changes, removes or de-duplicates <c>&lt;data&gt;</c> entries in a .resx. Both the lint auto-fixes and
/// <c>add-key</c> go through here, so text is always escaped the same way and a fix can never leave invalid XML.
/// Files are edited as text: re-saving the XML document would change indentation, line endings and the byte order
/// mark, and turn a one-line fix into a whole-file diff.
/// </summary>
static class ResxWriter
{
    /// <summary>
    /// Held while .resx files are read and written by the web editor. It answers several requests at once (a save
    /// during an AI batch, for example), and each write replaces the whole file, so one could erase the other.
    /// </summary>
    public static readonly Lock Gate = new();

    // Comments are matched first so that an entry commented out is neither counted nor removed.
    static readonly Regex EntryRx = new(
        @"<!--[\s\S]*?-->|[ \t]*<data\b[^>]*?\bname=""(?<name>[^""]+)""[^>]*?(?:/>|>[\s\S]*?</data>)[ \t]*(?:\r?\n)?",
        RegexOptions.Compiled);

    static readonly Regex ValueRx = new(@"<value\b[^>]*/>|<value\b[^>]*>[\s\S]*?</value>", RegexOptions.Compiled);

    /// <summary>
    /// Appends one entry just before <c>&lt;/root&gt;</c>.
    /// </summary>
    public static void AppendEntry(string resxPath, string key, string value)
    {
        var (content, encoding) = Read(resxPath);
        var nl = content.Contains("\r\n") ? "\r\n" : "\n";
        Write(resxPath, content.Insert(EndOfRoot(content, resxPath), NewEntry(key, value, nl)), encoding);
    }

    static int EndOfRoot(string content, string resxPath)
    {
        var end = content.LastIndexOf("</root>", StringComparison.Ordinal);
        return end >= 0 ? end
            : throw new InvalidDataException($"'{resxPath}' has no closing </root> tag — fix the file before adding keys to it.");
    }

    static string NewEntry(string key, string value, string nl) =>
        $"  <data name=\"{EscapeXml(key)}\" xml:space=\"preserve\">{nl}    <value>{EscapeXml(value)}</value>{nl}  </data>{nl}";

    /// <summary>
    /// Sets the text of several keys: changes the ones that exist, adds the others and removes those whose value is
    /// null. Everything else in the file stays byte for byte the same.
    /// </summary>
    public static void SetEntries(string resxPath, IReadOnlyDictionary<string, string?> updates)
    {
        var (content, encoding) = Read(resxPath);
        var nl = content.Contains("\r\n") ? "\r\n" : "\n";
        var pending = new Dictionary<string, string?>(updates, StringComparer.Ordinal);

        content = EntryRx.Replace(content, m =>
        {
            var key = WebUtility.HtmlDecode(m.Groups["name"].Value);
            if (!m.Groups["name"].Success || !pending.Remove(key, out var value)) return m.Value;
            return value is null ? "" : WithValue(m.Value, EscapeXml(value.ReplaceLineEndings(nl)));
        });

        var added = string.Concat(pending.Where(u => u.Value is not null).Select(u => NewEntry(u.Key, u.Value!.ReplaceLineEndings(nl), nl)));
        if (added.Length > 0)
            content = content.Insert(EndOfRoot(content, resxPath), added);
        Write(resxPath, content, encoding);
    }

    /// <summary>Copies a .resx without its entries, keeping the headers Visual Studio needs to open it.</summary>
    public static void CreateEmptyCopy(string sourcePath, string targetPath)
    {
        var (content, encoding) = Read(sourcePath);
        Write(targetPath, EntryRx.Replace(content, m => m.Groups["name"].Success ? "" : m.Value), encoding);
    }

    /// <param name="value">Already escaped.</param>
    static string WithValue(string entry, string value)
    {
        var element = $"<value>{value}</value>";
        // Replacing through a function: in a replacement string, "$1" typed by the user would be read as a group.
        if (ValueRx.IsMatch(entry)) return ValueRx.Replace(entry, _ => element, 1);

        var close = entry.LastIndexOf("</data>", StringComparison.Ordinal);
        if (close >= 0) return entry.Insert(close, element);
        var selfClose = entry.LastIndexOf("/>", StringComparison.Ordinal);
        return $"{entry[..selfClose].TrimEnd()}>{element}</data>{entry[(selfClose + 2)..]}";
    }

    /// <summary>Keys that appear more than once, with how many times each appears.</summary>
    public static Dictionary<string, int> FindDuplicateKeys(string resxPath) =>
        EntryRx.Matches(Read(resxPath).Content)
            .Where(m => m.Groups["name"].Success)
            .GroupBy(m => m.Groups["name"].Value, StringComparer.Ordinal)
            .Where(g => g.Count() > 1)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

    /// <summary>Keeps the first entry of each key and removes the later ones, together with their comments.</summary>
    public static void RemoveDuplicateEntries(string resxPath)
    {
        var (content, encoding) = Read(resxPath);
        var seen = new HashSet<string>(StringComparer.Ordinal);

        Write(resxPath, EntryRx.Replace(content, m =>
            !m.Groups["name"].Success || seen.Add(m.Groups["name"].Value) ? m.Value : ""), encoding);
    }

    static (string Content, Encoding Encoding) Read(string path)
    {
        using var reader = new StreamReader(path, new UTF8Encoding(false), detectEncodingFromByteOrderMarks: true);
        var content = reader.ReadToEnd();
        // CurrentEncoding is known only after reading, and it writes the byte order mark only if the file had one.
        return (content, reader.CurrentEncoding);
    }

    /// <summary>Last line of defense: throws, leaving the file untouched, if the result would not be valid XML.</summary>
    static void Write(string path, string content, Encoding encoding)
    {
        XDocument.Parse(content);
        File.WriteAllText(path, content, encoding);
    }

    static string EscapeXml(string value) =>
        // Characters XML cannot hold at all (e.g. a stray \0 pasted from another tool) are dropped, not escaped.
        new StringBuilder(string.Concat(value.Where(c => XmlConvert.IsXmlChar(c) || char.IsSurrogate(c))))
            .Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;")
            .ToString();
}
