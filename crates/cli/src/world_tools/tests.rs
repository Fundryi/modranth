use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::PathBuf;

use flate2::Compression;
use flate2::write::GzEncoder;
use serde_json::{Value, json};
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

use super::*;

struct Instance(PathBuf);

impl Instance {
    fn new(name: &str) -> Self {
        let folder = format!("modranth-world-tools-{name}-{}", std::process::id());
        let root = std::env::temp_dir().join(folder);
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join(SAVES)).unwrap();
        Self(root)
    }

    fn write(&self, file: &str, bytes: &[u8]) {
        let path = self.0.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    fn ask(&self, question: Value) -> Value {
        let token = &"0".repeat(32);
        let mut unfinished = Some(Unfinished::begin(&self.0, token));
        let told = work(
            &self.0,
            &question,
            unfinished.as_mut(),
            &Progress::default(),
        );
        unfinished.unwrap().unwrap().tidy_up();
        told
    }

    fn import(&self, entries: &[(&str, &[u8])], place: Option<&str>) -> Value {
        let path = self.0.join("map.zip");
        let mut zip = ZipWriter::new(File::create(&path).unwrap());
        for (name, bytes) in entries {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        self.ask(json!({"do": "world-import", "file": path, "place": place}))
    }

    fn files(&self) -> BTreeMap<String, Vec<u8>> {
        let saves = self.0.join(SAVES);
        let mut files = BTreeMap::new();
        worlds::walk(saves.clone(), &Progress::default(), |entry, _| {
            let path = entry.path();
            let name = path.strip_prefix(&saves).unwrap().to_string_lossy();
            files.insert(name.replace('\\', "/"), fs::read(&path)?);
            Ok::<_, io::Error>(())
        })
        .unwrap();
        files
    }
}

impl Drop for Instance {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn tag(kind: u8, name: &str, payload: &[u8]) -> Vec<u8> {
    let length = u16::try_from(name.len()).unwrap().to_be_bytes();
    [&[kind][..], &length, name.as_bytes(), payload].concat()
}

fn text(text: &str) -> Vec<u8> {
    let length = u16::try_from(text.len()).unwrap().to_be_bytes();
    [&length[..], text.as_bytes()].concat()
}

fn compound(name: &str, tags: &[Vec<u8>]) -> Vec<u8> {
    tag(COMPOUND, name, &[tags.concat(), vec![0]].concat())
}

fn packed(bytes: &[u8]) -> Vec<u8> {
    let mut packed = GzEncoder::new(Vec::new(), Compression::default());
    packed.write_all(bytes).unwrap();
    packed.finish().unwrap()
}

fn level_with(name: &str, more: &[Vec<u8>]) -> Vec<u8> {
    let decoy = compound("Player", &[tag(TEXT, "LevelName", &text("Decoy"))]);
    let list = tag(
        9,
        "ServerBrands",
        &[&[TEXT, 0, 0, 0, 1][..], &text("fabric")].concat(),
    );
    let after = tag(3, "GameType", &[0, 0, 0, 1]);
    let tags = [decoy, list, tag(TEXT, "LevelName", &text(name)), after];
    let data = compound("Data", &[&tags[..], more].concat());
    compound("", &[data])
}

fn level(name: &str) -> Vec<u8> {
    packed(&level_with(name, &[]))
}

fn name_of(level: &[u8]) -> String {
    let level = worlds::read_level(level).unwrap();
    worlds::name_of_level(&level).unwrap()
}

#[test]
fn seeds_of_all_formats() {
    let of = Instance::new("seeds");
    let long = |name: &str, seed: i64| tag(LONG, name, &seed.to_be_bytes());
    let noise = compound("dimensions", &[long("seed", 5)]);
    let settings = compound(
        "WorldGenSettings",
        &[noise, long("seed", -4_172_144_997_902_289_642)],
    );
    of.write(
        "saves/old/level.dat",
        &packed(&level_with("old", &[long("RandomSeed", 12)])),
    );
    of.write(
        "saves/mid/level.dat",
        &packed(&level_with("mid", &[settings])),
    );
    of.write("saves/new/level.dat", &level("new"));
    let file = compound("", &[compound("data", &[long("seed", i64::MAX)])]);
    of.write(&format!("saves/new/{SETTINGS}"), &packed(&file));
    of.write("saves/none/level.dat", &level("none"));
    let told = of.ask(json!({"do": "world-info", "worlds": ["old", "mid", "new", "none"]}));
    let seed = |world: &str| told["worlds"][world]["seed"].clone();
    assert_eq!(seed("old"), "12");
    assert_eq!(seed("mid"), "-4172144997902289642");
    assert_eq!(seed("new"), i64::MAX.to_string());
    assert_eq!(seed("none"), Value::Null);
    assert!(told["worlds"]["old"]["size"].as_u64().unwrap() > 0);
}

#[test]
fn damaged_nbt_is_refused() {
    let whole = level_with("Meadow", &[]);
    for end in 0..whole.len() {
        let _ = find(&whole[..end], &LEVEL_NAME, TEXT);
    }
    let deep = [
        &[COMPOUND, 0, 0, 9, 0, 0][..],
        &[9, 0, 0, 0, 1].repeat(100_000),
    ]
    .concat();
    assert_eq!(find(&deep, &LEVEL_NAME, TEXT), None);
}

#[test]
fn copy_leaves_the_original_and_takes_a_free_name() {
    let of = Instance::new("copy");
    of.write("saves/Meadow/level.dat", &level("Meadow"));
    of.write("saves/Meadow/region/r.0.0.mca", &[7; 300_000]);
    of.write("saves/Meadow/session.lock", b"lock");
    of.write("saves/meadow (2)/keep.txt", b"not ours");
    of.write("backups/2026-12-31_23-59-59_Meadow (3).zip", b"");
    of.write("saves/other/level.dat", &level("Meadow (4)"));
    let before = of.files();
    let about = of.ask(json!({"do": "world-info", "copy": "Meadow"}));
    assert_eq!(about["name"], "Meadow (5)");
    let told = of.ask(json!({"do": "world-copy", "world": "Meadow"}));
    assert_eq!(told, json!({"world": "Meadow (5)", "name": "Meadow (5)"}));
    let mut after = of.files();
    let made = after.remove("Meadow (5)/level.dat").unwrap();
    assert_eq!(name_of(&made), "Meadow (5)");
    let region = after.remove("Meadow (5)/region/r.0.0.mca");
    assert_eq!(region.as_ref(), before.get("Meadow/region/r.0.0.mca"));
    assert_eq!(after, before);
}

#[cfg(windows)]
#[test]
fn an_open_world_is_not_copied() {
    let of = Instance::new("open");
    of.write("saves/Meadow/level.dat", &level("Meadow"));
    of.write("saves/Meadow/session.lock", b"");
    let lock = of.0.join("saves/Meadow/session.lock");
    let lock = File::options().write(true).open(lock).unwrap();
    lock.try_lock().unwrap();
    let told = of.ask(json!({"do": "world-copy", "world": "Meadow"}));
    assert_eq!(told["trouble"], "in-use");
    assert_eq!(fs::read_dir(of.0.join(SAVES)).unwrap().count(), 1);
}

#[test]
fn imports_only_what_belongs_in_a_world() {
    let of = Instance::new("import");
    let meadow = level("Meadow");
    let world: [(&str, &[u8]); 3] = [
        ("read me.txt", b"hello"),
        ("maps/Meadow/level.dat", &meadow),
        ("maps/Meadow/region/r.0.0.mca", b"blocks"),
    ];
    assert_eq!(of.import(&world, None)["world"], "Meadow");
    let first = of.files();
    assert_eq!(
        first.keys().collect::<Vec<_>>(),
        ["Meadow/level.dat", "Meadow/region/r.0.0.mca"]
    );
    assert_eq!(of.import(&world, None)["world"], "Meadow (2)");
    let second = of.files();
    assert_eq!(name_of(&second["Meadow (2)/level.dat"]), "Meadow (2)");
    assert!(
        first
            .iter()
            .all(|(name, bytes)| second.get(name) == Some(bytes))
    );

    let top: [(&str, &[u8]); 2] = [("level.dat", &meadow), ("backup/level.dat", &meadow)];
    assert_eq!(of.import(&top, None)["world"], "map (3)");

    let two: [(&str, &[u8]); 2] = [("a/level.dat", &meadow), ("b/level.dat", &meadow)];
    let told = of.import(&two, None);
    assert_eq!(
        told["worlds"][1],
        json!({"place": "b/", "folder": "b", "name": "Meadow"})
    );
    assert_eq!(of.import(&two, Some("b/"))["world"], "b (4)");

    let before = of.files();
    type Files<'a> = &'a [(&'a str, &'a [u8])];
    let refused: [(Files, &str); 5] = [
        (&[("a/b.txt", b"")], "no-world"),
        (&[("a/level.dat", b"bedrock")], "unreadable"),
        (&[("level.dat", &meadow), ("../evil.txt", b"")], "unsafe"),
        (&[("level.dat", &meadow), ("/evil.txt", b"")], "unsafe"),
        (&[("level.dat", &meadow), ("..\\evil.txt", b"")], "unsafe"),
    ];
    for (entries, trouble) in refused {
        assert_eq!(of.import(entries, None)["trouble"], trouble);
    }
    assert_eq!(of.files(), before);
    assert_eq!(fs::read_dir(of.0.join(SAVES)).unwrap().count(), 4);
}
