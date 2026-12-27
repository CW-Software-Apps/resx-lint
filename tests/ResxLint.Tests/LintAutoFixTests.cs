namespace ResxLint.Tests;

/// <summary>Auto-fixes must never damage a .resx file or delete a key that is in use.</summary>
public class LintAutoFixTests
{
    [Fact]
    public void Orphan_key_with_xml_characters_keeps_the_base_file_valid()
    {
        using var project = new TempProject()
            .Resx(null, ("Ok", "Ok"))
            .Resx("en-US", ("Ok", "Ok"), ("Terms", "Terms & <b>Conditions</b>"));

        project.Lint();

        Assert.Equal("[TRANSLATE: Terms & <b>Conditions</b>]", project.Read(null)["Terms"]);
    }

    [Fact]
    public void Removing_a_duplicate_key_keeps_the_file_valid_and_the_first_value()
    {
        using var project = new TempProject().Write("AppResources.resx", """
            <?xml version="1.0" encoding="utf-8"?>
            <root>
              <data name="Ok" xml:space="preserve">
                <value>First</value>
              </data>
              <data name="Ok" xml:space="preserve">
                <value>Second</value>
                <comment>duplicate</comment>
              </data>
              <data name="Cancel" xml:space="preserve">
                <value>Cancel</value>
              </data>
            </root>
            """);

        project.Lint();

        var data = project.Read(null);
        Assert.Equal("First", data["Ok"]);
        Assert.Equal("Cancel", data["Cancel"]);
        Assert.Equal(2, data.Count);
    }

    [Theory]
    [InlineData("P.xaml", "<Label Text=\"{localization:Translate TypeB}\" />")]
    [InlineData("P.razor", "<p>@L[\"TypeB\"]</p>")]
    public void Case_duplicate_used_through_any_supported_syntax_is_never_deleted(string file, string content)
    {
        // "TypeB" is used only through a syntax the linter used to ignore, "Typeb" through the classic one.
        using var project = new TempProject()
            .Resx(null, ("TypeB", "B"), ("Typeb", "b"))
            .Write(file, content)
            .Write("A.cs", "class A { string x = AppResources.Typeb; }");

        project.Lint();

        Assert.Contains("TypeB", project.Read(null).Keys);
    }

    [Fact]
    public void Case_duplicate_mentioned_through_an_unknown_helper_is_kept()
    {
        using var project = new TempProject().Resx(null, ("TypeB", "B"), ("Typeb", "b"))
            .Write("A.cs", "class A { string x = AppResources.Typeb + helper.Get(\"TypeB\"); }");

        project.Lint();

        Assert.Equal(2, project.Read(null).Count);
    }

    [Fact]
    public void Case_duplicate_is_removed_only_from_its_own_resx_family()
    {
        using var project = new TempProject()
            .Resx(null, ("TypeB", "B"), ("Typeb", "b"))
            .Resx("en-US", ("TypeB", "B"), ("Typeb", "b"))
            .Write("Core.resx", "<root><data name=\"TypeB\"><value>core</value></data></root>")
            .Write("A.cs", "class A { string x = AppResources.Typeb; }");

        project.Lint();

        Assert.Equal(["Typeb"], project.Read(null).Keys);
        Assert.Equal(["Typeb"], project.Read("en-US").Keys);
        Assert.Contains("TypeB", File.ReadAllText(Path.Combine(project.Dir, "Core.resx")));
    }

    [Theory]
    [InlineData("\n", false)]
    [InlineData("\r\n", true)]
    public void Fixes_change_only_the_affected_entries(string newLine, bool bom)
    {
        const string start = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- <data name=\"Ok\"><value>old</value></data> -->\n<root>\n" +
                             "  <data name=\"Ok\">\n    <value>two\nlines é</value>\n  </data>\n";
        const string duplicate = "  <data name=\"Ok\"><value>again</value></data>\n";
        const string added = "  <data name=\"New\" xml:space=\"preserve\">\n    <value>[TRANSLATE: x]</value>\n  </data>\n";
        using var project = new TempProject().Resx("en-US", ("Ok", "Ok"), ("New", "x"));
        var encoding = new System.Text.UTF8Encoding(bom);
        File.WriteAllText(project.BaseResx, (start + duplicate + "</root>\n").Replace("\n", newLine), encoding);

        project.Lint();

        var expected = encoding.GetPreamble().Concat(encoding.GetBytes((start + added + "</root>\n").Replace("\n", newLine)));
        Assert.Equal(expected, File.ReadAllBytes(project.BaseResx));
    }

    [Fact]
    public void What_if_writes_nothing()
    {
        using var project = new TempProject()
            .Resx(null, ("Ok", "Ok"))
            .Resx("en-US", ("Ok", "Ok"), ("Extra", "Extra"));
        var before = File.ReadAllBytes(project.BaseResx);

        project.Lint(whatIf: true);

        Assert.Equal(before, File.ReadAllBytes(project.BaseResx));
    }
}
