using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using ResxLint.Models;

namespace ResxLint.Services;

class LintService
{
    static readonly Regex PlaceholderRx = new(@"^\[TRANSLATE.*?\]$|^\[TRADUZIR.*?\]$|^TODO$|^FIXME$|^#N/A$|^$", RegexOptions.Compiled);

    readonly string _projectDir;
    readonly string _resxFile;
    readonly bool _whatIf;
    readonly bool _failOnWarnings;
    readonly List<LintIssue> _issues = [];
    readonly KeyUsageScanner _scanner;
    int _statsFixed;

    // Reading every source file is the slow part of a run and three steps need it, so it happens once.
    List<KeyUsage>? _usagesCache;
    List<KeyUsage> Usages => _usagesCache ??= _scanner.Scan();

    public string SessionId { get; } = Guid.NewGuid().ToString("N")[..12];
    public IReadOnlyList<LintIssue> Issues => _issues;

    public delegate void ProgressDelegate(int step, int totalSteps, string message, string severity);
    public event ProgressDelegate? OnProgress;

    void Emit(int step, int total, string msg, string sev = "info") =>
        OnProgress?.Invoke(step, total, msg, sev);

    public LintService(LintRequest request)
    {
        _projectDir = Path.GetFullPath(request.ProjectDir);
        _resxFile = Path.GetFullPath(request.ResxFile);
        _whatIf = request.WhatIf;
        _failOnWarnings = request.FailOnWarnings;
        _scanner = new KeyUsageScanner(_projectDir, _resxFile);
    }

    public LintResult Run()
    {
        Emit(1, 6, "Checking for duplicate keys...");
        Step1_Duplicates();
        Emit(2, 6, "Checking for case-only duplicate keys...");
        Step1b_CaseInsensitiveDuplicates();
        Emit(3, 6, $"Loading base .resx...");
        var (baseData, resxSet) = Step2_LoadBase();
        Emit(4, 6, "Checking language files...");
        Step3_LanguageFiles(baseData, resxSet);
        Emit(5, 6, "Validating key usage in XAML, C# and Razor...");
        Step4_KeyReferences(resxSet);
        Emit(6, 6, "Checking Designer.cs...");
        Step5_DesignerCs(resxSet);

        var resxDir = Path.GetDirectoryName(_resxFile)!;
        var resxBaseName = Path.GetFileNameWithoutExtension(_resxFile);
        var langFiles = Directory.GetFiles(resxDir, $"{resxBaseName}.*.resx");

        var summary = new LintSummary(
            FatalErrors: _issues.Count(i => i.Severity == "fatal"),
            Warnings: _issues.Count(i => i.Severity == "warning"),
            Infos: _issues.Count(i => i.Severity == "info"),
            AutoFixesApplied: _statsFixed,
            Placeholders: _issues.Count(i => i.Code == "TRANS007"),
            MissingTranslations: _issues.Count(i => i.Code == "TRANS006")
        );

        var baseName = Path.GetFileNameWithoutExtension(_resxFile);
        var allLangs = new List<string> { baseName };
        allLangs.AddRange(langFiles.Select(f => Path.GetExtension(Path.GetFileNameWithoutExtension(f)).TrimStart('.')));

        return new LintResult(
            SessionId: SessionId,
            TotalKeys: resxSet.Count,
            LanguageCount: langFiles.Length + 1,
            BaseResx: Rel(_resxFile),
            Languages: [.. allLangs],
            Issues: [.. _issues],
            Summary: summary
        );
    }

    void Step1_Duplicates()
    {
        var resxFiles = EnumerateFiles(_projectDir, "*.resx");
        foreach (var rf in resxFiles)
        {
            var rel = Rel(rf);
            var dupes = ResxWriter.FindDuplicateKeys(rf);
            if (dupes.Count == 0) continue;

            foreach (var (key, count) in dupes)
            {
                _issues.Add(new LintIssue("TRANS002", "warning", rel, 0, key,
                    $"Duplicate key '{key}' — found {count} times. Extra occurrences will be removed.",
                    CanAutoFix: true,
                    FixDescription: $"Remove duplicate entries for '{key}' in {rel}"));
            }

            if (!_whatIf)
            {
                ResxWriter.RemoveDuplicateEntries(rf);
                _statsFixed += dupes.Count;
            }
        }
    }

