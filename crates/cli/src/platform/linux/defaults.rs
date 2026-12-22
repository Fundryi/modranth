use super::entry::handler_for;

const SECTION: &str = "[Default Applications]";

pub fn handler(text: &str, kind: &str) -> Option<String> {
    let value = section(text).find_map(|line| {
        let (key, value) = line.split_once('=')?;
        (key.trim() == kind).then_some(value)
    })?;
    Some(
        value
            .split(';')
            .map(str::trim)
            .find(|id| !id.is_empty())
            .unwrap_or_default()
            .to_owned(),
    )
}

pub fn has_section(text: &str) -> bool {
    text.lines().any(|line| line.trim() == SECTION)
}

pub fn has_our_line(text: &str, kind: &str) -> bool {
    section(text).any(|line| line == our_line(kind))
}

pub fn add(text: &str, kinds: &[String]) -> String {
    let added: String = kinds.iter().map(|kind| our_line(kind) + "\n").collect();
    if !has_section(text) {
        let gap = if text.is_empty() { "" } else { "\n" };
        return format!("{SECTION}\n{added}{gap}{text}");
    }
    let mut out = String::new();
    let mut pending = Some(added);
    for line in text.split_inclusive('\n') {
        out.push_str(line);
        if line.trim() == SECTION
            && let Some(added) = pending.take()
        {
            if !line.ends_with('\n') {
                out.push('\n');
            }
            out.push_str(&added);
        }
    }
    out
}

pub fn remove(text: &str, kinds: &[String], drop_empty_section: bool) -> String {
    let ours: Vec<String> = kinds.iter().map(|kind| our_line(kind)).collect();
    let mut inside = false;
    let mut lines: Vec<&str> = text
        .split_inclusive('\n')
        .filter(|line| {
            let content = line.trim_end_matches(['\r', '\n']);
            if content.trim_start().starts_with('[') {
                inside = content.trim() == SECTION;
            }
            !(inside && ours.iter().any(|our| our == content))
        })
        .collect();
    if drop_empty_section
        && section(&lines.concat()).all(|line| line.trim().is_empty() || line.starts_with('#'))
        && let Some(header) = lines.iter().position(|line| line.trim() == SECTION)
    {
        lines.remove(header);
        if lines.get(header).is_some_and(|line| line.trim().is_empty()) {
            lines.remove(header);
        }
    }
    lines.concat()
}

pub fn our_line(kind: &str) -> String {
    format!("{kind}={};", handler_for(kind))
}

fn section(text: &str) -> impl Iterator<Item = &str> {
    let mut inside = false;
    text.lines().filter(move |line| {
        if line.trim_start().starts_with('[') {
            inside = line.trim() == SECTION;
            return false;
        }
        inside
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removing_our_lines_restores_the_users_file() {
        let kinds = ["x-scheme-handler/modrinth".to_owned(), "a/b".to_owned()];
        for original in [
            "",
            "[Default Applications]\ntext/html=web.desktop;\n",
            "# mine\n[Added Associations]\na/b=Modrinth App.desktop;\n",
            "[Added Associations]\nc/d=x.desktop\n\n[Default Applications]\n",
        ] {
            let changed = add(original, &kinds);
            assert_eq!(
                handler(&changed, "a/b").as_deref(),
                Some(handler_for("a/b"))
            );
            let restored = remove(&changed, &kinds, !has_section(original));
            assert_eq!(restored, original);
        }
        let edited = "[Default Applications]\na/b=other.desktop;Modrinth App.desktop;\n";
        assert_eq!(remove(edited, &kinds, true), edited);
    }
}
