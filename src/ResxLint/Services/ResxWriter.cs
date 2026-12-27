using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace ResxLint.Services;

/// <summary>
/// The only place that adds or de-duplicates <c>&lt;data&gt;</c> entries in a .resx. Both the lint auto-fixes and
/// <c>add-key</c> go through here, so text is always escaped the same way and a fix can never leave invalid XML.
/// Files are edited as text: re-saving the XML document would change indentation, line endings and the byte order
/// mark, and turn a one-line fix into a whole-file diff.
/// </summary>
static class ResxWriter
{
    // Comments are matched first so that an entry commented out is neither counted nor removed.
    static readonly Regex EntryRx = new(
        @"<!--[\s\S]*?-->|[ \t]*<data\b[^>]*?\bname=""(?<name>[^""]+)""[^>]*?(?:/>|>[\s\S]*?</data>)[ \t]*(?:\r?\n)?",
        RegexOptions.Compiled);

    /// <summary>
    /// Appends one entry just before <c>&lt;/root&gt;</c>.
    /// </summary>
    public static void AppendEntry(string resxPath, string key, string value)
    {
        var (content, encoding) = Read(resxPath);
        var end = content.LastIndexOf("</root>", StringComparison.Ordinal);
        if (end < 0)
            throw new InvalidDataException($"'{resxPath}' has no closing </root> tag — fix the file before adding keys to it.");

        var nl = content.Contains("\r\n") ? "\r\n" : "\n";
        var entry = $"  <data name=\"{EscapeXml(key)}\" xml:space=\"preserve\">{nl}    <value>{EscapeXml(value)}</value>{nl}  </data>{nl}";
        Write(resxPath, content.Insert(end, entry), encoding);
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