    /// <summary>
    /// Catches the case Step1 (ordinal duplicates) cannot: two distinct keys in the base .resx
    /// whose names are identical except for casing (e.g. "TipoDeServico" vs "TipoDeServiCO").
    /// Both compile fine as separate Designer.cs properties and separate resource entries — this
    /// is exactly the class of bug that silently ships a "[MISSING: Key]" placeholder at runtime
    /// whenever a XAML/C# reference happens to use the *other* casing than the one a teammate (or
    /// an AI session) used when they last touched that translation. Resolution needs to know which
    /// variant is actually referenced, so this uses the same usage scan as Step4 rather than guessing from spelling alone.
    /// </summary>
    void Step1b_CaseInsensitiveDuplicates()
    {
        var baseKeys = LoadResxData(_resxFile).Keys.ToList();
        var groups = baseKeys
            .GroupBy(k => k, StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Count() > 1)
            .ToList();

        if (groups.Count == 0) return;

        // Only this .resx and its languages: another .resx in the project may use the same key name.
        var resxFiles = Directory.GetFiles(Path.GetDirectoryName(_resxFile)!, $"{_scanner.ClassName}.*.resx")
            .Prepend(_resxFile).ToList();
        var usedKeys = Usages.Select(u => u.Key).ToHashSet(StringComparer.Ordinal);

        var rel = Rel(_resxFile);

        foreach (var group in groups)
        {
            var variants = group.ToList();
            var used = variants.Where(usedKeys.Contains).ToList();

            if (used.Count == 1)
            {
                var keep = used[0];
                foreach (var key in variants.Where(v => v != keep))
                {
                    // Deleting is only safe when nothing at all mentions the key, not even through an unknown helper.
                    var mentions = _scanner.FindMentions(key);
                    if (mentions.Count > 0)
                    {
                        _issues.Add(new LintIssue("TRANS009", "warning", rel, 0, key,
                            $"Key '{key}' is a case-only duplicate of '{keep}' and may still be used in {mentions[0]}. " +
                            $"Check it, then run remove-key on the one to drop.",
                            CanAutoFix: false));
                        continue;
                    }

                    _issues.Add(new LintIssue("TRANS009", "warning", rel, 0, key,
                        $"Key '{key}' is a case-only duplicate of '{keep}' and is never referenced (only '{keep}' is). Removing it.",
                        CanAutoFix: true,
                        FixDescription: $"Remove unused case-duplicate '{key}' from this .resx, its language files and Designer.cs (keeping '{keep}')"));

                    if (!_whatIf)
                    {
                        foreach (var rf in resxFiles)
                            RemoveDataElement(rf, key);
                        RemoveDesignerProperty(key);
                        _statsFixed++;
                    }
                }
            }
            else
            {
                // Neither variant referenced, or *both* are referenced somewhere: guessing which
                // one to delete could silently break a real, working binding. Flag every variant
                // and let a human (or an AI reading this output) pick — never auto-fix here.
                var reason = used.Count == 0
                    ? "neither is referenced in any .xaml/.cs/.razor/.cshtml file — probably dead, but pick one to keep"
                    : $"more than one is referenced ({string.Join(", ", used)}) — merge those usages onto a single key first";
                foreach (var key in variants)
                {
                    _issues.Add(new LintIssue("TRANS009", used.Count == 0 ? "warning" : "fatal", rel, 0, key,
                        $"Key '{key}' differs only in casing from {string.Join(", ", variants.Where(v => v != key))} — {reason}.",
                        CanAutoFix: false));
                }
            }
        }
    }

    /// <summary>Removes a &lt;data name="key"&gt;...&lt;/data&gt; block (any casing-exact match) from one .resx file, if present.</summary>
    static void RemoveDataElement(string resxPath, string key)
    {
        var doc = XDocument.Load(resxPath);
        var el = doc.Root!.Elements("data").FirstOrDefault(d => d.Attribute("name")?.Value == key);
        if (el == null) return;
        el.Remove();
        doc.Save(resxPath);
    }

