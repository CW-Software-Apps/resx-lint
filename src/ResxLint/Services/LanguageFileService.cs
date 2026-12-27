using System.Globalization;

namespace ResxLint.Services;

/// <summary>Creates the .resx of a new language next to the base file ("Add language" in the web editor).</summary>
static class LanguageFileService
{
    /// <summary>
    /// Creates <c>Name.{code}.resx</c> with the headers of the base file and no entries: every key then counts as
    /// missing, which is true, instead of being filled with placeholders that could ship by accident.
    /// </summary>
    /// <returns>The code with standard casing, as used in the file name ("fr-fr" becomes "fr-FR").</returns>
    public static string Create(string baseResx, string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new ArgumentException("Choose a language.");

        string name;
        try
        {
            // predefinedOnly: otherwise the system accepts any well-formed text as a language.
            name = CultureInfo.GetCultureInfo(code.Trim(), predefinedOnly: true).Name;
        }
        catch (CultureNotFoundException)
        {
            throw new ArgumentException($"'{code}' is not a language code. Use one such as fr or fr-FR.");
        }

        if (!baseResx.EndsWith(".resx", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Only .resx files can have languages.");

        var target = Path.ChangeExtension(baseResx, $".{name}.resx");
        lock (ResxWriter.Gate)
        {
            if (File.Exists(target))
                throw new ArgumentException($"{Path.GetFileName(target)} already exists.");
            ResxWriter.CreateEmptyCopy(baseResx, target);
        }
        return name;
    }
}
