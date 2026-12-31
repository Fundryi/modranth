#[cfg(target_os = "linux")]
mod linux;
#[cfg(windows)]
pub mod windows;

use serde_json::{Value, json};

#[cfg(not(target_os = "macos"))]
pub struct Cards {
    strong: String,
    weak: String,
    way: &'static str,
}

#[cfg(not(target_os = "macos"))]
impl Cards {
    fn told(&self) -> Value {
        json!({"strong": self.strong, "weak": self.weak, "way": self.way})
    }
}

#[cfg(windows)]
pub fn answer(question: &Value) -> Value {
    windows::cards().map_or_else(
        || json!({"cards": null}),
        |cards| windows::answer(question, cards.told()),
    )
}

#[cfg(target_os = "linux")]
pub fn answer(_question: &Value) -> Value {
    json!({"cards": linux::cards().map(|cards| cards.told())})
}

#[cfg(target_os = "macos")]
pub fn answer(_question: &Value) -> Value {
    json!({"cards": null})
}
