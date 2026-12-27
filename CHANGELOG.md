# Changelog

All notable changes to resx-lint. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Internal
- Releases use NuGet Trusted Publishing instead of a stored API key, which had expired, and can be started again by hand. `publish.yml`

## [2.5.0] - 2026-12-27

### Added
- `TRANS010` (warning): a key read through a string localizer, such as `L["Key"]`, is missing from the base `.resx`, so users would see the key itself. **It counts for `--fail-on-warnings`**, so a build using that option may start to fail. `KeyUsageScanner.cs` (617c3dc)
- Razor files (`.razor`, `.cshtml`) are checked, along with `{x:Static prefix:Class.Key}` and `{prefix:Translate Key}` with any prefix. Before, only `maui:` and `localize:` were read. `KeyUsageScanner.cs` (617c3dc)
- Resource classes with names other than `AppResources` are recognized in C#. `KeyUsageScanner.cs` (617c3dc)
- The editor says which AI translations were rejected and why. `TranslationValidator.cs` (617c3dc)
- MIT `LICENSE` file. The README already said MIT, but the text was missing.
- **Add language** in the web editor: creates the `.resx` file and translates it, showing 10 texts before the rest. `LanguageFileService.cs`, `screens/language.js`
- **Review** screen: machine translations wait there until somebody approves, edits or rejects them, with the mouse or `A` `E` `R` `S`. `screens/review.js`
- The editor shows where the code uses each key, warns about lost placeholders before saving, creates the key an error reports, and undoes a save, a translation or a review. `EditorEndpoints.cs`, `screens/texts.js`, `tasks.js`
- Folder picker for adding a project, instead of typing its path. `FolderBrowser.cs`

### Changed
- **The web editor has a new interface.** Projects opens with the progress of each language and one button for the next step; a project has three screens: Texts, Review and Check. Lists draw only the visible rows, so thousands of keys stay fast. Saved projects and settings are kept. `wwwroot/`
- The interface follows the light or dark theme of the system until you choose one. `css/tokens.css`
- Shortcuts for changing screen are now `Alt+1/2/3`, because browsers use `Ctrl+1/2/3` for their tabs. `main.js`
- Check groups problems by cause and explains the effect of each on the app. `screens/check.js`
- **Run Audit** in the web editor only reports. It used to apply the automatic fixes without asking; they now happen only through the auto-fix preview. `index.html` (617c3dc)
- `TRANS009` removes the unused variant only from its own group of `.resx` files, and only if nothing in the source mentions it. Otherwise it is a warning. `LintService.cs` (617c3dc)
- `remove-key --project-dir` also looks for the key in Razor files and in any string literal before deleting it. `RemoveKeyService.cs` (617c3dc)
- The update dialog opens by itself only when there is a new version. `index.html` (617c3dc)
- Claude's default model ID is now the documented `claude-sonnet-4-6`. `providers.json` (617c3dc)

### Fixed
- Saving in the editor changed the formatting of the whole `.resx`; now only the edited entries change. `ResxWriter.SetEntries`
- `add-key` could add a key to the base file and then stop at a language file with broken XML. All files are now read before the first change. `AddKeyService.cs`
- Two saves at the same moment in the editor could erase one another. `ResxWriter.Gate`
- Importing an Excel file erased the translations whose cells were blank. Blank cells are now skipped. `TranslationExportService.cs`
- Typing a translation with a filter on, such as *Missing*, lost the focus after the first letter. `index.html` (617c3dc)
- Automatic fixes keep the line endings, encoding and formatting of the `.resx`, escape special characters, and never write invalid XML. `ResxWriter.cs` (617c3dc)
- An AI answer with a different number of texts could shift every translation to the wrong key; the batch is now discarded. Texts with lost or changed placeholders (`{0}`, `{name}`) are discarded too. `TranslationValidator.cs` (617c3dc)
- Keys in comments, namespaces and `using` lines are no longer reported as missing. `KeyUsageScanner.cs` (617c3dc)
- A malformed `.resx` elsewhere in the project no longer stops the check. `LintService.cs` (617c3dc)
- The audit's "Open in Translate" button, group titles and language tags. `index.html` (617c3dc)

