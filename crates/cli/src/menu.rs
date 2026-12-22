use crate::Options;
use crate::commands::{self, Health, State};
use crate::console;
use crate::failure::Failure;
use crate::release::VERSION;
use crate::update;

#[derive(Clone, Copy)]
enum Choice {
    Install,
    Update,
    Repair,
    Uninstall,
    SafeStart(bool),
    Exit,
}

pub fn run(options: &Options) {
    let title = format!("modranth {VERSION}");
    println!("{title:<36}not affiliated with Modrinth");
    loop {
        let state = commands::state(options);
        let entries = entries(&state);
        println!("\n  {:<15}{}", "Modrinth App", state.app);
        println!("  {:<15}{}\n", "modranth", state.modranth);
        for (number, (_, label)) in entries.iter().enumerate() {
            println!("  {}  {label}", number + 1);
        }
        let Some(choice) = choose(&entries) else {
            return;
        };
        println!();
        match act(choice, options) {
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
        Health::NoApp | Health::Newer => {}
        Health::Absent => add(Choice::Install, "Install"),
        Health::Older => add(Choice::Install, &format!("Update to {VERSION}")),
        Health::Good => {
            add(check.0, check.1);
            add(repair.0, repair.1);
        }
        Health::Broken => {
            add(repair.0, repair.1);
            add(check.0, check.1);
        }
    }
    if state.installed {
        add(Choice::Uninstall, "Uninstall");
        let label = if state.safe_start {
            "Turn modranth on again"
        } else {
            "Turn modranth off without uninstalling it"
        };
        add(Choice::SafeStart(!state.safe_start), label);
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

fn act(choice: Choice, options: &Options) -> Result<bool, Failure> {
    match choice {
        Choice::Install => commands::install(options)?,
        Choice::Repair => commands::repair(options)?,
        Choice::SafeStart(on) => commands::safe_start(options, on)?,
        Choice::Update => return Ok(!update::update(options)?),
        Choice::Uninstall => {
            let answer = console::ask("Remove modranth from the Modrinth App? (y/n) ");
            if matches!(answer.as_deref(), Some("y" | "yes")) {
                commands::uninstall(options)?;
                return Ok(false);
            }
            println!("Nothing was changed.");
        }
        Choice::Exit => std::process::exit(0),
    }
    Ok(true)
}