    /// <summary>Removes the generated <c>public static string Key { get { ... } }</c> block for one key from Designer.cs, if present.</summary>
    void RemoveDesignerProperty(string key)
    {
        var designerFile = Path.ChangeExtension(_resxFile, "Designer.cs");
        if (!File.Exists(designerFile)) return;

        var content = File.ReadAllText(designerFile, Encoding.UTF8);
        var propRx = new Regex(
            $@"[ \t]*public static string {Regex.Escape(key)} \{{\r?\n\s*get \{{\r?\n\s*return ResourceManager\.GetString\(""{Regex.Escape(key)}"", resourceCulture\);\r?\n\s*\}}\r?\n\s*\}}\r?\n\r?\n?",
            RegexOptions.Multiline);
        var newContent = propRx.Replace(content, "");
        if (newContent != content)
            File.WriteAllText(designerFile, newContent, Encoding.UTF8);
    }

    (Dictionary<string, string> baseData, HashSet<string> resxSet) Step2_LoadBase()
    {
        var baseData = LoadResxData(_resxFile);
        var resxSet = new HashSet<string>(baseData.Keys, StringComparer.Ordinal);
        var rel = Rel(_resxFile);

        foreach (var kvp in baseData)
        {
            if (PlaceholderRx.IsMatch(kvp.Value))
            {
                var desc = kvp.Value == "" ? "empty value" : $"placeholder: '{kvp.Value}'";
                _issues.Add(new LintIssue("TRANS007", "warning", rel, 0, kvp.Key,
                    $"Key '{kvp.Key}' has {desc} in base .resx — translation pending."));
            }
        }

        return (baseData, resxSet);
    }

    void Step3_LanguageFiles(Dictionary<string, string> baseData, HashSet<string> resxSet)
    {
        var resxDir = Path.GetDirectoryName(_resxFile)!;
        var resxBaseName = Path.GetFileNameWithoutExtension(_resxFile);
        var langFiles = Directory.GetFiles(resxDir, $"{resxBaseName}.*.resx");

        foreach (var lf in langFiles)
        {
            var langData = LoadResxData(lf);
            var langRel = Rel(lf);
            var lang = Path.GetExtension(Path.GetFileNameWithoutExtension(lf)).TrimStart('.');

            var onlyInLang = langData.Keys.Where(k => !resxSet.Contains(k)).ToList();
            if (onlyInLang.Count > 0)
            {
                foreach (var key in onlyInLang)
                {
                    var langValue = langData[key];
                    _issues.Add(new LintIssue("TRANS005", "warning", langRel, 0, key,
                        $"Key '{key}' exists in [{lang}] but not in base .resx. Will be added.",
                        CanAutoFix: true,
                        FixDescription: $"Add '{key}' to base .resx with value '{langValue}'"));

                    if (!_whatIf)
                    {
                        ResxWriter.AppendEntry(_resxFile, key, $"[TRANSLATE: {langValue}]");
                        resxSet.Add(key);
                        baseData[key] = $"[TRANSLATE: {langValue}]";
                        _statsFixed++;
                    }
                }
            }

            var missingInLang = resxSet.Where(k => !langData.ContainsKey(k)).ToList();
            foreach (var k in missingInLang)
            {
                _issues.Add(new LintIssue("TRANS006", "warning", langRel, 0, k,
                    $"Key '{k}' missing translation in [{lang}].",
                    CanAutoFix: false));
            }

            var emptyInLang = resxSet.Where(k => langData.ContainsKey(k) && string.IsNullOrWhiteSpace(langData[k])).ToList();
            foreach (var k in emptyInLang)
            {
                _issues.Add(new LintIssue("TRANS006", "warning", langRel, 0, k,
                    $"Key '{k}' has empty value in [{lang}].",
                    CanAutoFix: false));
            }
        }
    }

