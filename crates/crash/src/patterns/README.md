# Adding a cause of a crash

Each file here is a list of causes. No Rust is needed: add an entry, run `cargo test -p modranth-crash`, and the test says when something in it does not fit.

```json
{
  "id": "missing-mod",
  "kind": "refused",
  "sure": "high",
  "find": ["Mod (?P<id>[^\\s]+) requires (?P<need>[^\\s]+) (?P<version>[^\\n]+)\\n[ \\t]*Currently, [^\\s]+ is not installed"],
  "what": "{mod} needs {need}[ ({version})], which is not installed.",
  "fix": "Install {need}."
}
```

| Field | Meaning |
|---|---|
| `id` | Short name of the cause. Entries with the same `id` and `kind` become one cause in the answer |
| `kind` | `refused`: the loader or Java says that the game does not start; it hides everything that follows from it. `failed`: something broke. `hint`: also seen in games that run, shown only when nothing else is found |
| `sure` | `high`, `medium` or `low` |
| `in` | Only in these files: `launcher`, `game`, `crash`, `java`. Left out: in all |
| `find` | One or more expressions ([syntax](https://docs.rs/regex/latest/regex/#syntax)). `^` is the start of a line. Colour codes are already removed |
| `what`, `fix` | What happened and what to do, one plain sentence each |

Two kinds of errors need no entry, `trace.rs` reads them. A mixin error that names its mod or its mixin file, also over several lines. And an error that only follows from an earlier one, such as `Could not initialize class`: never write an entry that blames the mod in its trace, that mod is where it broke, not why.

**Names in an expression**

| Name | Meaning |
|---|---|
| `mod`, `id`, `file` | The mod to blame, by name, id or file. The text uses `{mod}`: the name the player knows |
| `mod2`, `id2`, `file2` | A second mod, in the text `{mod2}` |
| `files` | Several files, one per line or with commas; in the text `{mod}` |
| `config` | A mixin file, leads to `{mod}` when nothing else does |
| `class` | A Java class, leads to `{mod2}` when a mod owns it |
| `need`, `need_name`, `version` | What is missing or has the wrong version: id, readable name, wanted version |
| `needs` | Several of them: `a@[1.0,), b` |
| `classfile` | The class file version of Java, in the text `{java_needed}` |
| any other | Can be used in the text as it is |

The texts also know `{minecraft}`, `{loader}`, `{loader_version}`, `{memory}` and `{java}` of the instance. A part in `[ ]` disappears when a name in it has no value; `[a|b]` takes the first part that is complete.

When two entries match at the same line, the one that comes first wins, so the special case stands before the general one. The order of the files is in `patterns.rs`.
