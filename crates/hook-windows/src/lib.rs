#![cfg(windows)]

mod attach;
mod com;
mod hook;
mod iat;
mod log;

include!(concat!(env!("OUT_DIR"), "/forwarders.rs"));

pub const PROXY_NAME: &str = env!("MODRANTH_PROXY_NAME");

extern "C" fn on_process_attach() {
    attach::on_process_attach();
}

#[used]
#[unsafe(link_section = ".CRT$XCU")]
static PROCESS_ATTACH: extern "C" fn() = on_process_attach;
