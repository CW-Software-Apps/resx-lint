using ResxLint.Services;

namespace ResxLint.Tests;

/// <summary>An AI answer is saved only when each text is known to belong to its key and keeps its placeholders.</summary>
public class TranslationValidatorTests
{
    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    public void Wrong_number_of_items_rejects_the_whole_batch(int returned)
    {
        var result = TranslationValidator.Validate(["One", "Two"], Enumerable.Repeat("x", returned).ToArray());

        Assert.False(result.Success);
        Assert.Null(result.Translations);
    }

    [Fact]
    public void Missing_answer_rejects_the_batch() =>
        Assert.False(TranslationValidator.Validate(["One"], null).Success);

    [Theory]
    [InlineData("{0} files", "arquivos")]
    [InlineData("{0:N2} kg", "{0} kg")]
    [InlineData("Hi {name}", "Oi {nome}")]
    [InlineData("Hi", "Oi {0}")]
    public void Broken_placeholder_rejects_only_that_text(string source, string translation)
    {
        var result = TranslationValidator.Validate([source, "Ok"], [translation, "Certo"]);

        Assert.True(result.Success);
        Assert.Equal(new string?[] { null, "Certo" }, result.Translations);
        Assert.Contains(source, Assert.Single(result.Rejected!));
    }

    [Theory]
    [InlineData("{0} of {1}", "{1}: {0}")]
    [InlineData("{0} files", "{0} arquivos ({0})")]
    [InlineData("Use {{braces}}", "Use {{chaves}}")]
    public void Reordered_repeated_or_escaped_placeholders_are_fine(string source, string translation)
    {
        var result = TranslationValidator.Validate([source], [translation]);

        Assert.Equal(new string?[] { translation }, result.Translations);
        Assert.Null(result.Rejected);
    }
}
