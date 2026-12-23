use std::io::{self, IsTerminal};

use crate::release::TEST_BUILD;

pub fn is_interactive() -> bool {
    (io::stdin().is_terminal() && io::stdout().is_terminal())
        || (TEST_BUILD && std::env::var_os("MODRANTH_TEST_TERMINAL").is_some())
}
