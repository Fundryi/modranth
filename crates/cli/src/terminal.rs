use crate::Options;
use crate::commands::look_at_app;
use crate::engine::{Done, Engine, Reporter, Step};
use crate::failure::Failure;
use crate::record::Record;
use crate::report;

pub const NO_HINTS: &str = "MODRANTH_NO_HINTS";

pub struct Terminal;

impl Reporter for Terminal {
    fn step(&mut self, step: Step) {
        match step {
            Step::WaitingForApp => println!("Close the Modrinth App to go on."),
            Step::Downloading => println!("Downloading the new version ..."),
            Step::Checking | Step::Placing | Step::Removing => {}
        }
    }
}

fn hints<'a>(all: impl IntoIterator<Item = &'a String>) -> impl Iterator<Item = &'a String> {
    let wanted = std::env::var_os(NO_HINTS).is_none();
    all.into_iter().filter(move |_| wanted)
}

pub fn say(done: &Done) {
    println!("{done}");
    hints(&done.hints).for_each(|hint| println!("{hint}"));
}

pub fn complain(failure: &Failure) {
    eprintln!("{}", failure.message);
    hints(&failure.hint).for_each(|hint| eprintln!("{hint}"));
}

pub fn status(engine: &dyn Engine, options: &Options) -> Result<(), Failure> {
    if options.dry_run {
        let app = look_at_app(options, None)?;
        println!("{}", report::app_only(&app));
        println!("Dry run: only looked up the app.");
        return Ok(());
    }
    println!("{}", engine.report(options));
    look_at_app(options, Record::read(&options.home).as_ref())
        .map(|_| ())
        .map_err(|f| Failure::new(f.code, "The app check failed, see above."))
}
