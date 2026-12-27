using ResxLint.Models;
using ResxLint.Services;

namespace ResxLint.Tests;

/// <summary>What the web editor asks from the server: saving, undoing, adding a language, usages and folders.</summary>
public class EditorServiceTests
{
    static void Save(TempProject p, string lang, params (string Key, string? Value)[] updates) =>
        LintService.SaveTranslation(new SaveTranslationRequest(p.BaseResx, lang, updates.ToDictionary(u => u.Key, u => u.Value)));

    [Fact]
    public void Saving_changes_only_the_edited_value()
    {
        using var p = new TempProject().Resx(null, ("A", "a"));
        // Tabs, CRLF and a comment are formatting that saving through an XML document would lose.
        var before = "<root>\r\n\t<!-- keep -->\r\n\t<data name=\"A\" xml:space=\"preserve\">\r\n\t\t<value>old</value>\r\n\t\t<comment>note</comment>\r\n\t</data>\r\n\t<data name=\"B\"><value>b</value></data>\r\n</root>";
        File.WriteAllText(p.ResxPath("pt-BR"), before);

        Save(p, "pt-BR", ("A", "Tom & <Jerry> $1"));

        Assert.Equal(before.Replace("old", "Tom &amp; &lt;Jerry&gt; $1"), File.ReadAllText(p.ResxPath("pt-BR")));
    }

    [Theory]
    [InlineData("<data name=\"A\"><value/></data>")]
    [InlineData("<data name=\"A\"></data>")]
    [InlineData("<data name=\"A\"/>")]
    public void Saving_fills_entries_that_have_no_value(string entry)
    {
        using var p = new TempProject().Resx(null, ("A", "a"));
        File.WriteAllText(p.ResxPath("pt-BR"), $"<root>{entry}</root>");

        Save(p, "pt-BR", ("A", "novo"));

        Assert.Equal("novo", p.Read("pt-BR")["A"]);
    }

    [Fact]
    public void Saving_null_removes_the_entry_so_that_undo_restores_the_file()
    {
        using var p = new TempProject().Resx(null, ("A", "a"), ("B", "b")).Resx("pt-BR", ("A", "á"));
        var before = File.ReadAllText(p.ResxPath("pt-BR"));

        Save(p, "pt-BR", ("B", "bê"));
        Assert.Equal("bê", p.Read("pt-BR")["B"]);
        Save(p, "pt-BR", ("B", null));

        Assert.Equal(before, File.ReadAllText(p.ResxPath("pt-BR")));
    }

    [Theory]
    [InlineData("fr-FR")]
    [InlineData("..\\..\\evil")]
    public void Saving_to_a_language_without_a_file_is_refused(string lang)
    {
        using var p = new TempProject().Resx(null, ("A", "a"));
        Assert.Throws<ArgumentException>(() => Save(p, lang, ("A", "x")));
    }

    [Fact]
    public void New_language_file_has_the_header_of_the_base_and_no_entries()
    {
        using var p = new TempProject();
        File.WriteAllText(p.BaseResx, "<root>\n  <resheader name=\"version\"><value>2.0</value></resheader>\n  <data name=\"A\"><value>a</value></data>\n</root>\n");

        var code = LanguageFileService.Create(p.BaseResx, "fr-fr");

        Assert.Equal("fr-FR", code);
        Assert.Equal("<root>\n  <resheader name=\"version\"><value>2.0</value></resheader>\n</root>\n", File.ReadAllText(p.ResxPath("fr-FR")));
        Assert.Equal("missing", LintService.LoadTranslationData(p.BaseResx).Keys[0].Translations["fr-FR"].Status);
    }

    [Theory]
    [InlineData("")]
    [InlineData("nope-nope-nope")]
    [InlineData("..\\pt")]
    [InlineData("pt-BR")] // already exists
    public void Invalid_or_existing_language_is_refused(string code)
    {
        using var p = new TempProject().Resx(null, ("A", "a")).Resx("pt-BR", ("A", "á"));
        Assert.ThrowsAny<ArgumentException>(() => LanguageFileService.Create(p.BaseResx, code));
        Assert.Equal("á", p.Read("pt-BR")["A"]);
    }

    [Fact]
    public void Usages_are_grouped_by_key_with_relative_paths()
    {
        using var p = new TempProject().Resx(null, ("Title", "t"), ("Unused", "u"))
            .Write("Home.xaml", "<Page>\n<Label Text=\"{maui:Translate Title}\"/>\n</Page>");

        var usages = KeyUsageScanner.UsagesByKey(p.Dir, p.BaseResx);

        var place = Assert.Single(usages["Title"]);
        Assert.Equal(("Home.xaml", 2), (place.File, place.Line));
        Assert.False(usages.ContainsKey("Unused"));
    }

    [Fact]
    public void Folder_list_marks_projects_and_hides_build_folders()
    {
        using var p = new TempProject();
        Directory.CreateDirectory(Path.Combine(p.Dir, "App"));
        Directory.CreateDirectory(Path.Combine(p.Dir, "Docs"));
        Directory.CreateDirectory(Path.Combine(p.Dir, "bin"));
        p.Write("App/App.csproj", "<Project/>");

        var list = FolderBrowser.List(p.Dir);

        Assert.Equal([("App", true), ("Docs", false)], list.Folders.Select(f => (f.Name, f.IsProject)));
        Assert.Equal(Path.GetDirectoryName(p.Dir), list.Parent);
        Assert.NotEmpty(FolderBrowser.List(null).Folders);
        Assert.Throws<DirectoryNotFoundException>(() => FolderBrowser.List(Path.Combine(p.Dir, "missing")));
    }

    [Fact]
    public void Importing_excel_skips_blank_cells()
    {
        using var p = new TempProject().Resx(null, ("A", "a"), ("B", "b")).Resx("pt-BR", ("A", "á"));
        var sheet = TranslationExportService.ExportToExcel(p.BaseResx); // B is blank for pt-BR in this file
        Save(p, "pt-BR", ("B", "bê")); // translated after the export

        TranslationExportService.ImportFromExcel(p.BaseResx, new MemoryStream(sheet));

        Assert.Equal("bê", p.Read("pt-BR")["B"]);
        Assert.Equal("á", p.Read("pt-BR")["A"]);
    }

    [Fact]
    public void Saves_at_the_same_time_do_not_erase_each_other()
    {
        using var p = new TempProject().Resx(null, ("A", "a")).Resx("pt-BR", ("A", "á"));

        Parallel.For(0, 40, i => Save(p, "pt-BR", ($"K{i}", $"v{i}")));

        Assert.Equal(41, p.Read("pt-BR").Count);
    }

    [Fact]
    public void Adding_a_key_changes_nothing_when_a_language_file_is_broken()
    {
        using var p = new TempProject().Resx(null, ("A", "a"));
        File.WriteAllText(p.ResxPath("pt-BR"), "<root><data name=\"A\">");
        var before = File.ReadAllText(p.BaseResx);

        Assert.Throws<System.Xml.XmlException>(() => AddKeyService.Run(new AddKeyRequest(p.BaseResx, "New", "x", [])));

        Assert.Equal(before, File.ReadAllText(p.BaseResx));
    }
}