    /// <summary>
    /// Reports keys used in the source that do not exist in the base .resx. XAML and generated properties break on
    /// screen or at compile time, so they are fatal. A string localizer falls back to showing the key itself, so a
    /// missing one is a warning (fatal only with --fail-on-warnings).
    /// </summary>
    void Step4_KeyReferences(HashSet<string> resxSet)
    {
        var missing = Usages.Where(u => !u.Ambiguous && !resxSet.Contains(u.Key)).ToList();
        if (missing.Count == 0) return;

        var otherKeys = KeysInOtherResxFiles();

        foreach (var usage in missing)
        {
            // {x:Translate Key} and L["Key"] do not say which .resx they read. Class.Key does.
            if (usage.Kind != KeyUsageKind.GeneratedProperty && otherKeys.Contains(usage.Key)) continue;

            var (code, severity, message) = usage.Kind switch
            {
                KeyUsageKind.Xaml => ("TRANS001", "fatal", $"Translation key '{usage.Key}' not found in base .resx."),
                KeyUsageKind.GeneratedProperty => ("TRANS004", "fatal",
                    $"Property '{_scanner.ClassName}.{usage.Key}' not found in base .resx."),
                _ => ("TRANS010", "warning",
                    $"Localizer key '{usage.Key}' not found in base .resx — the key itself will be shown to the user.")
            };

            var similar = FindSimilarKeys(usage.Key, resxSet);
            _issues.Add(new LintIssue(code, severity, Rel(usage.File), usage.Line, usage.Key, message,
                SimilarKeys: similar.Length > 0 ? similar : null));
        }
    }

