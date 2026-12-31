use std::fs;
use std::path::Path;

use super::*;
use crate::mod_files::{Content, ModFile};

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
        text: text.to_owned(),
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
    explained_with(files, ModFiles::default())
}

fn explained_with(files: Vec<LogFile>, mod_files: ModFiles) -> Diagnosis {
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
    });
    explain(&Evidence {
        files,
        mods: mods.into(),
        mod_files,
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
        "exitcode=0",
        "exitcode=1",
        "signal=9",
    ] {
        let found = explained(vec![launcher(&playing, exit)]);
        assert!(!found.crashed && found.causes.is_empty(), "{exit}");
    }
    for exit in [
        "exit code: 0xc0000005",
        "exitcode=0x0xc0000005",
        "signal=11",
    ] {
        let found = explained(vec![launcher(&playing, exit)]);
        let exit = found.exit.unwrap_or_default();
        assert!(found.crashed && exit.contains("a native library touched memory"));
    }
    let broken_off =
        "[20:09:01] [Render thread/ERROR]: Uncaught exception in thread \"Render thread\"
java.lang.OutOfMemoryError: Java heap space
\tat java.base/java.util.ArrayList.grow(Arr";
    let text = format!("{FABRIC_START}{playing}{broken_off}");
    let found = explained(vec![file(Kind::Launcher, "launcher_log.txt", &text)]);
    assert_eq!(blamed(&found), [("out-of-memory", vec![])]);
    let saved = "[20:09:01] [Render thread/FATAL]: Reported exception thrown!
java.lang.OutOfMemoryError: Java heap space
\tat java.base/java.util.ArrayList.grow(ArrayList.java:237)
[20:09:01] [Render thread/INFO]: #@!@# Game crashed! Crash report saved to: #@!@# ./crash-reports/crash.txt
[20:09:02] [Server thread/INFO]: Saving worlds
";
    let found = explained(vec![file(Kind::Game, "2026-12-26-1.log.gz", saved)]);
    assert_eq!(blamed(&found), [("out-of-memory", vec![])]);
    let last_words = "Exception: java.lang.OutOfMemoryError thrown from the UncaughtExceptionHandler in thread \"main\"";
    let found = explained(vec![launcher(last_words, "exit status: 1")]);
    assert_eq!(blamed(&found), [("out-of-memory", vec![])]);
}

#[test]
fn a_report_counts_only_when_this_run_saved_it() {
    let name = "crash-2026-12-01_10.00.00-client.txt";
    let report = file(
        Kind::Crash,
        name,
        "---- Minecraft Crash Report ----\nTime: 2026-12-01\n\njava.lang.IllegalStateException: x\n\tat net.example.indium.Paints.mix(Paints.java:4)\n",
    );
    let crashed = |line: &str, exit: &str| {
        let report = file(report.kind, &report.name, &report.text);
        let found = explained(vec![launcher(line, exit), report]);
        (found.crashed, found.causes.len())
    };
    let seen = format!("[20:00:01] [main/INFO]: found the report {name} of an earlier game");
    assert_eq!(crashed(&seen, "exit code: 0"), (false, 0));
    assert_eq!(crashed(&seen, "exit code: 3"), (true, 0));
    let saved = format!("This crash report has been saved to: /games/crash-reports/{name}");
    assert_eq!(crashed(&saved, "exit code: 3"), (true, 1));
}

#[test]
fn an_error_of_the_system_or_the_loader_is_known_by_its_exception_and_its_frame() {
    for (sentence, namespaces, id) in [
        (
            "accessWidener file",
            "(intermediary) does not match current runtime namespace (official)",
            "wrong-minecraft",
        ),
        (
            "classTweaker file",
            "(official) does not match current runtime namespace (intermediary)",
            "wrong-minecraft",
        ),
        (
            "classTweaker",
            "(named) does not match current runtime namespace (official)",
            "broken-mod-file",
        ),
    ] {
        let log = format!(
            "java.lang.RuntimeException: Failed to read {sentence} from mod indium
\tat net.example.loader.Loader.load(Loader.java:543)
Caused by: net.example.loader.FormatException: line 1: Namespace {namespaces}
\tat net.example.loader.Reader.error(Reader.java:332)
"
        );
        let found = explained(vec![launcher(&log, "exit code: 1")]);
        assert_eq!(blamed(&found), [(id, vec!["mods/indium-1.0.27.jar"])]);
    }
    let parse = "net.fabricmc.loader.impl.FormattedException: Failed to parse /games/config/fabric_loader_dependencies.json
\tat net.fabricmc.loader.impl.metadata.DependencyOverrides.<init>(DependencyOverrides.java:56)
Caused by: java.io.EOFException: End of input at line 1 column 37 path $.overrides.sodium
";
    let quilt = "org.quiltmc.parsers.json.ParseException: overrides must be an array of objects!
\tat org.quiltmc.loader.impl.metadata.qmj.QuiltOverrides.<init>(QuiltOverrides.java:95)
";
    for (log, why) in [(parse, "line 1 column 37"), (quilt, "must be an array")] {
        let found = explained(vec![launcher(log, "exit code: 1")]);
        assert_eq!(blamed(&found), [("broken-config", vec![])]);
        assert!(found.causes[0].what.contains(why));
    }
    for (trace, id) in [
        (
            "[20:00:02] [main/INFO] [Launcher/MODLAUNCHER]: ModLauncher running: args [--fml.mcVersion, 1.16.5, --fml.forgeGroup, net.minecraftforge]
Exception in thread \"main\" java.lang.IllegalAccessError: class cpw.mods.modlauncher.SecureJarHandler (in unnamed module @0x1) cannot access class sun.security.util.ManifestEntryVerifier (in module java.base)
\tat cpw.mods.modlauncher.SecureJarHandler.<clinit>(SecureJarHandler.java:41)",
            "wrong-loader-version",
        ),
        (
            "[20:00:02] [main/INFO] [Launcher/MODLAUNCHER]: ModLauncher running: args [--fml.mcVersion, 1.16.4, --fml.forgeGroup, net.minecraftforge]
[20:00:02] [main/INFO] [STDERR/]: [java.lang.ThreadGroup:uncaughtException:1052]: java.lang.NoSuchMethodError: sun.security.util.ManifestEntryVerifier.<init>(Ljava/util/jar/Manifest;)V",
            "needs-older-java",
        ),
        (
            "Exception in thread \"main\" java.lang.UnsupportedClassVersionError: glow/Tweak has been compiled by a more recent version of the Java Runtime (class file version 60.0), this version of the Java Runtime only recognizes class file versions up to 52.0
\tat java.lang.ClassLoader.loadClass(ClassLoader.java:351)
\tat net.minecraft.launchwrapper.LaunchClassLoader.findClass(LaunchClassLoader.java:106)",
            "wrong-minecraft",
        ),
        (
            "java.io.IOException: Auf dem Datentr\u{e4}ger steht nicht genug Speicherplatz zur Verf\u{fc}gung
\tat java.base/sun.nio.ch.FileDispatcherImpl.pwrite0(Native Method)
\tat net.example.indium.Paints.save(Paints.java:4)",
            "disk-full",
        ),
        (
            "java.nio.file.FileSystemException: saves/New World/session.lock: Der Prozess kann nicht auf die Datei zugreifen
\tat java.base/sun.nio.fs.WindowsException.translateToIOException(WindowsException.java:92)
\tat net.minecraft.util.DirectoryLock.create(DirectoryLock.java:42)",
            "world-open-twice",
        ),
        (
            "java.util.zip.ZipException: Not in GZIP format
\tat java.base/java.util.zip.GZIPInputStream.readHeader(GZIPInputStream.java:166)
\tat net.minecraft.nbt.NbtIo.readCompressed(NbtIo.java:42)
\tat net.minecraft.world.level.storage.LevelStorageSource.readLightweightData(LevelStorageSource.java:244)",
            "world-broken",
        ),
        (
            "java.lang.RuntimeException: Failed to compile shader program composite1
\tat net.example.indium.Paints.compile(Paints.java:42)
Caused by: net.example.indium.ShaderCompileException: composite1.fsh: 0(184) : error C1115: no such function
\tat net.example.indium.Paints.shader(Paints.java:74)",
            "shader-broken",
        ),
        (
            "java.lang.RuntimeException: Cannot read config/indium-client.toml
\tat net.example.indium.Paints.load(Paints.java:42)
Caused by: com.electronwill.nightconfig.core.io.ParsingException: Not enough data available
\tat com.electronwill.nightconfig.core.io.ParsingException.notEnoughData(ParsingException.java:22)",
            "broken-config",
        ),
        (
            "com.electronwill.nightconfig.core.io.ParsingException: Not enough data available
\tat com.electronwill.nightconfig.core.io.ParsingException.notEnoughData(ParsingException.java:22)
\tat net.example.indium.Paints.load(Paints.java:42)",
            "unknown-broken-config",
        ),
        (
            "com.electronwill.nightconfig.core.io.ParsingException: Invalid character 'x' after table entry
description=
\tat com.electronwill.nightconfig.toml.TomlParser.parse(TomlParser.java:37)
\tat MC-BOOTSTRAP/fmlloader@1.18.2-40.3.12/net.minecraftforge.fml.loading.moddiscovery.ModFileParser.modsTomlParser(ModFileParser.java:44)",
            "broken-mod-file",
        ),
        (
            "java.lang.RuntimeException: Cannot find launch target fmlclient, unable to launch
\tat cpw.mods.modlauncher.LaunchServiceHandler.launch(LaunchServiceHandler.java:58)",
            "broken-game-file",
        ),
    ] {
        let text = format!("---- Minecraft Crash Report ----\n\n{trace}\n");
        let found = explained(vec![file(Kind::Crash, "crash.txt", &text)]);
        assert_eq!(blamed(&found), [(id, vec![])]);
    }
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
    let moss = ModFile {
        file: "moss_lib-fabric-1.4.jar".to_owned(),
        enabled: true,
        loaders: Vec::new(),
        changed: None,
        own: Content {
            packages: ["net.example.mosslib.mixin".to_owned()].into(),
            ..Content::default()
        },
        inside: Content::default(),
    };
    let files = ModFiles {
        files: vec![moss],
        ..ModFiles::default()
    };
    let found = explained_with(vec![launcher(clash, "exit code: 1")], files);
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
    let own = "java.lang.NullPointerException: x\n\tat net.minecraft.class_310.lambda$redirect$zzb000$lantern-tweaks$onTick$0(class_310.java:9)";
    let put_in = "java.lang.NoSuchMethodError: 'void net.example.mosslib.Moss.grow(int)'\n\tat net.minecraft.class_310.getBox(class_310.java)\n\tat net.example.lanterntweaks.Lantern.light(Lantern.java:4)";
    let caught = "net.example.sodium.Caught: Sodium cannot handle this\n\tat net.example.sodium.Guard.tick(Guard.java:1)\nCaused by: java.lang.AbstractMethodError: Receiver class net.minecraft.class_746 does not define or inherit an implementation of the resolved method 'boolean isLit()' of interface net.example.mosslib.Lit.\n\tat net.example.mosslib.Moss.look(Moss.java:1)";
    for (trace, first) in [
        (own, "mods/lanterntweaks-2.0.jar"),
        (put_in, "mods/lanterntweaks-2.0.jar"),
        (caught, "mods/moss_lib-fabric-1.4.jar"),
    ] {
        let found = report(trace);
        assert_eq!(
            found.causes[0].mods[0].file.as_deref(),
            Some(first),
            "{trace}"
        );
    }
    let settings = "java.lang.RuntimeException: x\n\tat me.shedaniel.autoconfig.ConfigManager.load(ConfigManager.java:1)\nCaused by: java.lang.IllegalStateException: Key is not followed by an equals sign on line 1\n\tat com.moandjiezana.toml.Toml.read(Toml.java:1)\n\tat me.shedaniel.autoconfig.serializer.Toml4jConfigSerializer.deserialize(Toml4jConfigSerializer.java:1)\n\tat net.example.lanterntweaks.Lantern.start(Lantern.java:4)";
    for (trace, id) in [
        (settings, "broken-config"),
        (
            "java.lang.OutOfMemoryError: Failed to resize buffer from 2 bytes to -2 bytes\n\tat net.example.indium.Paints.mix(Paints.java:1)",
            "out-of-memory",
        ),
        (
            "java.lang.OutOfMemoryError: Out of stack space.\n\tat net.example.indium.Paints.mix(Paints.java:1)",
            "mod-crashed",
        ),
    ] {
        assert_eq!(report(trace).causes[0].id, id, "{trace}");
    }
    assert!(report("java.lang.ArithmeticException: / by zero\n\tat net.minecraft.class_757.method_3188(class_757.java:1)").causes.is_empty());
}

#[test]
fn the_innermost_error_with_a_name_wins_over_the_message_around_it() {
    let report = |event: &str, error: &str| {
        let text = format!(
            "---- Minecraft Crash Report ----
Description: Mod loading failures have occurred

java.lang.Exception: Mod loading has failed
\tat net.neoforged.neoforge.logging.CrashReportExtender.dump(CrashReportExtender.java:1)

-- Mod loading issue for: indium --
Details:
\tFailure message: Indium (indium) encountered an error while dispatching the {event} event
\t\t{error}
"
        );
        explained(vec![file(Kind::Crash, "crash.txt", &text)])
    };
    let thrown = "java.lang.IllegalStateException: Cannot get config value before config is loaded.
\tMod version: 1
\tException message: java.lang.IllegalStateException: Cannot get config value before config is loaded.
Stacktrace:
\tat TRANSFORMER/neoforge@21.1/net.neoforged.neoforge.common.ModConfigSpec.get(ModConfigSpec.java:1)
\tat TRANSFORMER/sodium@1/net.example.sodium.Shows.apply(Shows.java:1)
\tat TRANSFORMER/indium@1/net.example.indium.Asks.lambda$ask$1(Asks.java:1)";
    let mixin = "org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: An unexpected critical error was encountered
\tat org.spongepowered.asm.mixin.transformer.MixinProcessor.applyMixins(MixinProcessor.java:1)";
    let named = format!(
        "{mixin}\nCaused by 1: org.spongepowered.asm.mixin.throwables.MixinApplyError: Mixin [moss_lib.mixins.json:Grow] from phase [DEFAULT] in config [moss_lib.mixins.json] FAILED during APPLY"
    );
    for (event, error, id, files) in [
        (
            "InterModProcessEvent",
            thrown,
            "mod-crashed",
            vec!["mods/sodium-fabric-0.4.10.jar"],
        ),
        (
            "RegisterRenderers",
            thrown,
            "mod-crashed",
            vec!["mods/indium-1.0.27.jar"],
        ),
        ("RegisterRenderers", mixin, "mixin-failed", vec![]),
        (
            "RegisterRenderers",
            &named,
            "mixin-failed",
            vec!["mods/moss_lib-fabric-1.4.jar"],
        ),
    ] {
        let found = report(event, error);
        assert_eq!(blamed(&found), [(id, files.clone())], "{event} {error}");
        let is_aside = found.causes[0]
            .noticed_in
            .iter()
            .any(|named| named.name == "Indium");
        assert_eq!(is_aside, files != ["mods/indium-1.0.27.jar"]);
    }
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
    let spanish = "[20:00:02] [main] [FabricLoader/Resolution/INFO]: Immediate reason: [HARD_DEP_NO_CANDIDATE tweaks 2.0 {depends glowlib @ [>=3.1]}, ROOT_FORCELOAD_SINGLE tweaks 2.0]
[20:00:02] [main] [FabricLoader/ERROR]: Incompatible mods found!
\t - \u{a1}El mod 'Moss Library' (moss_lib) 1.4 necesita la versi\u{f3}n 1.20 de 'Minecraft' (minecraft), pero s\u{f3}lo tienes una versi\u{f3}n incorrecta: 1.21.1!
";
    let found = explained(vec![launcher(spanish, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [
            ("wrong-minecraft", vec!["mods/moss_lib-fabric-1.4.jar"]),
            ("missing-or-wrong-mod", vec!["mods/lanterntweaks-2.0.jar"])
        ]
    );
    assert_eq!(found.causes[1].needs[0].name, "glowlib");

    let chinese = "\t - \u{6a21}\u{7ec4} 'Moss Library' (moss_lib) 1.4 \u{9700}\u{8981} 'Minecraft' (minecraft) \u{7684} \u{4ece} 1.99\u{ff08}\u{542b}\u{ff09}\u{5230} 1.100-\u{ff08}\u{4e0d}\u{542b}\u{ff09}\u{7684}\u{4efb}\u{610f}\u{7248}\u{672c}\u{ff0c}\u{4f46}\u{5df2}\u{7ecf}\u{5b89}\u{88c5}\u{4e86}\u{7684}\u{7248}\u{672c} 1.20.1 \u{4e0d}\u{5bf9}\u{ff01}";
    let found = explained(vec![launcher(chinese, "exit code: 1")]);
    assert!(
        found.causes[0]
            .what
            .contains("does not fit Minecraft 1.20.1.")
    );

    let newer = "but only wrong versions are present:\n\n- version 0.4.10 from <mods>/b.jar";
    for (said, id) in [
        (
            format!("requires version [1.99, 1.100-) of minecraft, {newer}"),
            "wrong-minecraft",
        ),
        (
            format!("requires version [99, \u{221e}) of java, {newer}"),
            "wrong-java",
        ),
        (
            format!("requires version [99, \u{221e}) of quilt_loader, {newer}"),
            "wrong-loader-version",
        ),
        (
            format!("requires version [3, \u{221e}) of sodium, {newer}"),
            "wrong-mod-version",
        ),
        (
            "breaks all versions of sodium, which is present!".to_owned(),
            "mods-conflict",
        ),
    ] {
        let found = explained(vec![launcher(
            &format!("Moss Library {said}"),
            "exit code: 1",
        )]);
        assert_eq!(found.causes[0].id, id);
        assert_eq!(found.causes[0].mods[0].name, "Moss Library");
    }

    for (wanted, turn) in [
        ("any 0.16.x version", "an older"),
        ("version 0.18.5 or later", "a newer"),
    ] {
        let asks = format!(
            "[20:00:02] [main/ERROR]: Incompatible mods found!\n\t - Mod 'Indium' (indium) 1.0.27 requires {wanted} of 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.17.2!\n"
        );
        let found = explained(vec![launcher(&asks, "exit code: 1")]);
        assert!(
            found.causes[0].fix.contains(turn),
            "{}",
            found.causes[0].fix
        );
    }

    let fits = "[20:00:02] [main/INFO]: Immediate reason: [HARD_DEP indium 1.0.27 {depends sodium @ [0.4.x]}, NEG_HARD_DEP sodium 0.4.10 {breaks indium @ [<=1.1]}, ROOT_FORCELOAD_SINGLE indium 1.0.27]
[20:00:02] [main/INFO]: Reason: [";
    let conflict = "NEG_HARD_DEP sodium 0.4.10 {breaks indium @ [<=1.1]}";
    let missing = "HARD_DEP moss_lib 1.4 {depends glowlib @ [>=3.1]}";
    for (reason, id) in [
        (conflict, "mods-conflict"),
        (missing, "missing-or-wrong-mod"),
    ] {
        let found = explained(vec![launcher(&format!("{fits}{reason}]"), "exit code: 1")]);
        let named: Vec<&str> = found.causes.iter().map(|cause| cause.id.as_str()).collect();
        assert_eq!(named, [id]);
        assert!(
            found
                .causes
                .iter()
                .flat_map(|cause| &cause.needs)
                .all(|need| need.name == "glowlib")
        );
    }
}

#[test]
fn an_error_that_only_follows_leads_to_the_one_before_it() {
    let name = "crash-2026-12-26_20.05.00-client.txt";
    let first = "[20:00:02] [main/WARN]: harmless
java.lang.IllegalStateException: x
\tat net.example.mosslib.Moss.look(Moss.java:1)
[20:00:03] [main/ERROR]: Could not set up
java.lang.ExceptionInInitializerError
\tat net.example.indium.Paints.<clinit>(Paints.java:4)
Caused by: java.lang.RuntimeException: x
\tat net.example.indium.Colours.mix(Colours.java:9)
";
    let saved = format!(
        "[20:05:00] [main/INFO]: #@!@# Game crashed! Crash report saved to: #@!@# /games/crash-reports/{name}"
    );
    let report = "---- Minecraft Crash Report ----
Description: Unexpected error

java.lang.NoClassDefFoundError: Could not initialize class net.example.indium.Paints
\tat net.example.lanterntweaks.Lantern.light(Lantern.java:4)
";
    for (log, id, files) in [
        (first, "mod-crashed", vec!["mods/indium-1.0.27.jar"]),
        ("", "broke-here", vec![]),
    ] {
        let found = explained(vec![
            launcher(&format!("{log}{saved}"), "exit code: 1"),
            file(Kind::Crash, name, report),
        ]);
        assert_eq!(blamed(&found), [(id, files)]);
        assert_eq!(found.causes[0].noticed_in[0].name, "Lantern Tweaks");
    }
}

#[test]
fn a_mod_that_cannot_load_says_what_is_missing() {
    let entry = |missing: &str| {
        let log = format!(
            "java.lang.RuntimeException: Could not execute entrypoint stage 'main' due to errors, provided by 'lanterntweaks' at 'net.example.lanterntweaks.Start'!
\tat net.fabricmc.loader.impl.FabricLoaderImpl.invokeEntrypoints(FabricLoaderImpl.java:401)
\tSuppressed: java.lang.NoClassDefFoundError: net/example/sodium/Other
\t\tat net.example.indium.Start.run(Start.java:3)
Caused by: java.lang.{missing}
\tat net.example.lanterntweaks.Start.run(Start.java:3)
"
        );
        explained(vec![launcher(&log, "exit code: 1")])
    };
    for (missing, id, files) in [
        (
            "NoSuchMethodError: 'net.example.indium.Paint net.example.mosslib.Moss.grow(int)'",
            "mods-do-not-fit",
            vec!["mods/lanterntweaks-2.0.jar", "mods/moss_lib-fabric-1.4.jar"],
        ),
        (
            "NoClassDefFoundError: net/minecraft/class_1",
            "mods-do-not-fit",
            vec!["mods/lanterntweaks-2.0.jar"],
        ),
        (
            "NoClassDefFoundError: net/example/lanterntweaks/Own",
            "mod-crashed",
            vec!["mods/lanterntweaks-2.0.jar"],
        ),
    ] {
        assert_eq!(blamed(&entry(missing)), [(id, files)], "{missing}");
    }
    let two = "[20:00:03] [worker/ERROR]: Failed to create mod instance. ModID: indium, class net.example.indium.Start
java.lang.NoClassDefFoundError: org/absent/Api
\tat net.example.indium.Paints.<clinit>(Paints.java:4)
\tat net.example.indium.Start.<init>(Start.java:3)
[20:00:04] [worker/ERROR]: Failed to create mod instance. ModID: sodium, class net.example.sodium.Start
java.lang.NoClassDefFoundError: Could not initialize class net.example.indium.Paints
\tat net.example.sodium.Start.<init>(Start.java:3)
";
    let found = explained(vec![launcher(two, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [("mods-do-not-fit", vec!["mods/indium-1.0.27.jar"])]
    );
    assert_eq!(found.causes[0].noticed_in[0].name, "Sodium");
}

#[test]
fn code_belongs_to_the_mod_whose_file_holds_it() {
    let library = jar(&[
        ("com/example/glow/Glow.class", b""),
        (
            "META-INF/neoforge.mods.toml",
            b"[[mods]]\nmodId = \"glowlib\"\n",
        ),
    ]);
    let about = br#"{"id": "lanterntweaks", "depends": {"minecraft": "*", "moss_lib": "*"}}"#;
    let lantern = jar(&[
        ("fabric.mod.json", about),
        ("dev/somebody/lights/Lamp.class", b""),
        ("META-INF/jars/glow-1.0.jar", &library),
    ]);
    let moss = jar(&[
        ("fabric.mod.json", br#"{"id": "moss_lib"}"#),
        ("org/green/plants/Moss.class", b""),
    ]);
    let mod_files = look(&mods_folder(
        "owners",
        &[
            ("lanterntweaks-2.0.jar", &lantern),
            ("moss_lib-fabric-1.4.jar", &moss),
            ("broken.jar", &moss[..moss.len() / 2]),
            ("sodium-fabric-0.4.10.jar.disabled", &moss),
        ],
    ));
    assert_eq!((mod_files.files.len(), mod_files.complete), (3, false));

    let mut evidence = Evidence {
        mods: ["lanterntweaks-2.0.jar", "moss_lib-fabric-1.4.jar"]
            .map(|file| Mod {
                name: file.split('-').next().unwrap_or_default().to_owned(),
                file: format!("mods/{file}"),
                enabled: true,
                ..Mod::default()
            })
            .into(),
        mod_files,
        ..Evidence::default()
    };
    for (trace, sure, blamed) in [
        (
            "java.lang.RuntimeException: x\n\tat com.example.glow.Glow.on(Glow.java:1)",
            Sure::Low,
            vec![],
        ),
        (
            "java.lang.RuntimeException: x\n\tat com.example.glow.Glow.on(Glow.java:1)\n\tat org.green.plants.Moss.grow(Moss.java:1)",
            Sure::Medium,
            vec!["moss_lib"],
        ),
        (
            "java.lang.NoSuchMethodError: 'void org.green.plants.Moss.grow()'\n\tat dev.somebody.lights.Lamp.on(Lamp.java:1)",
            Sure::Medium,
            vec!["lanterntweaks", "moss_lib"],
        ),
        (
            "java.lang.RuntimeException: x\n\tat net.other.lanterntweaks.Lamp.on(Lamp.java:1)",
            Sure::Low,
            vec!["lanterntweaks"],
        ),
    ] {
        evidence.files = vec![file(
            Kind::Crash,
            "crash.txt",
            &format!("---- Minecraft Crash Report ----\nDescription: x\n\n{trace}\n"),
        )];
        let found = explain(&evidence);
        let cause = &found.causes[0];
        let names: Vec<&str> = cause.mods.iter().map(|named| named.name.as_str()).collect();
        assert_eq!((cause.sure, names), (sure, blamed), "{trace}");
    }
}

fn mods_folder(name: &str, files: &[(&str, &[u8])]) -> std::path::PathBuf {
    let home = std::env::temp_dir().join(format!("modranth-{name}-{}", std::process::id()));
    fs::create_dir_all(home.join("mods")).expect("folder");
    for (file, bytes) in files {
        fs::write(home.join("mods").join(file), bytes).expect("mod");
    }
    home
}

fn look(home: &Path) -> ModFiles {
    let end = std::time::Instant::now() + std::time::Duration::from_secs(60);
    let found = crate::mod_files::look(home, end);
    fs::remove_dir_all(home).expect("clean");
    found
}

#[test]
fn only_a_whole_look_says_that_a_class_is_in_no_mod_and_a_turned_off_mod_is_named() {
    let lantern = jar(&[
        ("fabric.mod.json", br#"{"id": "lanterntweaks"}"#),
        ("dev/somebody/lights/Lamp.class", b""),
    ]);
    let moss = jar(&[
        ("fabric.mod.json", br#"{"id": "moss_lib"}"#),
        ("org/green/plants/Moss.class", b""),
    ]);
    let broken = jar(&[("META-INF/jars/inner.jar", b"no jar")]);
    let entry = |name: &str, file: &str, enabled| Mod {
        name: name.to_owned(),
        file: format!("mods/{file}"),
        enabled,
        ..Mod::default()
    };
    let read = |missing: &str, off: bool, more: &[(&str, &[u8])]| {
        let mut files = vec![("lantern.jar", lantern.as_slice())];
        let mut mods = vec![entry("Lantern", "lantern.jar", true)];
        if off {
            files.push(("moss.jar.disabled", &moss));
            mods.push(entry("Moss", "moss.jar.disabled", false));
        }
        files.extend(more);
        let trace = format!(
            "java.lang.NoClassDefFoundError: {missing}\n\tat dev.somebody.lights.Lamp.on(Lamp.java:1)"
        );
        let found = explain(&Evidence {
            files: vec![file(
                Kind::Crash,
                "crash.txt",
                &format!("---- Minecraft Crash Report ----\n\n{trace}\n"),
            )],
            mods,
            mod_files: look(&mods_folder("look", &files)),
            ..Evidence::default()
        });
        let cause = found.causes.into_iter().next().expect("cause");
        assert_eq!(cause.mods[0].name, "Lantern");
        assert_eq!(cause.mods.len(), 1);
        (cause.id, cause.needs.len(), cause.what)
    };
    let (id, _, what) = read("io/absent/api/Thing", false, &[]);
    assert!(id == "missing-mod" && what.contains("I found no mod with this class"));
    let (id, _, what) = read("io/absent/api/Thing", false, &[("broken.jar", &broken)]);
    assert!(id == "mods-do-not-fit" && !what.contains("I found no mod"));
    let (id, needs, what) = read("org/green/plants/Fern", true, &[]);
    assert!(id == "missing-mod" && needs == 0 && !what.contains("turned off"));
    let (id, needs, what) = read("org/green/plants/Moss", true, &[]);
    assert!(
        id == "missing-mod" && needs == 1 && what.contains("\"Moss\", and that mod is turned off")
    );

    let fabric = jar(&[("fabric.mod.json", br#"{"id": "moss_lib"}"#)]);
    let neoforge = jar(&[(
        "META-INF/neoforge.mods.toml",
        b"[[mods]]\nmodId = \"moss_lib\"\n",
    )]);
    let fabric_asks = "[20:00:02] [main/ERROR]: Incompatible mods found!
\t - Mod 'Lantern' (lanterntweaks) 1.0 requires version 1.2 or later of moss_lib, which is missing!
";
    let neoforge_asks = "[20:00:02] [main/ERROR]: Loading errors encountered:
\t- Mod lanterntweaks requires moss_lib 1.2 or above
\t  Currently, moss_lib is not installed
";
    for (loader, log, moss, id) in [
        ("fabric", fabric_asks, &neoforge, "wrong-loader-mod"),
        ("neoforge", neoforge_asks, &fabric, "wrong-loader-mod"),
        ("quilt", fabric_asks, &fabric, "missing-mod"),
    ] {
        let files = [("lantern.jar", lantern.as_slice()), ("moss.jar", moss)];
        let found = explain(&Evidence {
            instance: Instance {
                loader: Some(loader.to_owned()),
                ..Instance::default()
            },
            files: vec![launcher(log, "exit code: 1")],
            mods: vec![
                entry("Lantern", "lantern.jar", true),
                entry("Moss", "moss.jar", true),
            ],
            mod_files: look(&mods_folder(loader, &files)),
        });
        let cause = &found.causes[0];
        let is_foreign = id == "wrong-loader-mod";
        assert_eq!(cause.id, id, "{loader}");
        assert_eq!(cause.mods[0].name == "Moss", is_foreign);
        assert_eq!(found.ignored_for_another_loader.is_empty(), !is_foreign);
    }

    let zip = "[20:00:02] [main/ERROR]: Error during early discovery\njava.util.zip.ZipException: zip END header not found\n";
    let files = [("lantern.jar", lantern.as_slice()), ("empty.jar", b"")];
    let found = explained_with(
        vec![launcher(zip, "exit code: 1")],
        look(&mods_folder("empty", &files)),
    );
    assert_eq!(
        blamed(&found),
        [("broken-mod-file", vec!["mods/empty.jar"])]
    );
}

#[test]
fn the_error_that_ended_the_game_counts_and_not_the_one_it_survived() {
    let survived = "[20:00:05] [main/ERROR]: Mixin apply for mod indium failed indium.mixins.json:LightMixin from mod indium -> net.minecraft.class_1297: InvalidInjectionException cannot inject into net/minecraft/class_1297::tick()V merged by net.example.sodium.mixin.EntityMixin with priority 900
";
    let last = "[20:00:09] [main/ERROR]: Minecraft has crashed!
java.lang.RuntimeException: Mixin transformation of net.minecraft.class_1043 failed
\tat net.fabricmc.loader.impl.launch.knot.Knot.load(Knot.java:1)
Caused by: org.spongepowered.asm.mixin.injection.throwables.InjectionError: Critical injection failure: Redirector glow(III)V in lanterntweaks.mixins.json:Glow from mod lanterntweaks failed injection check, (0/1) succeeded.
\tat org.spongepowered.asm.mixin.injection.struct.InjectionInfo.postInject(InjectionInfo.java:468)
";
    let found = explained(vec![launcher(&format!("{survived}{last}"), "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [("mixin-failed", vec!["mods/lanterntweaks-2.0.jar"])]
    );
    assert!(found.causes[0].proof[0].text.contains("Redirector glow"));
    let refused =
        "[20:00:03] [main/ERROR]: Caught exception during event X dispatch for modid indium
[20:01:00] [Server thread/INFO]: Player[local] logged in with entity id 7 at (0, 0, 0)
";
    let other = "[20:09:00] [main/ERROR]: Reported exception thrown!
java.lang.IllegalStateException: x
\tat net.example.lanterntweaks.Lantern.light(Lantern.java:4)
";
    let found = explained(vec![launcher(&format!("{refused}{other}"), "exit code: 1")]);
    assert_eq!(
        blamed(&found)[0],
        ("mod-crashed", vec!["mods/lanterntweaks-2.0.jar"])
    );
}

#[test]
fn the_code_that_failed_is_to_blame_and_not_the_block_that_called_it() {
    let report = |frame: &str, second: &str| {
        let text = format!(
            "---- Minecraft Crash Report ----
Time: 2026-12-26 20:05:00
Description: Ticking block entity

java.lang.NullPointerException: x
\tat {frame}

A detailed walkthrough of the error

-- Block entity being ticked --
Details:
\tName: indium:saw // net.example.indium.Saw
\tBlock location: World: (1,2,3), Section: x
{second}Time: 2026-12-26 20:09:00

java.lang.NoClassDefFoundError: net/example/sodium/Other
\tat net.example.mosslib.Moss.grow(Moss.java:1)
"
        );
        let found = explained(vec![file(Kind::Crash, "crash.txt", &text)]);
        assert_eq!(found.causes.len(), 1);
        let cause = found.causes.into_iter().next().expect("cause");
        assert_eq!(cause.id, "ticking-block");
        let names =
            |all: &[Named]| -> Vec<String> { all.iter().map(|one| one.name.clone()).collect() };
        (names(&cause.mods), names(&cause.noticed_in), cause.fix)
    };
    let (mods, noticed_in, _) = report("net.example.indium.Saw.tick(Saw.java:1)", "");
    assert_eq!((mods, noticed_in), (vec!["Indium".to_owned()], vec![]));
    for (frame, blamed) in [
        (
            "net.example.mosslib.Moss.grow(Moss.java:1)",
            vec!["Moss Library".to_owned()],
        ),
        ("nobody.knows.This.run(This.java:1)", vec![]),
        ("net.minecraft.class_1.method_2(class_1.java:1)", vec![]),
    ] {
        let (mods, noticed_in, fix) = report(frame, "---- Minecraft Crash Report ----\n");
        assert_eq!(
            (mods, noticed_in),
            (blamed, vec!["Indium".to_owned()]),
            "{frame}"
        );
        assert!(!fix.contains("Indium"), "{fix}");
    }
}

#[test]
fn what_is_only_said_in_a_game_that_goes_on_is_no_reason() {
    let quoted = " - Mod 'Sodium' (sodium) 0.4 requires version 1 or later of 'Glow' (glow), which is missing!";
    let loads = "[20:00:03] [main] [game/INFO]: Loading\n".repeat(30);
    let advice = "[20:00:02] [main/WARN]: Warnings were found!
 - Mod 'Moss Library' (moss_lib) 1.4 recommends any 1.99.x version of 'Minecraft' (minecraft), but only the wrong version is present: 1.20.1!
[20:00:03] [Render thread/FATAL]: Reported exception thrown!
java.lang.NullPointerException: x
\tat lanterntweaks.Lamp.light(Lamp.java:12) ~[lanterntweaks-2.0.jar:?]";
    let found = explained(vec![launcher(advice, "exit code: 1")]);
    assert_eq!(
        blamed(&found),
        [("mod-crashed", vec!["mods/lanterntweaks-2.0.jar"])]
    );
    for line in [
        "[Render thread] [net.minecraft.class_338/INFO]: [System] [CHAT] <P> ",
        "[Client thread/INFO] [minecraft/GuiNewChat]: [CHAT] <P> ",
        "[Server thread] [net.minecraft.server.MinecraftServer/INFO]: [Not Secure] <P> ",
        "[Server thread/INFO]: <P> ",
        "[main] [Helper/WARN]: ",
    ] {
        for said in [quoted, "Manually triggered debug crash"] {
            let log = format!("[20:00:03] {line}{said}\n{loads}");
            let found = explained(vec![launcher(&log, "exit code: 0xc0000005")]);
            assert!(found.crashed);
            assert!(
                found.causes.iter().all(|cause| cause.sure == Sure::Low),
                "{line}{said}"
            );
        }
    }
}

#[test]
fn a_run_worked_only_when_no_failure_is_in_its_log() {
    use crate::mod_files::newer_than_the_last_good_start;
    use serde_json::json;
    let now = std::time::SystemTime::now();
    let ago = |days: u64| now - std::time::Duration::from_secs(days * 86_400);
    let one = |file: &str, days| ModFile {
        file: file.to_owned(),
        enabled: true,
        loaders: Vec::new(),
        changed: Some(ago(days)),
        own: Default::default(),
        inside: Default::default(),
    };
    let first_of_june_at_noon = std::time::Duration::from_secs(1_748_779_200);
    let between = ModFile {
        changed: Some(std::time::UNIX_EPOCH + first_of_june_at_noon),
        ..one("between.jar", 0)
    };
    let mut evidence = Evidence {
        mod_files: ModFiles {
            files: vec![one("old.jar", 20_000), one("new.jar", 1), between],
            damaged: Vec::new(),
            complete: true,
        },
        ..Evidence::default()
    };
    let newer = |evidence: &Evidence, end: &str| {
        let ask = |what: &str, _: serde_json::Value| {
            Some(match what {
                "logs" => json!({"files": [
                    {"kind": "game", "name": "2026-12-27-1.log.gz", "at": "2025-06-02T10:00:00.000Z"},
                    {"kind": "game", "name": "2026-12-26-1.log.gz", "at": "2025-06-01T10:00:00.000Z"},
                ]}),
                _ => {
                    json!({"text": format!("[12:34:06.222] [Render thread/INFO]: Sound engine started\n{end}")})
                }
            })
        };
        let files = explain(evidence).files_of_run(evidence);
        newer_than_the_last_good_start(evidence, &files, ask, |line| line.contains("Sound engine"))
            .names
    };
    assert_eq!(
        newer(&evidence, "[12:40:00] [Render thread/INFO]: Stopping!"),
        ["new.jar", "between.jar"]
    );
    let failed = "[12:34:06.809] [Render thread/FATAL] [net.neoforged.neoforge.client.loading.ClientModLoader/]: Crash report saved to x";
    assert!(newer(&evidence, failed).is_empty());
    evidence.files = vec![
        launcher("", "exit code: 1"),
        file(
            Kind::Game,
            "latest.log",
            "[09:00:00] [Render thread/INFO]: Sound engine started",
        ),
    ];
    assert_eq!(newer(&evidence, failed), ["new.jar"]);
}

fn jar(files: &[(&str, &[u8])]) -> Vec<u8> {
    use std::io::Write;
    let (mut out, mut list) = (Vec::new(), Vec::new());
    for (name, bytes) in files {
        let mut packed =
            flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::fast());
        packed.write_all(bytes).expect("packed");
        let packed = packed.finish().expect("packed");
        let sizes = [packed.len() as u32, bytes.len() as u32].map(u32::to_le_bytes);
        let name_length = (name.len() as u16).to_le_bytes();
        let at = (out.len() as u32).to_le_bytes();
        let method = [0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        let same = [&method[..], &sizes[0], &sizes[1], &name_length, &[0, 0]].concat();
        list.extend(
            [
                b"PK\x01\x02\0\0\0\0".as_slice(),
                &same,
                &[0; 10],
                &at,
                name.as_bytes(),
            ]
            .concat(),
        );
        out.extend(
            [
                b"PK\x03\x04\0\0".as_slice(),
                &same,
                name.as_bytes(),
                &packed,
            ]
            .concat(),
        );
    }
    let count = (files.len() as u16).to_le_bytes();
    let (at, length) = (
        (out.len() as u32).to_le_bytes(),
        (list.len() as u32).to_le_bytes(),
    );
    out.extend(&list);
    out.extend(
        [
            b"PK\x05\x06\0\0\0\0".as_slice(),
            &count,
            &count,
            &length,
            &at,
            &[0, 0],
        ]
        .concat(),
    );
    out
}

#[test]
fn a_version_the_app_replaced_is_never_asked_for() {
    let said = FABRIC_MISSING
        .replace("version 0.5.3 or later", "version {IPV4_ADDRESS} or later")
        .replace("version 3.2.0 or later", "version {IPV4_ADDRESS} or later");
    let found = explained(vec![launcher(&said, "exit code: 1")]);
    assert!(!found.causes.is_empty());
    for cause in &found.causes {
        assert!(!cause.fix.contains("ADDRESS") && !cause.fix.contains("hidden"));
        assert!(!cause.what.contains("ADDRESS"));
        assert!(cause.needs.iter().all(|need| need.version.is_none()));
    }
    assert!(
        found
            .causes
            .iter()
            .any(|cause| cause.what.contains("hidden by the app"))
    );
}

#[test]
#[ignore = "reads the folder of logs named in MODRANTH_CRASH_LOGS and writes what it found beside them"]
fn measure() {
    let folder = std::env::var("MODRANTH_CRASH_LOGS").expect("MODRANTH_CRASH_LOGS");
    let mods = std::env::var("MODRANTH_CRASH_INSTANCE").ok();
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
            let mut evidence: Evidence = if end == Some("evidence") {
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
            if let Some(mods) = &mods {
                evidence.mod_files = crate::mod_files::read(Path::new(mods));
            }
            let found = explain(&evidence);
            let line = serde_json::json!({ "log": path, "ms": start.elapsed().as_millis(), "found": found });
            out.push_str(&format!("{line}\n"));
        }
    }
    fs::write(Path::new(&folder).join("measured.jsonl"), out).expect("result");
}
