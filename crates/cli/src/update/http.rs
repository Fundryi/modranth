use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::OnceLock;
use std::sync::mpsc::{self, RecvTimeoutError, SyncSender};
use std::thread;
use std::time::{Duration, Instant};

use ureq::http::header::LOCATION;
use ureq::http::{Response, Uri};
use ureq::tls::{RootCerts, TlsConfig};
use ureq::{Agent, Body};

use crate::failure::{Failure, IoContext};
use crate::release::TEST_BUILD;

const CONNECT_LIMIT: Duration = Duration::from_secs(10);
const QUESTION_LIMIT: Duration = Duration::from_secs(20);
const STALL_LIMIT: Duration = Duration::from_secs(30);
const SLOWEST_BYTES_PER_SECOND: u64 = 1000;
const REDIRECTS: usize = 5;
const CANCEL_CHECK: Duration = Duration::from_millis(100);
const WAITING_CHUNKS: usize = 16;

pub enum Trouble {
    Unreachable,
    Refused,
    Cancelled,
    Disk(Failure),
}

pub fn redirect_target(url: &str) -> Result<Option<String>, Trouble> {
    let answer = get(url, Some(QUESTION_LIMIT))?;
    Ok(location(&answer))
}

pub fn text(url: &str, size_limit: u64) -> Result<String, Trouble> {
    let mut answer = get(url, Some(QUESTION_LIMIT))?;
    if !answer.status().is_success() {
        return Err(Trouble::Refused);
    }
    let body = answer.body_mut().with_config().limit(size_limit);
    body.read_to_string().map_err(|_| Trouble::Unreachable)
}

pub fn unless_cancelled<T: Send + 'static>(
    cancelled: &dyn Fn() -> bool,
    job: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    let (answer, answers) = mpsc::sync_channel(1);
    thread::spawn(move || answer.send(job()));
    next(&answers, cancelled)
}

fn next<T>(from: &mpsc::Receiver<T>, cancelled: &dyn Fn() -> bool) -> Option<T> {
    while !cancelled() {
        match from.recv_timeout(CANCEL_CHECK) {
            Ok(value) => return Some(value),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return None,
        }
    }
    None
}

pub fn save(
    url: &str,
    path: &Path,
    size_limit: u64,
    cancelled: &dyn Fn() -> bool,
) -> Result<(), Trouble> {
    let mut file = File::create(path)
        .at("write", path)
        .map_err(Trouble::Disk)?;
    let (chunk, chunks) = mpsc::sync_channel(WAITING_CHUNKS);
    let url = url.to_owned();
    thread::spawn(move || {
        let end = load(url, size_limit, &chunk).map(|()| Vec::new());
        let _ = chunk.send(end);
    });
    loop {
        let data = next(&chunks, cancelled).ok_or(Trouble::Cancelled)??;
        if data.is_empty() {
            return Ok(());
        }
        file.write_all(&data)
            .at("write", path)
            .map_err(Trouble::Disk)?;
    }
}

type Chunk = Result<Vec<u8>, Trouble>;

fn load(mut url: String, size_limit: u64, chunk: &SyncSender<Chunk>) -> Result<(), Trouble> {
    for _ in 0..=REDIRECTS {
        let answer = get(&url, None)?;
        if answer.status().is_redirection() {
            url = location(&answer).ok_or(Trouble::Refused)?;
        } else if answer.status().is_success() {
            return pass_on(answer, size_limit, chunk);
        } else {
            return Err(Trouble::Refused);
        }
    }
    Err(Trouble::Refused)
}

fn pass_on(
    answer: Response<Body>,
    size_limit: u64,
    chunk: &SyncSender<Chunk>,
) -> Result<(), Trouble> {
    let mut body = answer.into_body().into_reader();
    let mut buffer = [0; 64 * 1024];
    let mut size = 0;
    let mut recent = 0;
    let mut since = Instant::now();
    loop {
        let read = body.read(&mut buffer).map_err(|_| Trouble::Unreachable)?;
        if read == 0 {
            return Ok(());
        }
        size += read as u64;
        recent += read as u64;
        if size > size_limit {
            return Err(Trouble::Refused);
        }
        if since.elapsed() >= STALL_LIMIT {
            if recent < SLOWEST_BYTES_PER_SECOND * since.elapsed().as_secs() {
                return Err(Trouble::Unreachable);
            }
            recent = 0;
            since = Instant::now();
        }
        if chunk.send(Ok(buffer[..read].to_vec())).is_err() {
            return Ok(());
        }
    }
}

fn location(answer: &Response<Body>) -> Option<String> {
    let target = answer.headers().get(LOCATION)?.to_str().ok()?;
    Some(target.to_owned())
}

fn get(url: &str, limit: Option<Duration>) -> Result<Response<Body>, Trouble> {
    if !allowed(url) {
        return Err(Trouble::Refused);
    }
    agent()
        .get(url)
        .config()
        .timeout_global(limit)
        .build()
        .call()
        .map_err(|_| Trouble::Unreachable)
}

fn allowed(url: &str) -> bool {
    let Ok(uri) = url.parse::<Uri>() else {
        return false;
    };
    let host = uri.host().unwrap_or_default();
    TEST_BUILD
        || uri.scheme_str() == Some("https")
            && (host == "github.com" || host.ends_with(".githubusercontent.com"))
}

fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        Agent::config_builder()
            .https_only(!TEST_BUILD)
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .timeout_resolve(Some(CONNECT_LIMIT))
            .timeout_connect(Some(CONNECT_LIMIT))
            .timeout_recv_response(Some(STALL_LIMIT))
            .timeout_per_read(Some(STALL_LIMIT))
            .user_agent("modranth")
            .tls_config(tls())
            .build()
            .new_agent()
    })
}

#[cfg(target_os = "linux")]
fn tls() -> TlsConfig {
    let provider = rustls::crypto::aws_lc_rs::default_provider();
    TlsConfig::builder()
        .root_certs(RootCerts::PlatformVerifier)
        .unversioned_rustls_crypto_provider(provider.into())
        .build()
}

#[cfg(not(target_os = "linux"))]
fn tls() -> TlsConfig {
    TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::NativeTls)
        .root_certs(RootCerts::PlatformVerifier)
        .build()
}
