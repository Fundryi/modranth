use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Mutex, OnceLock};
use std::thread;

use super::system;
use crate::platform::{ASSET, sha256};

const CHANGELOG: &str = concat!(
    "# Changelog\n\n## Next\n\n- Soon.\n\n## 99.0.0\n\n- **New.** One.\n\n## ",
    env!("CARGO_PKG_VERSION"),
    "\n\n- Two.\n\n## 0.0.1\n\n- Three.\n"
);

#[derive(Clone)]
pub enum Site {
    Offline,
    Release {
        tag: String,
        sums: String,
        asset: Option<Vec<u8>>,
    },
}

impl Site {
    pub fn release(version: &str, program: &[u8]) -> Self {
        let asset = system::pack(program);
        Self::Release {
            tag: format!("tag/v{version}"),
            sums: format!("{}  {ASSET}\n", sha256(&asset).unwrap()),
            asset: Some(asset),
        }
    }

    fn answer(&self, target: &str) -> Option<Vec<u8>> {
        let Self::Release { tag, sums, asset } = self else {
            return None;
        };
        let (head, body) = if target.ends_with("/latest") {
            let place = format!("302 Found\r\nLocation: {}/{tag}", releases());
            (place, &[][..])
        } else if target.ends_with("/SHA256SUMS") {
            ("200 OK".to_owned(), sums.as_bytes())
        } else if target.ends_with("/CHANGELOG.md") {
            ("200 OK".to_owned(), CHANGELOG.as_bytes())
        } else if let Some(asset) = asset {
            ("200 OK".to_owned(), &asset[..])
        } else {
            ("404 Not Found".to_owned(), &[][..])
        };
        let length = body.len();
        let head =
            format!("HTTP/1.1 {head}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n");
        Some([head.as_bytes(), body].concat())
    }
}

static SITE: Mutex<Site> = Mutex::new(Site::Offline);

pub fn publish(site: Site) {
    *SITE.lock().unwrap() = site;
}

pub fn releases() -> &'static str {
    static ADDRESS: OnceLock<String> = OnceLock::new();
    ADDRESS.get_or_init(|| {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}/releases", listener.local_addr().unwrap());
        thread::spawn(move || listener.incoming().flatten().for_each(serve));
        address
    })
}

fn serve(mut stream: TcpStream) {
    let mut asked = Vec::new();
    let mut buffer = [0; 1024];
    while !asked.windows(4).any(|end| end == b"\r\n\r\n") {
        match stream.read(&mut buffer) {
            Ok(read) if read > 0 => asked.extend_from_slice(&buffer[..read]),
            _ => return,
        }
    }
    let asked = String::from_utf8_lossy(&asked).into_owned();
    let target = asked.split(' ').nth(1).unwrap_or_default();
    let site = SITE.lock().unwrap().clone();
    if let Some(answer) = site.answer(target) {
        let _ = stream.write_all(&answer);
    }
}
