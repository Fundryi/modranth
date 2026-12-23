use crate::Options;
use crate::console;
use crate::engine::{Engine, Health, State};
use crate::failure::Failure;
use crate::release::VERSION;
use crate::terminal::Terminal;

#[derive(Clone, Copy)]
enum Choice {
    Install,
    Update,
    Repair,
    Uninstall,
    Turn(bool),
    Exit,
}

pub fn run(engine: &dyn Engine, options: &Options) {
    let title = format!("modranth {VERSION}");
    println!("{title:<36}not affiliated with Modrinth");
    loop {
        let state = engine.state(options);
        let entries = entries(&state);
        println!();
        for app in &state.apps {
            let version = app.version.as_deref().unwrap_or("found");
            println!("  Modrinth App {version}: {}", app.path.display());
        }
        println!("  {}\n", state.detail);
        for (number, (_, label)) in entries.iter().enumerate() {
            println!("  {}  {label}", number + 1);
        }
        let Some(choice) = choose(&entries) else {
            return;
        };
        println!();
        match act(choice, engine, options) {
            Ok(true) => {}
            Ok(false) => return,
            Err(failure) => println!("{}", failure.message),
        }
    }
}

fn entries(state: &State) -> Vec<(Choice, String)> {
    let mut list = Vec::new();
    let mut add = |choice, label: &str| list.push((choice, label.to_owned()));
    let check = (Choice::Update, "Check for updates");
    let repair = (Choice::Repair, "Repair");
    match state.health {
        Health::NoApp | Health::SeveralApps | Health::Newer => {}
        Health::Absent => add(Choice::Install, "Install"),
        Health::Older => add(Choice::Install, &format!("Update to {VERSION}")),
        Health::Good => {
            add(check.0, check.1);
            add(repair.0, repair.1);
        }
        Health::Broken | Health::NotLoaded => {
            add(repair.0, repair.1);
            add(check.0, check.1);
        }
    }
    let missing = matches!(
        state.health,
        Health::NoApp | Health::SeveralApps | Health::Absent
    );
    if state.installed.is_some() || !missing {
        add(Choice::Uninstall, "Uninstall");
        let label = if state.turned_off {
            "Turn modranth on again"
        } else {
            "Turn modranth off without uninstalling it"
        };
        add(Choice::Turn(state.turned_off), label);
    }
    add(Choice::Exit, "Exit");
    list
}

fn choose(entries: &[(Choice, String)]) -> Option<Choice> {
    println!();
    loop {
        let answer = console::ask("> ")?;
        let entry = answer
            .parse::<usize>()
            .ok()
            .and_then(|number| entries.get(number.checked_sub(1)?));
        match entry {
            Some((choice, _)) => return Some(*choice),
            None => println!("Type a number from 1 to {} and press Enter.", entries.len()),
        }
    }
}

fn act(choice: Choice, engine: &dyn Engine, options: &Options) -> Result<bool, Failure> {
    match choice {
        Choice::Install => println!("{}", engine.install(options, &mut Terminal)?),
        Choice::Repair => println!("{}", engine.repair(options, &mut Terminal)?),
        Choice::Turn(on) => println!("{}", engine.turn(options, on)?),
        Choice::Update => {
            println!("{}", engine.update(options, &mut Terminal)?);
            return Ok(engine.state(options).health != Health::Newer);
        }
        Choice::Uninstall => {
            let answer = console::ask("Remove modranth from the Modrinth App? (y/n) ");
            if matches!(answer.as_deref(), Some("y" | "yes")) {
                println!("{}", engine.uninstall(options, &mut Terminal)?);
                return Ok(false);
            }
            println!("Nothing was changed.");
        }
        Choice::Exit => std::process::exit(0),
    }
    Ok(true)
}
