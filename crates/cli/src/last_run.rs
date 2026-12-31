struct Run<'a> {
    time: &'a str,
    pid: &'a str,
    start: &'a str,
    steps: Vec<&'a str>,
}

impl<'a> Run<'a> {
    fn has(&self, text: &str) -> bool {
        self.steps.iter().any(|step| step.contains(text))
    }

    fn loaded(&self) -> bool {
        self.has(" script_registered ") || self.has(" add_script_done hr=0x00000000 ")
    }

    fn stopped(&self) -> bool {
        ["skipped", "failed", " script_loaded "]
            .iter()
            .any(|text| self.has(text))
    }

    fn version(&self) -> &'a str {
        self.steps
            .iter()
            .find_map(|step| step.split_once(" app_version="))
            .and_then(|(_, rest)| rest.split(' ').next())
            .filter(|version| *version != "null")
            .unwrap_or("unknown")
    }

    fn when(&self) -> String {
        self.time.get(..16).unwrap_or(self.time).replace('T', " ") + " UTC"
    }
}

fn runs(log: &str) -> Vec<Run<'_>> {
    let mut runs: Vec<Run> = Vec::new();
    for line in log.lines() {
        let mut words = line.split(' ');
        let (Some(time), Some(pid), Some(third)) = (words.next(), words.next(), words.next())
        else {
            continue;
        };
        if third.starts_with("ppid=") {
            runs.push(Run {
                time,
                pid,
                start: line,
                steps: Vec::new(),
            });
        } else if let Some(run) = runs.iter_mut().rev().find(|run| run.pid == pid) {
            run.steps.push(line);
        }
    }
    runs.retain(|run| {
        !run.start.contains(" skipped: helper ")
            && (run.loaded()
                || !run.steps.iter().any(|step| {
                    step.contains(" single_instance_mutex ") && step.ends_with(" present")
                }))
    });
    runs
}

pub fn loaded_since(log: &str, time: &str) -> Option<bool> {
    let runs = runs(log);
    let last = runs.last().filter(|run| run.time >= time)?;
    if last.loaded() {
        Some(true)
    } else {
        last.stopped().then_some(false)
    }
}

pub fn describe(log: &str) -> Option<String> {
    let runs = runs(log);
    let last = runs.last()?;
    let when = last.when();
    Some(if last.loaded() {
        format!(
            "Modranth last ran on {when} for app version {}, and the modules were loaded.",
            last.version()
        )
    } else if last.start.contains(" skipped: safe start ") {
        format!("Modranth last ran on {when} with safe start on, so the modules were not loaded.")
    } else if last.start.contains(" skipped: paused") {
        format!(
            "Modranth last ran on {when} and had paused itself, so the modules were not loaded."
        )
    } else if last.stopped() {
        format!(
            "Modranth last ran on {when} for app version {}, but the modules were not loaded.",
            last.version()
        )
    } else {
        let before = runs.iter().rev().find(|run| run.loaded()).map_or_else(
            || "never loaded before".to_owned(),
            |run| {
                format!(
                    "last loaded on {} for app version {}",
                    run.when(),
                    run.version()
                )
            },
        );
        format!(
            "Modranth last ran on {when} without loading the modules, which is normal if the app was already open; they were {before}."
        )
    })
}