### Security
- The local server rejects API calls that do not come from its own page. Before, any website open in the browser could call it and change files. `LocalRequestGuard.cs` (617c3dc)

### Docs
- README rewritten and checked against the tool, with new images made from a fictional project (`docs/demo/TrailNotes`) by `tools/readme-images`.
- The guide for coding agents moved to `docs/AI-AGENTS.md`.

### Internal
- First automated tests: xUnit tests that run the real engine on temporary projects. They run in CI and before each NuGet publish. (617c3dc)
- CI now runs on `master`, the repository's default branch. `ci.yml` (617c3dc)

## [2.4.57] - 2026-09-21

### Added
- `add-key` and `remove-key`: change the base `.resx`, every language file and `Designer.cs` in one call. `AddKeyService.cs`, `RemoveKeyService.cs` (eb1f69f)
- `TRANS009`: detects keys that differ only in casing. `LintService.cs` (eb1f69f)

### Docs
- Buy Me a Coffee link, added after the release. (2940933, 1820486)

## [2.4.45 to 2.4.56] - 2026-07-23

### Added
- Missing counts and filter counts update while you type, and missing cells have a red border. `index.html` (0ab762d, 5be30f9, d9a2422)
- Language flags in the audit report. `index.html` (4eee76c)

### Fixed
- An empty value counts as a missing translation, and the base counts as a language. `LintService.cs` (44a8f3e)
- "Open in Translate" loads the right `.resx`. (4eee76c)
- Discarding edits hides the pending-changes bar. (39528b4)

### Docs
- README rewritten, with screenshots. (3f31c2c, e3a2fd3)

## [2.4.44] - 2026-07-23

### Removed
- `TRANS008` ("identical to base"): it mostly flagged correct translations, since related languages share many words. (f128db6)

## [2.4.22 to 2.4.43] - 2026-07-23

### Added
- Editable base language and an add-term button in the matrix. (374911b)
- Discard Changes button and a warning bar for unsaved edits. (ac09c51, 2d81f05)
- Project icons in the project selector. (b291a6e)

### Changed
- The project selector moved into the Audit and Matrix views. (f5abaa2, b15f2b3)
- Matrix filters are grouped and color-coded. (e4b2e33)

### Fixed
- Matrix status colors and column widths. (23745ae)
- CSS syntax error in the layout and header rules. (0330e99)

## [2.4.0 to 2.4.21] - 2026-07-22

### Added
- AI providers and models are read from a remote `providers.json`, so they can change without a release. (24933e4)
- Locale flags, configurable default language and a searchable language picker. (e7fa0d5, 9a5cce3)
- Sound effects in the editor. (47f40e5)

### Changed
- Default port is 7950. (337a5fa)
- Accessibility: ARIA attributes and accessible filter buttons. (394da0a)

### Fixed
- Crashes when scanning folders without permission. (51fa58c, df8a9c2)
- The tool restarts correctly after updating itself, and retries when the port is busy. (19f10c6, 5093cb0)
- Rescan of projects and simultaneous scans. (ad95ffb, 9ed5497)

## [2.3.0] - 2026-07-22

### Added
- Saved projects list. (cdbc916)

## [2.2.0 to 2.2.3] - 2026-07-22

### Added
- Native folder picker and recent history. (d54c54d)
- Updating from the web page, with a detached updater script. (482209d)

### Fixed
- The auto-fix preview no longer writes files. (142bda2)
- Error 500 when the project folder is `.`. (4d679bb)

## [2.1.0 to 2.1.1] - 2026-07-22

### Added
- Scan of several projects at once, project cards and language flags. (80464f7)
- Update dialog with a live log. (3d08d78)

## [2.0.0] - 2026-07-22

### Added
- Web editor (`--serve`) with translation matrix, live audit progress and AI translation. (52c4366)
- Update check and `--auto-update`. (e26b13e, 8526c25)

## [1.0.0 to 1.0.3] - 2026-05-21

### Added
- First release: checks `.resx` keys against XAML and C#. (086f031)

### Fixed
- README images on NuGet, and all messages in English. (7e11484, f551cb2)
