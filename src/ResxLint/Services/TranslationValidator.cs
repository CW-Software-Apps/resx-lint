using System.Text.RegularExpressions;
using ResxLint.Models;

namespace ResxLint.Services;

/// <summary>
/// Checks what an AI provider returned before anything is saved. Models sometimes merge, skip or add items, which
/// would put every following text under the wrong key, and sometimes translate a placeholder, which makes
/// <c>string.Format</c> fail or print the wrong thing at runtime.
/// </summary>
static class TranslationValidator
{
    // {0}, {0:N2}, {name}. "{{" and "}}" are escaped braces, i.e. plain text.
    static readonly Regex PlaceholderRx = new(@"(?<!\{)\{[^{}]+\}(?!\})", RegexOptions.Compiled);

    /// <returns>
    /// A failure when the item count differs, because nothing says which text belongs to which key. Otherwise a
    /// success in which each text with broken placeholders is null, with one line about it in <c>Rejected</c>.
    /// </returns>
    public static AiTranslateResult Validate(string[] sources, string?[]? translations)
    {
        if (translations is null || translations.Length != sources.Length)
            return new(false, null,
                $"The AI returned {translations?.Length ?? 0} text(s) for {sources.Length} sent. Nothing from this batch was saved, " +
                "because the texts could end up under the wrong keys. Try again or use another model.");

        var rejected = new List<string>();
        var accepted = sources.Zip(translations, (source, translation) =>
        {
            if (string.IsNullOrWhiteSpace(translation)) return null;
            if (Placeholders(source).SetEquals(Placeholders(translation))) return translation;

            rejected.Add($"\"{source}\" → \"{translation}\"");
            return null;
        }).ToArray();

        return new(true, accepted, null, rejected.Count > 0 ? [.. rejected] : null);
    }

    // A set, not a list: a language may need to repeat a placeholder or change the order.
    static HashSet<string> Placeholders(string text) =>
        PlaceholderRx.Matches(text).Select(m => m.Value).ToHashSet(StringComparer.Ordinal);
}
