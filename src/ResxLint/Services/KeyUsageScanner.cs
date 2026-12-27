using System.Text;
using System.Text.RegularExpressions;
using ResxLint.Models;

namespace ResxLint.Services;

/// <summary>How the source code reaches a translation key.</summary>
enum KeyUsageKind
{
    /// <summary><c>{prefix:Translate Key}</c> or <c>{x:Static prefix:Class.Key}</c> in XAML.</summary>
    Xaml,

    /// <summary><c>Class.Key</c>, the property generated in Designer.cs.</summary>
    GeneratedProperty,

    /// <summary><c>L["Key"]</c> and similar: IStringLocalizer, or a resource manager with an indexer.</summary>
    Indexer
}

/// <param name="Ambiguous">
/// True when the text may be a namespace instead of a key ("App.Localization.Something"). It still protects a key
/// from being deleted, but it is not proof that a key is missing.
/// </param>
record KeyUsage(string File, int Line, string Key, KeyUsageKind Kind, bool Ambiguous = false);

/// <summary>
/// Finds every place a project uses a translation key. It is shared by the lint steps, the TRANS009 auto-fix and the
/// <c>remove-key</c> safety check: the last two delete keys that look unused, so a syntax missing here means deleting
/// a key that is in use. Add new syntaxes here and nowhere else.
/// </summary>
sealed class KeyUsageScanner
{
    /// <summary>Members every generated resource class has; they are not translation keys.</summary>
    static readonly HashSet<string> InfrastructureMembers =
        new(["ResourceManager", "Culture", "resourceCulture", "resourceMan"], StringComparer.Ordinal);

    // Any XML prefix is accepted because each project picks its own (maui:, localize:, localization:, loc:...).
    static readonly Regex TranslateRx = new(
        @"\{\s*\w+:Translate(?:Extension)?\s+(?:(?:Text|Key|Name)\s*=\s*)?'?(?<key>\w[\w.]*)'?\s*[,}]", RegexOptions.Compiled);

    // Usual names for an injected IStringLocalizer or an indexed resource manager. An interpolated key ($"...") cannot
    // be checked statically and does not match.
    static readonly Regex IndexerRx = new(
        @"\b_?(?:L|Loc|[A-Za-z]*[Ll]ocalizer|[A-Za-z]*[Rr]esourceManager)\[""(?<key>[^""\\{}]+)""", RegexOptions.Compiled);

