#![cfg(windows)]

mod attach;
mod auto_update;
mod calm_history;
mod com;
mod door;
mod hook;
mod iat;
mod log;
mod mail;
mod messages;
mod pipe;

include!(concat!(env!("OUT_DIR"), "/forwarders.rs"));

pub const PROXY_NAME: &str = env!("MODRANTH_PROXY_NAME");

const VERSION_TAG: &str = concat!("modranth-hook-version=", env!("CARGO_PKG_VERSION"), ";");

#[used]
#[unsafe(link_section = ".rdata$modranth")]
static VERSION_MARKER: [u8; VERSION_TAG.len()] = *VERSION_TAG.as_bytes().first_chunk().unwrap();

extern "C" fn on_process_attach() {
    attach::on_process_attach();
}

#[used]
#[unsafe(link_section = ".CRT$XCU")]
static PROCESS_ATTACH: extern "C" fn() = on_process_attach;

extern "C" fn at_process_end() {
    hook_core::guard::at_end();
}

#[used]
#[unsafe(link_section = ".CRT$XTU")]
static PROCESS_END: extern "C" fn() = at_process_end;
