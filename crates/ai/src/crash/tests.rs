use std::fs;
use std::path::Path;

use super::*;

const FABRIC_START: &str = "# Minecraft launcher log started at 2026-12-26 20:00:00
# Instance: Test

[20:00:01] [main] [FabricLoader/GameProvider/INFO]: Loading Minecraft 1.21.1 with Fabric Loader 0.16.10
";
const FABRIC_MISSING: &str = "[20:00:02] [main] [FabricLoader/ERROR]: Incompatible mods found!
net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!
More details:
\t - Mod 'Indium' (indium) 1.0.27 requires version 0.5.3 or later of mod 'Sodium' (sodium), but only the wrong version is present: 0.4.10!
\t - Mod 'Indium' (indium) 1.0.27 requires version 3.2.0 or later of fabric-renderer-api-v1, which is missing!
\tat net.fabricmc.loader.impl.FormattedException.ofLocalized(FormattedException.java:51) ~[fabric-loader-0.16.10.jar:?]
";

fn file(kind: Kind, name: &str, text: &str) -> LogFile {
    LogFile {
        kind,
        name: name.to_owned(),
        at: None,
        text: text.to_owned(),
        cut: false,
    }
}

fn launcher(text: &str, exit: &str) -> LogFile {
    file(
        Kind::Launcher,
        "launcher_log.txt",
        &format!("{FABRIC_START}{text}\n# Process exited with status: {exit}\n"),
    )
}

fn explained(files: Vec<LogFile>) -> Diagnosis {
    let mods = [
        ("Indium", "mods/indium-1.0.27.jar", "indium"),
        ("Sodium", "mods/sodium-fabric-0.4.10.jar", "sodium"),
        (
            "Lantern Tweaks",
            "mods/lanterntweaks-2.0.jar",
            "lantern-tweaks",
        ),
        ("Moss Library", "mods/moss_lib-fabric-1.4.jar", "moss-lib"),
    ]
    .map(|(name, file, slug)| Mod {
        name: name.to_owned(),
        file: file.to_owned(),
        slug: Some(slug.to_owned()),
        enabled: true,
        ..Mod::default()
    });
    explain(&Evidence {
        files,
        mods: mods.into(),
        ..Evidence::default()
    })
}

fn blamed(found: &Diagnosis) -> Vec<(&str, Vec<&str>)> {
    found
        .causes
        .iter()
        .map(|cause| {
            (
                cause.id.as_str(),
                cause
                    .mods
                    .iter()
                    .filter_map(|named| named.file.as_deref())
                    .collect(),
            )
        })
        .collect()
}

#[test]
fn a_loader_that_refuses_says_what_is_missing_and_an_old_report_says_nothing() {
    let old = file(
        Kind::Crash,
        "crash-2026-12-01_10.00.00-client.txt",
        "---- Minecraft Crash Report ----\nDescription: Manually triggered debug crash\n",
    );
    let found = explained(vec![launcher(FABRIC_MISSING, "exit code: 1"), old]);
    assert!(found.crashed);
    assert_eq!(
        blamed(&found),
        [
            ("missing-mod", vec!["mods/indium-1.0.27.jar"]),
            ("wrong-mod-version", vec!["mods/indium-1.0.27.jar"])
        ]
    );
    assert_eq!(found.causes[0].needs[0].name, "fabric-api");
    assert_eq!(found.causes[1].needs[0].name, "sodium");
    assert_eq!(
        found.causes[1].needs[0].version.as_deref(),
        Some("0.5.3 or later")
    );
    assert_eq!(found.causes[1].proof[0].line, 8);
}

#[test]
fn an_error_window_of_the_loader_counts_before_the_game_ends() {
    let open = file(
        Kind::Launcher,
        "launcher_log.txt",
        &format!("{FABRIC_START}{FABRIC_MISSING}"),
    );
    assert!(explained(vec![open]).crashed);
}