    // String literals are matched first and kept, so the "//" of a URL does not start a comment.
    static readonly Regex CSharpCommentRx = new(
        @"(?<keep>@""(?:[^""]|"""")*""|""(?:\\.|[^""\\\r\n])*""|'(?:\\.|[^'\\\r\n])')|//[^\r\n]*|/\*[\s\S]*?\*/", RegexOptions.Compiled);

    static readonly Regex MarkupCommentRx = new(@"<!--[\s\S]*?-->|@\*[\s\S]*?\*@", RegexOptions.Compiled);

    readonly string _projectDir;
    readonly HashSet<string> _generatedProperties = [];
    readonly Regex? _propertyRx;
    readonly Regex? _staticRx;

    public KeyUsageScanner(string projectDir, string resxFile)
    {
        _projectDir = projectDir;
        ClassName = ClassNameOf(resxFile);

        // "Localization.X" may just be a namespace. Only treat it as a key when the project really has the generated
        // class; "AppResources" is specific enough to always check, as the tool has always done.
        var designerFile = Path.ChangeExtension(resxFile, "Designer.cs");
        if (File.Exists(designerFile))
            _generatedProperties = Regex.Matches(File.ReadAllText(designerFile), @"\bstatic\s+string\s+(\w+)")
                .Select(m => m.Groups[1].Value).ToHashSet(StringComparer.Ordinal);
        else if (ClassName != "AppResources") return;

        var name = Regex.Escape(ClassName);
        // "(?:Name\.)+": the namespace and the class often share the name, as in "Localization.Localization.Ok".
        // "(?!\w|\s*\()": a member followed by "(" is a method written by hand, not a key.
        _propertyRx = new Regex($@"(?<qualifier>\.)?\b(?:{name}\.)+(?<key>[A-Za-z_]\w*)(?!\w|\s*\()", RegexOptions.Compiled);
        _staticRx = new Regex($@"\{{\s*x:Static\s+(?:Member\s*=\s*)?\w+:{name}\.(?<key>\w+)\s*[,}}]", RegexOptions.Compiled);
    }

    /// <summary>Name of the generated class, which is the .resx file name without extension.</summary>
    public string ClassName { get; }

    public static string ClassNameOf(string resxFile) => Path.GetFileNameWithoutExtension(resxFile);

    /// <summary>Where each key is used, for the web editor. Keys with no known use are not in the result.</summary>
    public static Dictionary<string, KeyPlace[]> UsagesByKey(string projectDir, string resxFile) =>
        new KeyUsageScanner(projectDir, resxFile).Scan()
            .GroupBy(u => u.Key, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g
                .Select(u => new KeyPlace(Path.GetRelativePath(projectDir, u.File), u.Line))
                .Distinct().ToArray(), StringComparer.Ordinal);

    public List<KeyUsage> Scan()
    {
        var usages = new List<KeyUsage>();

        foreach (var file in Files("*.xaml"))
        {
            var text = Blank(File.ReadAllText(file, Encoding.UTF8), MarkupCommentRx);
            Collect(usages, file, text, TranslateRx, KeyUsageKind.Xaml);
            Collect(usages, file, text, _staticRx, KeyUsageKind.Xaml);
        }

        foreach (var file in Files("*.cs").Where(f => !f.EndsWith(".Designer.cs", StringComparison.OrdinalIgnoreCase)))
        {
            var text = Blank(File.ReadAllText(file, Encoding.UTF8), CSharpCommentRx);
            CollectCode(usages, file, text);
        }

        foreach (var file in Files("*.razor").Concat(Files("*.cshtml")))
        {
            var text = Blank(File.ReadAllText(file, Encoding.UTF8), MarkupCommentRx);
            CollectCode(usages, file, text);
        }

        return usages;
    }

    /// <summary>
    /// Every place that might use the key, as "File.cs(12)". Much looser than <see cref="Scan"/>: any string literal
    /// equal to the key counts, because projects reach keys through helpers this tool does not know
    /// (<c>GetString("Key")</c>, <c>T["Key"]</c>...). Use it before deleting a key, never to report one as missing.
    /// </summary>
    public List<string> FindMentions(string key)
    {
        var escaped = Regex.Escape(key);
        var codeRx = new Regex($@"""{escaped}""|\b{Regex.Escape(ClassName)}\.{escaped}(?!\w)");
        var xamlRx = new Regex($@"\{{[^{{}}]*(?<![\w.-]){escaped}(?![\w-])[^{{}}]*\}}");

        return Mentions(Files("*.xaml"), xamlRx)
            .Concat(Mentions(Files("*.cs").Where(f => !f.EndsWith(".Designer.cs", StringComparison.OrdinalIgnoreCase)), codeRx))
            .Concat(Mentions(Files("*.razor").Concat(Files("*.cshtml")), codeRx))
            .ToList();
    }

    static IEnumerable<string> Mentions(IEnumerable<string> files, Regex rx) => files.SelectMany(file =>
    {
        var text = File.ReadAllText(file, Encoding.UTF8);
        return rx.Matches(text).Select(m => $"{Path.GetFileName(file)}({LineOf(text, m.Index)})");
    });

    void CollectCode(List<KeyUsage> usages, string file, string text)
    {
        // "using App.Localization.Services;" is not a key.
        text = Regex.Replace(text, @"(?m)^[ \t]*(?:@?using|@?namespace|global using)\b[^\r\n]*", m => new string(' ', m.Length));
        Collect(usages, file, text, _propertyRx, KeyUsageKind.GeneratedProperty);
        Collect(usages, file, text, IndexerRx, KeyUsageKind.Indexer);
    }

    void Collect(List<KeyUsage> usages, string file, string text, Regex? rx, KeyUsageKind kind)
    {
        if (rx is null) return;
        foreach (Match m in rx.Matches(text))
        {
            var key = m.Groups["key"].Value;
            if (kind != KeyUsageKind.Indexer && InfrastructureMembers.Contains(key)) continue;

            // Other names can also be something else: "Resources.MergedDictionaries" is a WPF member. A key counts as
            // missing only if Designer.cs still has its property, which is the case the compiler does not catch.
            var ambiguous = kind == KeyUsageKind.GeneratedProperty && ClassName != "AppResources" &&
                            (m.Groups["qualifier"].Success || !_generatedProperties.Contains(key));
            usages.Add(new KeyUsage(file, LineOf(text, m.Index), key, kind, ambiguous));
        }
    }

    /// <summary>Replaces comments with spaces, keeping line breaks so reported line numbers stay right.</summary>
    static string Blank(string text, Regex commentRx) => commentRx.Replace(text, m =>
        m.Groups["keep"].Success ? m.Value : Regex.Replace(m.Value, @"[^\r\n]", " "));

    static int LineOf(string text, int index) => text.AsSpan(0, index).Count('\n') + 1;

    List<string> Files(string pattern) => DirectoryScan.EnumerateFilesPruned(_projectDir, pattern);
}