    /// <summary>Keys of every other .resx in the project; the language files of this one are left out.</summary>
    HashSet<string> KeysInOtherResxFiles()
    {
        var ownFamily = Path.Combine(Path.GetDirectoryName(_resxFile)!, _scanner.ClassName + ".");
        return EnumerateFiles(_projectDir, "*.resx")
            .Where(f => !Path.GetFullPath(f).StartsWith(ownFamily, StringComparison.OrdinalIgnoreCase))
            .SelectMany(KeysOrNone)
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>A broken .resx that is not the one being linted (e.g. a template) must not stop this run.</summary>
    static IEnumerable<string> KeysOrNone(string resxPath)
    {
        try { return LoadResxData(resxPath).Keys; }
        catch (System.Xml.XmlException) { return []; }
    }

    void Step5_DesignerCs(HashSet<string> resxSet)
    {
        var designerFile = Path.ChangeExtension(_resxFile, "Designer.cs");
        if (!File.Exists(designerFile)) return;

        var designerContent = File.ReadAllText(designerFile, Encoding.UTF8);
        var designerRel = Rel(designerFile);
        var designerKeys = new HashSet<string>(StringComparer.Ordinal);

        foreach (Match m in Regex.Matches(designerContent, @"ResourceManager\.GetString\(""([^""]+)"""))
            designerKeys.Add(m.Groups[1].Value);

        var missing = resxSet.Where(k => !designerKeys.Contains(k)).ToList();
        if (missing.Count == 0) return;

        foreach (var key in missing)
        {
            _issues.Add(new LintIssue("TRANS003", "warning", designerRel, 0, key,
                $"Key '{key}' has no property in Designer.cs. Will be added automatically.",
                CanAutoFix: true,
                FixDescription: $"Add property '{Regex.Replace(key, @"[^\w]", "_")}' to Designer.cs"));
        }

        if (_whatIf) return;

        var sb = new StringBuilder();
        foreach (var key in missing)
        {
            var propName = Regex.Replace(key, @"[^\w]", "_");
            sb.AppendLine($"        public static string {propName} {{");
            sb.AppendLine("            get {");
            sb.AppendLine($"                return ResourceManager.GetString(\"{key}\", resourceCulture);");
            sb.AppendLine("            }");
            sb.AppendLine("        }");
            sb.AppendLine();
            _statsFixed++;
        }

        var insertPos = designerContent.LastIndexOf("    }");
        if (insertPos >= 0)
        {
            designerContent = designerContent[..insertPos] + sb + designerContent[insertPos..];
            File.WriteAllText(designerFile, designerContent, Encoding.UTF8);
        }
    }

    public static ResxTranslationData LoadTranslationData(string resxFile)
    {
        var resxDir = Path.GetDirectoryName(Path.GetFullPath(resxFile))!;
        var resxBaseName = Path.GetFileNameWithoutExtension(resxFile);
        var baseData = LoadResxData(resxFile);
        var langFiles = Directory.GetFiles(resxDir, $"{resxBaseName}.*.resx");
        var languages = new List<ResxLanguageInfo>();
        var langDataMap = new Dictionary<string, Dictionary<string, string>>();

        foreach (var lf in langFiles)
        {
            var code = Path.GetExtension(Path.GetFileNameWithoutExtension(lf)).TrimStart('.');
            var data = LoadResxData(lf);
            langDataMap[code] = data;

            var missing = baseData.Keys.Count(k => !data.ContainsKey(k));
            var placeholders = data.Values.Count(v => PlaceholderRx.IsMatch(v));

            languages.Add(new ResxLanguageInfo(code, Path.GetFileName(lf),
                data.Count, missing, placeholders));
        }

        var keys = new List<ResxKeyEntry>();
        foreach (var kvp in baseData)
        {
            var translations = new Dictionary<string, ResxTranslationValue>
            {
                ["base"] = new(kvp.Value, "base")
            };

            foreach (var (code, data) in langDataMap)
            {
                if (data.TryGetValue(kvp.Key, out var val))
                {
                    var status = PlaceholderRx.IsMatch(val) ? "placeholder" : "ok";
                    translations[code] = new(val, status);
                }
                else
                {
                    translations[code] = new("", "missing");
                }
            }

            keys.Add(new ResxKeyEntry(kvp.Key, kvp.Value, translations));
        }

        return new ResxTranslationData(
            Path.GetFileName(resxFile),
            [.. languages],
            [.. keys]
        );
    }

    public static void SaveTranslation(SaveTranslationRequest req)
    {
        var resxDir = Path.GetDirectoryName(Path.GetFullPath(req.ResxFile))!;
        var resxBaseName = Path.GetFileNameWithoutExtension(req.ResxFile);

        string targetFile;
        if (req.Language == "base")
            targetFile = req.ResxFile;
        else
            targetFile = Path.Combine(resxDir, $"{resxBaseName}.{req.Language}.resx");

        var doc = XDocument.Load(targetFile);
        var root = doc.Root!;

        foreach (var (key, value) in req.Updates)
        {
            var dataEl = root.Elements("data")
                .FirstOrDefault(d => d.Attribute("name")?.Value == key);

            if (dataEl != null)
            {
                var valueEl = dataEl.Element("value");
                if (valueEl != null)
                    valueEl.Value = EscapeXmlValue(value);
                else
                    dataEl.Add(new XElement("value", EscapeXmlValue(value)));
            }
            else
            {
                root.Add(new XElement("data",
                    new XAttribute("name", key),
                    new XAttribute(XNamespace.Xml + "space", "preserve"),
                    new XElement("value", EscapeXmlValue(value))));
            }
        }

        doc.Save(targetFile);
    }

    static string EscapeXmlValue(string value) => value;

    static Dictionary<string, string> LoadResxData(string path)
    {
        var dict = new Dictionary<string, string>(StringComparer.Ordinal);
        var doc = XDocument.Load(path);
        foreach (var d in doc.Root!.Elements("data"))
        {
            var name = d.Attribute("name")?.Value;
            if (name is null || Regex.IsMatch(name, @"^(Name|Color|Bitmap|Icon)\d+$")) continue;
            if (!dict.ContainsKey(name))
                dict[name] = d.Element("value")?.Value ?? "";
        }
        return dict;
    }

    static IEnumerable<string> EnumerateFiles(string root, string pattern)
        => DirectoryScan.EnumerateFilesPruned(root, pattern);

    static string[] FindSimilarKeys(string key, IEnumerable<string> keys, int max = 3)
    {
        var keyLower = key.ToLowerInvariant();
        return keys
            .Select(k =>
            {
                var kl = k.ToLowerInvariant();
                int prefix = 0;
                int minLen = Math.Min(keyLower.Length, kl.Length);
                while (prefix < minLen && keyLower[prefix] == kl[prefix]) prefix++;
                return (Key: k, Score: prefix);
            })
            .Where(x => x.Score > 3)
            .OrderByDescending(x => x.Score)
            .Take(max)
            .Select(x => x.Key)
            .ToArray();
    }

    string Rel(string path) => path.Replace(_projectDir, "").TrimStart(Path.DirectorySeparatorChar, '/');
}
