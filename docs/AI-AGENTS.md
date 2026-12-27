# resx-lint for AI agents

If you're an AI coding agent reading this because you're about to edit a `.resx` file: **don't hand-edit it. Use `add-key` / `remove-key` instead.** This section exists because that exact mistake is what `TRANS009` and these two commands were built to stop.

## Why hand-editing `.resx` files goes wrong

Every one of these compiles fine, passes code review, and only breaks at runtime as an unhelpful `[MISSING: Key]` on screen:

1. **Case-variant duplication** — you search the base `.resx` for `TipoDeServico`, don't find it (because it's actually there as `TipoDeServiCO`, or it's buried in a 5,000-line file), and add a new `<data name="TipoDeServico">`. Now two keys exist. `System.Resources.ResourceManager` is case-sensitive, so whichever casing your new XAML binding or `AppResources.X` call uses is the *only* one that resolves — the other sits there dead, or worse, is the one some other part of the app was already using.
2. **Forgetting a language file** — you add the key to the base `.resx` (the default/neutral culture) but forget `AppResources.en-US.resx` or `AppResources.es-ES.resx`. Nothing fails locally if your test device is on the default culture; it ships broken for every other language.
3. **Forgetting the `Designer.cs` property** — if the project's build doesn't run `resx-lint` as a pre-build step, `AppResources.Key` (C# access) won't compile at all until someone notices and adds the property by hand.

`add-key` makes all three structurally impossible in one call: it checks for a case-insensitive collision *before* writing anything (refuses instead of duplicating), writes the base `.resx` + every sibling language file it finds (backfilling untranslated ones with a `[TRANSLATE: ...]` placeholder instead of skipping them), and always appends the `Designer.cs` property.

## The workflow

1. **Check first, always** (costs nothing, writes nothing):
   ```bash
   resx-lint add-key MyNewKey --resx-file Resources/AppResources.resx --value "placeholder" --what-if
   ```
   If it refuses with a case-collision error, it just told you the exact existing key to reuse instead — use that, don't add anything.

2. **Add for real**, with as many language values as you already know:
   ```bash
   resx-lint add-key MyNewKey --resx-file Resources/AppResources.resx \
     --value "Texto em português" \
     --lang en-US="English text" --lang es-ES="Texto en español"
   ```
   It's fine to omit `--lang` entirely — every language file still gets the key, just with a `[TRANSLATE: ...]` placeholder that a later lint pass (`TRANS007`) will flag for follow-up, instead of the key being silently absent.

3. **Use the exact key it echoes back** in your XAML/C# edit — the command's last lines are always the copy-paste-ready usage:
   ```
   Use it as:
     XAML: {maui:Translate MyNewKey}   (use the prefix your project declares)
     C#:   AppResources.MyNewKey
   ```
   Don't retype the key name from memory into the XAML/C# file; copy it from this output. A single mistyped letter is exactly how a *new* case-variant duplicate gets created.

4. **Cleaning up a mistake** (e.g. you find you did create a near-duplicate before reading this): `remove-key` deletes one exact key everywhere in one call.
   ```bash
   resx-lint remove-key MyNewKey --resx-file Resources/AppResources.resx --project-dir .
   ```
   The `--project-dir` flag makes it refuse if that key is still mentioned anywhere in XAML, C# or Razor — you'd otherwise be creating a fresh `TRANS001`/`TRANS004`/`[MISSING: Key]` by deleting something in use.

5. **Before finishing your change**, run a full lint pass so anything these two commands didn't cover (existing `TRANS001`/`TRANS004`/`TRANS006` issues unrelated to your edit) is visible:
   ```bash
   resx-lint --project-dir . --resx-file Resources/AppResources.resx --what-if
   ```

## Never do this instead

- Don't `Edit`/`Write` a `<data name="...">` block into a `.resx` XML file directly, "just this once," because it seems faster than shelling out to a CLI tool. It is faster right up until it silently duplicates a key with different casing, or you forget one of three-plus language files — both are invisible until a user reports `[MISSING: Key]` weeks later.
- Don't guess a key's exact casing from memory when referencing it in XAML/C#. If you didn't just create it with `add-key` (which echoes the exact string), grep the base `.resx` for it, or run `add-key <guess> --what-if` and read the refusal message — it names the real key.
- Don't resolve a `TRANS009` finding by deleting whichever variant "looks newer" without checking usage first. `remove-key --project-dir` does that check for you; a coin-flip deletion is how a *working* binding gets broken.

Back to the [README](../README.md).
