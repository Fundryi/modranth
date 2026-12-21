#![cfg(windows)]

mod attach;

include!(concat!(env!("OUT_DIR"), "/forwarders.rs"));

pub const PROXY_NAME: &str = env!("MODRANTH_PROXY_NAME");

extern "C" fn on_process_attach() {
    let _ = std::panic::catch_unwind(attach::on_process_attach);
}

#[used]
#[unsafe(link_section = ".CRT$XCU")]
static PROCESS_ATTACH: extern "C" fn() = on_process_attach;
