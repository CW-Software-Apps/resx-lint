using ResxLint.Models;
using ResxLint.Services;

namespace ResxLint.Tests;

/// <summary>A key that does not exist must be reported whatever syntax the project uses to reach it.</summary>
public class LintUsageTests
{
    [Theory]
    [InlineData("{maui:Translate Nope}")]
    [InlineData("{localize:Translate Nope}")]
    [InlineData("{localization:Translate Nope}")]
    [InlineData("{loc:Translate Text=Nope}")]
    [InlineData("{loc:Translate Nope, StringFormat='{0}:'}")]
    [InlineData("{x:Static res:Localization.Nope}")]
    public void Unknown_key_in_xaml_is_fatal(string markup)
    {
        using var project = WithDesigner().Write("P.xaml", $"<Label Text=\"{markup}\" />");

        var issue = Assert.Single(project.Lint(whatIf: true).Issues, i => i.Severity == "fatal");

        Assert.Equal(("TRANS001", "Nope", 1), (issue.Code, issue.Key, issue.Line));
    }

    [Fact]
    public void Unknown_property_on_a_generated_class_with_another_name_is_fatal()
    {
        using var project = WithDesigner().Write("A.cs", "class A { string x = Localization.Nope; }");

        var issue = Assert.Single(project.Lint(whatIf: true).Issues, i => i.Severity == "fatal");

        Assert.Equal(("TRANS004", "Nope"), (issue.Code, issue.Key));
    }

    [Theory]
    [InlineData("P.razor", "<p>@L[\"Nope.Title\"]</p>")]
    [InlineData("A.cs", "class A { string x => _localizer[\"Nope.Title\", 3]; }")]
    [InlineData("V.cshtml", "<p>@Localizer[\"Nope.Title\"]</p>")]
    public void Unknown_key_in_a_string_localizer_is_a_warning(string file, string content)
    {
        using var project = new TempProject("SharedResource").Resx(null, ("Ok", "Ok")).Write(file, content);

        var issue = Assert.Single(project.Lint(whatIf: true).Issues, i => i.Code == "TRANS010");

        Assert.Equal(("warning", "Nope.Title"), (issue.Severity, issue.Key));
    }

    [Theory]
    [InlineData("A.cs", "using My.Localization.Services;\nnamespace My.Localization.Views;\nclass A { }")]
    [InlineData("A.cs", "class A { } // Localization.Nope\n/// <summary>{maui:Translate Nope}, L[\"Nope\"]</summary>")]
    [InlineData("A.cs", "class A { object x = Localization.ResourceManager; string y = Localization.Find(1); }")]
    [InlineData("A.cs", "class A { object x = App.Core.Localization.CoreTexts.ResourceManager; }")]
    [InlineData("A.cs", "class A { object x = typeof(Localization.Localization); string y = App.Localization.Localization.Ok; }")]
    [InlineData("P.xaml", "<!-- {maui:Translate Nope} -->")]
    [InlineData("P.razor", "@* L[\"Nope\"] *@ @L[$\"Status.{x}\"]")]
    public void Namespaces_comments_and_dynamic_keys_are_not_reported(string file, string content)
    {
        using var project = WithDesigner().Write(file, content);

        Assert.Empty(project.Lint(whatIf: true).Issues);
    }

    [Fact]
    public void Framework_member_with_the_name_of_the_class_is_not_reported()
    {
        using var project = new TempProject("Resources").Resx(null, ("Ok", "Ok"))
            .Write("Resources.Designer.cs", "class Resources { public static string Ok => \"\"; }")
            .Write("Window.xaml.cs", "class W { object x = Resources.MergedDictionaries; }");

        Assert.DoesNotContain(project.Lint(whatIf: true).Issues, i => i.Severity == "fatal");
    }

    [Fact]
    public void Broken_unrelated_resx_does_not_stop_the_run()
    {
        using var project = WithDesigner().Write("Template.resx", "<root><<<<<<< HEAD")
            .Write("P.xaml", "<Label Text=\"{loc:Translate Unknown}\" />");

        Assert.Contains(project.Lint(whatIf: true).Issues, i => i.Key == "Unknown");
    }

    [Theory]
    [InlineData("A.cs", "class A { string x = _localizer.GetString(\"Ok\"); }")]
    [InlineData("A.cs", "class A { string x = _strings[\"Ok\"]; }")]
    [InlineData("P.razor", "@T[\"Ok\"]")]
    [InlineData("P.xaml", "<Label Text=\"{my:Localized 'Ok'}\" />")]
    public void Remove_key_refuses_when_the_key_is_mentioned_through_an_unknown_helper(string file, string content)
    {
        using var project = WithDesigner().Write(file, content);

        Assert.False(RemoveKeyService.Run(new RemoveKeyRequest(project.BaseResx, "Ok", project.Dir)).Success);
    }

    [Fact]
    public void Url_inside_a_string_does_not_hide_the_key_after_it()
    {
        using var project = WithDesigner()
            .Write("A.cs", "class A { string x = \"https://site\" + Localization.Nope; }");

        Assert.Contains(project.Lint(whatIf: true).Issues, i => i.Key == "Nope");
    }

    [Fact]
    public void Key_that_lives_in_another_resx_of_the_project_is_not_reported()
    {
        using var project = WithDesigner().Write("P.xaml", "<Label Text=\"{loc:Translate FromCore}\" />");
        File.Copy(project.BaseResx, Path.Combine(project.Dir, "Core.resx"));
        AddKeyService.Run(new AddKeyRequest(Path.Combine(project.Dir, "Core.resx"), "FromCore", "x", []));

        Assert.DoesNotContain(project.Lint(whatIf: true).Issues, i => i.Key == "FromCore" && i.Severity == "fatal");
    }

    [Fact]
    public void Remove_key_refuses_when_the_key_is_used_with_another_prefix()
    {
        using var project = WithDesigner().Write("P.xaml", "<Label Text=\"{localization:Translate Ok}\" />");

        var result = RemoveKeyService.Run(new RemoveKeyRequest(project.BaseResx, "Ok", project.Dir));

        Assert.False(result.Success);
        Assert.Contains("Ok", project.Read(null).Keys);
    }

    [Fact]
    public void Remove_key_refuses_a_key_used_with_its_full_namespace()
    {
        using var project = WithDesigner()
            .Write("A.cs", "class A { string x = App.Localization.Localization.Ok; }");

        Assert.False(RemoveKeyService.Run(new RemoveKeyRequest(project.BaseResx, "Ok", project.Dir)).Success);
    }

    // "Nope" has a property but no entry in the .resx: it compiles and fails only at runtime.
    static TempProject WithDesigner() => new TempProject("Localization")
        .Resx(null, ("Ok", "Ok"))
        .Write("Localization.Designer.cs", """
            namespace My.Resources {
                public class Localization {
                    public static string Ok {
                        get {
                            return ResourceManager.GetString("Ok", resourceCulture);
                        }
                    }

                    public static string Nope {
                        get {
                            return ResourceManager.GetString("Nope", resourceCulture);
                        }
                    }
                }
            }
            """);
}
