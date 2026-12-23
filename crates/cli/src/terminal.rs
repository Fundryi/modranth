use crate::Options;
use crate::commands::find_app;
use crate::engine::{Engine, Reporter, Step};
use crate::failure::Failure;
use crate::record::Record;
use crate::report;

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

pub fn status(engine: &dyn Engine, options: &Options) -> Result<(), Failure> {
    if options.dry_run {
        let app = find_app(options, None)?;
        println!("{}", report::app_only(&app));
        println!("Dry run: only looked up the app.");
        return Ok(());
    }
    println!("{}", engine.report(options));
    find_app(options, Record::read(&options.home).as_ref())
        .map(|_| ())
        .map_err(|f| Failure::new(f.code, "The app check failed, see above."))
}
