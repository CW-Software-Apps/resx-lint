using System.Security;
using System.Xml.Linq;
using ResxLint.Models;
using ResxLint.Services;

namespace ResxLint.Tests;

/// <summary>
/// A throwaway project folder for one test: writes .resx/.xaml/.cs/.razor files, runs the real lint
/// engine on them and deletes everything on dispose. Nothing is mocked, so a corrupted file shows up here.
/// </summary>
sealed class TempProject : IDisposable
{
    readonly string _className;

    /// <param name="className">Base name of the .resx, which is also the generated class name.</param>
    public TempProject(string className = "AppResources")
    {
        _className = className;
        Dir = Directory.CreateTempSubdirectory("resx-lint-tests-").FullName;
    }

    public string Dir { get; }
    public string BaseResx => ResxPath(null);

    public string ResxPath(string? lang) =>
        Path.Combine(Dir, lang is null ? $"{_className}.resx" : $"{_className}.{lang}.resx");

    public TempProject Resx(string? lang, params (string Key, string Value)[] entries)
    {
        var data = string.Concat(entries.Select(e =>
            $"  <data name=\"{SecurityElement.Escape(e.Key)}\" xml:space=\"preserve\">\n    <value>{SecurityElement.Escape(e.Value)}</value>\n  </data>\n"));
        File.WriteAllText(ResxPath(lang), $"<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<root>\n{data}</root>\n");
        return this;
    }

    public TempProject Write(string relativePath, string content)
    {
        File.WriteAllText(Path.Combine(Dir, relativePath), content);
        return this;
    }

    public LintResult Lint(bool whatIf = false) =>
        new LintService(new LintRequest(Dir, BaseResx, WhatIf: whatIf)).Run();

    /// <summary>Parses the file as XML, so the test fails if a fix left it malformed.</summary>
    public Dictionary<string, string> Read(string? lang) =>
        XDocument.Load(ResxPath(lang)).Root!.Elements("data")
            .ToDictionary(d => d.Attribute("name")!.Value, d => d.Element("value")!.Value);

    public void Dispose() => Directory.Delete(Dir, recursive: true);
}