#[test]
fn a_game_that_runs_ended_well_or_was_stopped_did_not_crash() {
    let playing = "[20:01:00] [Render thread] [net.minecraft.class_310/ERROR]: java.lang.OutOfMemoryError: Java heap space\n".to_owned()
        + &"[20:09:00] [Render thread] [net.minecraft.class_310/INFO]: Saving worlds\n".repeat(31);
    let open = file(
        Kind::Launcher,
        "launcher_log.txt",
        &format!("{FABRIC_START}{playing}"),
    );
    assert!(!explained(vec![open]).crashed);
    for exit in [
        "exit code: 0",
        "exit status: 0",
        "exit code: 1",
        "signal: 9 (SIGKILL)",
    ] {
        let found = explained(vec![launcher(&playing, exit)]);
        assert!(!found.crashed && found.causes.is_empty(), "{exit}");
    }
    assert!(explained(vec![launcher(&playing, "exit code: 0xc0000005")]).crashed);
}

#[test]
fn a_crash_nobody_knows_has_no_cause() {
    let found = explained(vec![launcher(
        "[20:00:09] [main] [x/INFO]: Something new",
        "exit code: 3",
    )]);
    assert!(found.crashed && found.causes.is_empty());
}

#[test]
fn a_mixin_names_the_mod_that_changes_and_the_mod_that_was_there_first() {
    let clash = "[20:00:05] [main] [FabricLoader/Mixin/ERROR]: Mixin apply for mod lantern-tweaks failed lanterntweaks.mixins.json:LightMixin from mod lantern-tweaks -> net.minecraft.class_1297: InvalidInjectionException @At(\"INVOKE\") cannot inject into net/minecraft/class_1297::tick()V merged by net.example.mosslib.mixin.EntityMixin with priority 900
";
    let found = explained(vec![launcher(clash, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [(
            "mixin-failed",
            vec!["mods/lanterntweaks-2.0.jar", "mods/moss_lib-fabric-1.4.jar"]
        )]
    );
    let harmless = clash.replace("/ERROR]", "/WARN]");
    assert!(
        explained(vec![launcher(&harmless, "exit code: 3")])
            .causes
            .is_empty()
    );
}

#[test]
fn a_stack_trace_leads_to_the_mod_whose_code_ran() {
    let name = "crash-2026-12-26_20.05.00-client.txt";
    let report = |trace: &str| {
        let saved = format!(
            "[20:05:00] [main] [STDOUT/INFO]: #@!@# Game crashed! Crash report saved to: #@!@# /games/crash-reports/{name}"
        );
        let text = format!(
            "---- Minecraft Crash Report ----\nDescription: Unexpected error\n\n{trace}\n\nA detailed walkthrough of the error\n"
        );
        explained(vec![
            launcher(&saved, "exit code: 0xffffffff"),
            file(Kind::Crash, name, &text),
        ])
    };
    let handler = "java.lang.NullPointerException: x\n\tat net.minecraft.class_310.handler$zzb000$lantern-tweaks$onTick(class_310.java:9)";
    assert_eq!(
        blamed(&report(handler)),
        [("mod-crashed", vec!["mods/lanterntweaks-2.0.jar"])]
    );
    let lost = "java.lang.NoSuchMethodError: 'void net.example.mosslib.Moss.grow(int)'\n\tat net.example.lanterntweaks.Lantern.light(Lantern.java:4)";
    assert_eq!(
        blamed(&report(lost)),
        [(
            "mods-do-not-fit",
            vec!["mods/lanterntweaks-2.0.jar", "mods/moss_lib-fabric-1.4.jar"]
        )]
    );
    assert!(report("java.lang.ArithmeticException: / by zero\n\tat net.minecraft.class_757.method_3188(class_757.java:1)").causes.is_empty());
}

#[test]
fn neoforge_with_colours_and_a_java_report_are_read() {
    let colours = "[20:00:03] [main] [net.neoforged.fml.ModLoader/FATAL]: Error during pre-loading phase
net.neoforged.fml.ModLoadingException: Mod \u{a7}elantern-tweaks\u{a7}r requires \u{a7}6testb\u{a7}r \u{a7}o1.0 or above\u{a7}r
\u{a7}7Currently, \u{a7}6testb\u{a7}r\u{a7}7 is \u{a7}o\u{a7}nnot installed\u{a7}r
";
    let found = explained(vec![launcher(colours, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [("missing-mod", vec!["mods/lanterntweaks-2.0.jar"])]
    );
    assert_eq!(
        found.causes[0].needs[0].version.as_deref(),
        Some("1.0 or above")
    );

    let java = "# A fatal error has been detected by the Java Runtime Environment:\n#\n# Problematic frame:\n# C  [nvoglv64.dll+0x123456]\n";
    let found = explained(vec![
        launcher(
            "# An error report file with more information is saved as:\n# C:\\games\\hs_err_pid42.log",
            "exit code: 1",
        ),
        file(Kind::Java, "hs_err_pid42.log", java),
    ]);
    assert_eq!(found.causes[0].id, "graphics-driver");
}

#[test]
fn a_refusal_in_another_language_and_an_id_that_is_only_the_end_of_the_slug_are_understood() {
    let german = "[20:00:02] [main] [FabricLoader/Resolution/INFO]: Immediate reason: [HARD_DEP_NO_CANDIDATE tweaks 2.0 {depends glowlib @ [>=3.1]}, ROOT_FORCELOAD_SINGLE tweaks 2.0]
[20:00:02] [main] [FabricLoader/ERROR]: Inkompatible Mods gefunden!
\t - Mod 'Moss Library' (moss_lib) 1.4 ben\u{f6}tigt Version 1.20 von 'Minecraft' (minecraft), aber nur die falsche Version ist vorhanden: 1.21.1!
";
    let found = explained(vec![launcher(german, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [
            ("wrong-minecraft", vec!["mods/moss_lib-fabric-1.4.jar"]),
            ("missing-or-wrong-mod", vec!["mods/lanterntweaks-2.0.jar"])
        ]
    );
    assert_eq!(found.causes[1].needs[0].name, "glowlib");
}

#[test]
#[ignore = "reads the folder of logs named in MODRANTH_CRASH_LOGS and writes what it found beside them"]
fn measure() {
    let folder = std::env::var("MODRANTH_CRASH_LOGS").expect("MODRANTH_CRASH_LOGS");
    let mut out = String::new();
    let mut folders = vec![Path::new(&folder).to_path_buf()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).expect("folder").flatten() {
            let path = entry.path();
            if path.is_dir() {
                folders.push(path);
                continue;
            }
            let end = path.extension().and_then(|end| end.to_str());
            if !matches!(end, Some("log" | "evidence")) {
                continue;
            }
            let text = String::from_utf8_lossy(&fs::read(&path).expect("log")).into_owned();
            let evidence = if end == Some("evidence") {
                serde_json::from_str(&text).expect("evidence")
            } else {
                let report = text
                    .lines()
                    .take(3)
                    .any(|line| line.starts_with("---- Minecraft Crash Report ----"));
                let ended = format!("{text}\n# Process exited with status: exit code: 255\n");
                let log = if report {
                    file(Kind::Crash, "log", &text)
                } else {
                    file(Kind::Launcher, "log", &ended)
                };
                Evidence {
                    files: vec![log],
                    ..Evidence::default()
                }
            };
            let start = std::time::Instant::now();
            let found = explain(&evidence);
            let line = serde_json::json!({ "log": path, "ms": start.elapsed().as_millis(), "found": found });
            out.push_str(&format!("{line}\n"));
        }
    }
    fs::write(Path::new(&folder).join("measured.jsonl"), out).expect("result");
}
