![resx-lint: find missing translations before your users do](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/banner.png)

# 🌍 resx-lint

**Find missing translations before your users do.**

resx-lint checks that every key your .NET app uses exists in its `.resx` files, in every language. It runs in the terminal, in CI and as a build step, and has a local web editor with AI translation.

[NuGet](https://www.nuget.org/packages/ResxLint) · [Changelog](https://github.com/CW-Software-Apps/resx-lint/blob/master/CHANGELOG.md) · [For AI agents](https://github.com/CW-Software-Apps/resx-lint/blob/master/docs/AI-AGENTS.md) · [Report a problem](https://github.com/CW-Software-Apps/resx-lint/issues)

[![NuGet](https://img.shields.io/nuget/v/ResxLint?color=0891b2&label=nuget)](https://www.nuget.org/packages/ResxLint)
[![Downloads](https://img.shields.io/nuget/dt/ResxLint?color=0891b2&label=downloads)](https://www.nuget.org/packages/ResxLint)
[![CI](https://img.shields.io/github/actions/workflow/status/CW-Software-Apps/resx-lint/ci.yml?branch=master&label=CI)](https://github.com/CW-Software-Apps/resx-lint/actions/workflows/ci.yml)
[![.NET 10](https://img.shields.io/badge/.NET-10-512bd4)](https://dotnet.microsoft.com/download/dotnet/10.0)
[![MIT License](https://img.shields.io/badge/license-MIT-green)](https://github.com/CW-Software-Apps/resx-lint/blob/master/LICENSE)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=flat&logo=buymeacoffee&logoColor=000000)](https://buymeacoffee.com/wagenheimer)

## Quick start

```bash
dotnet tool install --global ResxLint

# Report problems without changing any file
resx-lint --project-dir . --resx-file Resources/AppResources.resx --what-if

# Open the web editor at http://localhost:7950
resx-lint --serve
```

> **Without `--what-if`, the command line also applies its automatic fixes** (marked 🔧 [below](#diagnostic-codes)) to your `.resx` and `Designer.cs` files. Commit first, or preview with `--what-if`.

This is the output for the [demo project](https://github.com/CW-Software-Apps/resx-lint/tree/master/docs/demo/TrailNotes), shortened:

```text
Resources\AppResources.de-DE.resx : warning TRANS006 : Key 'TrailHard' missing translation in [de-DE].
Views\HomePage.xaml(7) : error TRANS001 : Translation key 'TrailDificulty' not found in base .resx.
  Similar keys: TrailDifficulty, TrailDistance, TrailElevation

  Keys in base       : 25
  Languages          : 4  (AppResources, de-DE, es-ES, pt-BR)
  Warnings           : 9
  Fatal errors       : 2
```

## In motion

Translate everything that is missing, then approve it text by text with the keyboard:

![Translating nine missing texts with AI and approving each one](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/translate-and-review.gif)

## Screenshots

| Texts: one key in every language | Check: what is wrong, and where |
|---|---|
| [![Texts screen with the missing translations of a key](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/texts-dark.jpg)](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/texts-dark.jpg) | [![Check screen with two errors and nine warnings, grouped by cause](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/check-light.jpg)](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/check-light.jpg) |
| **Add a language: see a sample before translating the rest** | **Review: approve, edit or reject what the AI wrote** |
| [![Ten sample translations into Italian](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/language-dark.jpg)](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/language-dark.jpg) | [![Review screen with a German translation and its base text](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/review-light.jpg)](https://raw.githubusercontent.com/CW-Software-Apps/resx-lint/master/docs/images/review-light.jpg) |

The interface has a light and a dark theme. These images come from the real tool running on a fictional project; see [how to regenerate them](#development).

## Features

**Command line**
- 9 diagnostic codes for missing, duplicate, orphaned, untranslated and case-only duplicate keys
- Errors in MSBuild format (`file(line): error TRANS001: ...`), so Visual Studio and Rider link to the line
- Suggestions for mistyped keys
- `add-key` and `remove-key` change the base file, every language file and `Designer.cs` in one call
- `--what-if` on all of these commands

**Web editor**
- One key in every language with the places that use it, or a table with everything; both stay fast with thousands of keys
- **Add language** creates the `.resx` file and can translate it: you see 10 texts before the rest
- AI translation of missing texts with 10 built-in providers or any OpenAI-compatible endpoint
- Machine translations wait in **Review**, where the keyboard approves, edits or rejects each one
- Warns when a translation lost a placeholder such as `{0}`, before saving
- Undo after saving, translating or reviewing
- Creates a missing key from the error that reports it
- Excel export and import
- Auto-fix with a preview before anything is written
- Runs only on your computer and accepts requests only from its own page

**AI translation safety**
- A batch is discarded if the AI returns a different number of texts than it was sent
- A text is discarded if a placeholder such as `{0}` or `{name}` was lost, added or renamed

## What counts as a key in use

| Where | Recognized |
|---|---|
| XAML | `{prefix:Translate Key}` with **any** prefix (`maui`, `localize`, `localization`, `loc`...), `Text=Key`, `Key=Key`, and `{x:Static prefix:Class.Key}` |
| C# | `Class.Key`, where `Class` is the name of your `.resx` file; `L["Key"]`, `Loc["Key"]`, `localizer["Key"]`, `resourceManager["Key"]` |
| Razor (`.razor`, `.cshtml`) | The same as C# |

Things to know:
- Keys built at runtime, such as `L[$"Status.{x}"]`, cannot be checked and are ignored. So is anything inside comments.
- For a class not named `AppResources`, `TRANS004` is reported when `Designer.cs` still has the property but the `.resx` lost the key. If the property is gone too, the compiler already reports it.
- A key found in another `.resx` of the project is not reported as missing in XAML or in a localizer.
- Before **deleting** a key, the check is much broader: any string literal equal to the key counts as a use.

## Installation

Requires the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) or later.

```bash
# For you, on this computer
dotnet tool install --global ResxLint

# For a team: the version is recorded in the repository
dotnet new tool-manifest
dotnet tool install ResxLint
```

With the second option, everyone else runs `dotnet tool restore`, and the command becomes `dotnet resx-lint`.

To update: `dotnet tool update --global ResxLint`. `resx-lint --check-update` tells you if there is a new version.

## Command reference

### Check a project

```bash
resx-lint --project-dir <dir> --resx-file <path> [options]
```

| Option | Description |
|---|---|
| `--project-dir <dir>` | Project root, where the `.xaml`, `.cs` and `.razor` files are |
| `--resx-file <path>` | The base `.resx` file, without a language code |
| `--what-if` | Report only; write nothing |
| `--fail-on-warnings` | Exit with an error if there is any warning |
| `--quiet` | Hide informational messages |

Run `resx-lint` with no arguments to get a short menu. After 3 seconds it checks the first `.resx` it finds in the current folder, applying automatic fixes.

### Web editor

```bash
resx-lint --serve [--port 7950] [--no-open]
```

| Shortcut | Action |
|---|---|
| `Ctrl+S` | Save |
| `Ctrl+F` | Search |
| `Ctrl+Enter` | Save and go to the next text; in Review, approve |
| `Alt+↑` / `Alt+↓` | Previous / next text |
| `Alt+1` / `Alt+2` / `Alt+3` | Texts / Review / Check |
| `A` / `E` / `R` / `S` in Review | Approve / edit / reject / skip |

The list of texts waiting for review is kept in your browser, not in the `.resx` files. Another computer or browser does not see it.

### Add a key

```bash
resx-lint add-key TipoDeServico --resx-file Resources/AppResources.resx \
  --value "Tipo de Serviço" --lang en-US="Service Type" --lang es-ES="Tipo de Servicio"
```

| Option | Description |
|---|---|
| `--value "<text>"` | Text in the base language |
| `--lang <code>="<text>"` | Text in one language; repeat it for each. Languages you leave out get a `[TRANSLATE: ...]` placeholder |
| `--update` | Allow changing a key that already exists |
| `--what-if` | Preview only |

It refuses a key that already exists with different casing, because `ResourceManager` treats `TipoDeServico` and `TipoDeServiCO` as two different keys.

### Remove a key

```bash
resx-lint remove-key TipoDeServico --resx-file Resources/AppResources.resx --project-dir .
```

| Option | Description |
|---|---|
| `--project-dir <dir>` | Refuse if the key is still mentioned in the source. **Without it, usage is not checked** |
| `--force` | Remove it even if it is mentioned |
| `--what-if` | Preview only |

## Diagnostic codes

| Code | Severity | Meaning |
|---|---|---|
| `TRANS001` | ❌ Fatal | Key used in XAML is not in the base `.resx` |
| `TRANS002` | 🔧 Fixed automatically | Key repeated in a `.resx`. The first one is kept |
| `TRANS003` | 🔧 Fixed automatically | Key has no property in `Designer.cs`. It is added |
| `TRANS004` | ❌ Fatal | `Class.Key` used in C# is not in the base `.resx` |
| `TRANS005` | 🔧 Fixed automatically | Key is in a language file but not in the base. It is added as a `[TRANSLATE: ...]` placeholder |
| `TRANS006` | ⚠️ Warning | Translation missing or empty in a language |
| `TRANS007` | ⚠️ Warning | Base text is empty or still a placeholder |
| `TRANS009` | 🔧 / ⚠️ / ❌ | Two keys differ only in casing. If only one is used, the other is removed. If neither is used, or the other one may be, it is a warning. If both are used, it is fatal |
| `TRANS010` | ⚠️ Warning | Key used through a localizer (`L["Key"]`) is not in the base `.resx`; the user would see the key itself |

`TRANS008` was retired in 2.4.44.

| Exit code | Meaning |
|---|---|
| `0` | No fatal errors and nothing changed |
| `1` | Automatic fixes were written; build again |
| `2` | Invalid arguments, or `add-key`/`remove-key` refused |
| `3` | Fatal errors, or any warning with `--fail-on-warnings` |

## Build and CI

Check translations on every build by adding this to your `.csproj`:

```xml
<Target Name="ValidateTranslationKeys" BeforeTargets="BeforeBuild">

  <!-- Friendly error if resx-lint is not installed -->
  <Exec Command="resx-lint --help"
        ConsoleToMSBuild="true"
        IgnoreExitCode="true"
        StandardOutputImportance="low"
        StandardErrorImportance="low">
    <Output TaskParameter="ExitCode" PropertyName="_ResxLintExitCode" />
  </Exec>
  <Error
    Condition="'$(_ResxLintExitCode)' == '9009' OR '$(_ResxLintExitCode)' == '127'"
    Text="resx-lint is not installed. Run: dotnet tool install --global ResxLint   |   Docs: https://github.com/CW-Software-Apps/resx-lint" />

  <!-- Run validation -->
  <Exec
    Command="resx-lint --project-dir &quot;$(MSBuildProjectDirectory)&quot; --resx-file &quot;$(MSBuildProjectDirectory)/Resources/AppResources.resx&quot;"
    ConsoleToMSBuild="true"
    IgnoreExitCode="false" />

</Target>
```

> **Linux / CI / Docker:** Always use **forward slashes** in the `--resx-file` path. `$(MSBuildProjectDirectory)/Resources/AppResources.resx` works on both Windows and Linux.

If the tool is not installed, the build stops with a clear message instead of the cryptic `exited with code 9009`.

For strict mode, add `--fail-on-warnings` to the `Exec` command.

GitHub Actions:

```yaml
- run: dotnet tool install --global ResxLint
- run: resx-lint --project-dir . --resx-file Resources/AppResources.resx --what-if --fail-on-warnings
```

Docker:

```dockerfile
RUN dotnet tool install --global ResxLint
ENV PATH="${PATH}:/root/.dotnet/tools"
COPY . /src
RUN resx-lint --project-dir /src/MyApp --resx-file /src/MyApp/Resources/AppResources.resx --what-if
```

## AI providers

OpenAI, Google Gemini, Anthropic Claude, DeepSeek, OpenRouter, Groq, Together AI, Mistral AI, Perplexity and xAI, plus a custom OpenAI-compatible endpoint. The list and default models come from [`providers.json`](https://github.com/CW-Software-Apps/resx-lint/blob/master/providers.json).

- The texts being translated are sent to the provider you choose, using your own API key.
- The key stays in your browser: for the session, or permanently if you tick "Remember key".
- Review machine translations before you ship them.

## Development

One .NET project plus tests. The web page is plain HTML, CSS and JavaScript modules, with no front-end build.

```text
src/ResxLint/            CLI, lint engine (Services/), web server (Web/) and page (wwwroot/)
tests/ResxLint.Tests/    xUnit tests that run the real engine on temporary projects
docs/                    AI agent guide, images and the demo project
tools/readme-images/     Script that generates the images in this README
```

```bash
dotnet test tests/ResxLint.Tests
dotnet run --project src/ResxLint -- --serve
```

To regenerate the images (needs Node.js, Google Chrome and ffmpeg):

```bash
dotnet run --project src/ResxLint -- --serve --port 7990 --no-open
cd tools/readme-images && npm install && npm run capture
```

Pushing a `v*` tag runs the tests and publishes to NuGet.

| Document | About |
|---|---|
| [CHANGELOG.md](https://github.com/CW-Software-Apps/resx-lint/blob/master/CHANGELOG.md) | What changed in each version |
| [docs/AI-AGENTS.md](https://github.com/CW-Software-Apps/resx-lint/blob/master/docs/AI-AGENTS.md) | Rules for coding agents that edit `.resx` files |
| [CLAUDE.md](https://github.com/CW-Software-Apps/resx-lint/blob/master/CLAUDE.md) | Architecture and conventions |
| [DESIGN.md](https://github.com/CW-Software-Apps/resx-lint/blob/master/DESIGN.md) | Colors, type and spacing of the interface |

### Known limits

- Unity and JSON localization files are not supported.
- The editor adds keys and languages, but does not remove them. To remove a key, use `resx-lint remove-key`.

## Versions

| | Version |
|---|---|
| NuGet | ![NuGet version](https://img.shields.io/nuget/v/ResxLint?label=&color=0891b2) |
| Repository | See *Unreleased* in the [changelog](https://github.com/CW-Software-Apps/resx-lint/blob/master/CHANGELOG.md) for what comes next |

## Credits

Made by [CW Software](https://github.com/CW-Software-Apps). Uses [ClosedXML](https://github.com/ClosedXML/ClosedXML) for Excel files and [SignalR](https://github.com/dotnet/aspnetcore) for live progress, both MIT.

## License

[MIT](https://github.com/CW-Software-Apps/resx-lint/blob/master/LICENSE) © CW Software
