use crate::json_string;

const MESSAGE_START: &str = r#"["modranth:graphics","#;
const PROGRAM_LIMIT: usize = 4096;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Choice {
    None,
    Windows,
    Saving,
    Strong,
    Other,
}

impl Choice {
    pub fn name(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Windows => "0",
            Self::Saving => "1",
            Self::Strong => "2",
            Self::Other => "other",
        }
    }

    pub fn from_name(name: &str) -> Self {
        [Self::None, Self::Windows, Self::Saving, Self::Strong]
            .into_iter()
            .find(|choice| choice.name() == name)
            .unwrap_or(Self::Other)
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct GraphicsQuestion<'a> {
    pub choose: Option<Choice>,
    pub program: &'a str,
}

pub struct Cards {
    pub strong: String,
    pub weak: String,
    pub way: &'static str,
}

pub fn graphics_question(json: &str) -> Option<GraphicsQuestion<'_>> {
    let rest = json.strip_prefix(MESSAGE_START)?.strip_suffix("\"]")?;
    let (word, program) = rest.strip_prefix('"')?.split_once("\",\"")?;
    let is_hex = program.len() <= PROGRAM_LIMIT
        && program.len().is_multiple_of(4)
        && program.bytes().all(|byte| byte.is_ascii_hexdigit());
    if !is_hex {
        return None;
    }
    let choose = match (word, Choice::from_name(word)) {
        ("ask", _) => None,
        (_, Choice::Other) => return None,
        (_, choice) => Some(choice),
    };
    Some(GraphicsQuestion { choose, program })
}

impl GraphicsQuestion<'_> {
    pub fn program_name(&self) -> Option<String> {
        let units = self
            .program
            .as_bytes()
            .chunks(4)
            .map(|unit| u16::from_str_radix(std::str::from_utf8(unit).ok()?, 16).ok())
            .collect::<Option<Vec<_>>>()?;
        String::from_utf16(&units).ok()
    }

    pub fn answer(&self, cards: Option<&Cards>, choice: Choice) -> String {
        let cards = cards.map_or_else(
            || "null".to_owned(),
            |cards| {
                format!(
                    "{{strong:{},weak:{},way:{}}}",
                    json_string(&cards.strong),
                    json_string(&cards.weak),
                    json_string(cards.way)
                )
            },
        );
        format!(
            "window.dispatchEvent(new CustomEvent('modranth:graphics',{{detail:{{program:'{}',choice:'{}',cards:{cards}}}}}))",
            self.program,
            choice.name()
        )
    }
}
