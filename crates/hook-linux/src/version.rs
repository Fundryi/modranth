use std::ffi::{c_int, c_void};
use std::os::unix::fs::MetadataExt;

const PREFIX: &[u8] = b"Environment\nApp version: ";
const MAX_VERSION: usize = 64;

pub struct AppVersion {
    pub text: String,
    pub source: &'static str,
}

pub fn app_version() -> Option<AppVersion> {
    let mut found = None;
    unsafe { libc::dl_iterate_phdr(Some(scan_executable), (&raw mut found).cast()) };
    found
        .map(|text| AppVersion {
            text,
            source: "diagnostics",
        })
        .or_else(fingerprint)
}

unsafe extern "C" fn scan_executable(
    info: *mut libc::dl_phdr_info,
    _size: usize,
    found: *mut c_void,
) -> c_int {
    unsafe {
        let headers =
            std::slice::from_raw_parts((*info).dlpi_phdr, usize::from((*info).dlpi_phnum));
        *found.cast::<Option<String>>() = headers
            .iter()
            .filter(|h| {
                h.p_type == libc::PT_LOAD && h.p_flags & (libc::PF_R | libc::PF_W) == libc::PF_R
            })
            .find_map(|h| {
                let start = ((*info).dlpi_addr + h.p_vaddr) as *const u8;
                version_in(std::slice::from_raw_parts(start, h.p_filesz as usize))
            });
    }
    1
}

fn version_in(data: &[u8]) -> Option<String> {
    let mut rest = data;
    loop {
        rest = rest.get(find(rest, PREFIX)? + PREFIX.len()..)?;
        let candidate = rest.get(..rest.len().min(MAX_VERSION + 1))?;
        let version = candidate
            .iter()
            .position(|&b| b == b'\n')
            .and_then(|end| std::str::from_utf8(&candidate[..end]).ok())
            .filter(|v| is_version(v));
        if let Some(version) = version {
            return Some(version.to_owned());
        }
    }
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    let hit = unsafe {
        libc::memmem(
            haystack.as_ptr().cast(),
            haystack.len(),
            needle.as_ptr().cast(),
            needle.len(),
        )
    };
    (!hit.is_null()).then(|| hit as usize - haystack.as_ptr() as usize)
}

fn is_version(text: &str) -> bool {
    let core_end = text.find(['-', '+']).unwrap_or(text.len());
    let (core, suffix) = text.split_at(core_end);
    let parts: Vec<&str> = core.split('.').collect();
    parts.len() == 3
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
        && suffix.len() != 1
        && suffix
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'+'))
}

fn fingerprint() -> Option<AppVersion> {
    let file = std::fs::metadata("/proc/self/exe").ok()?;
    Some(AppVersion {
        text: format!("linux-{}-{}", file.len(), file.mtime()),
        source: "fingerprint",
    })
}

#[cfg(test)]
mod tests {
    use super::version_in;

    fn read(data: &str) -> Option<String> {
        version_in(data.as_bytes())
    }

    #[test]
    fn reads_the_version_record_of_the_app() {
        assert_eq!(
            read("0.9.9 modrinth/theseus/1.2.3event Environment\nApp version: 0.25.0\nOS: "),
            Some("0.25.0".to_owned())
        );
        assert_eq!(
            read("Environment\nApp version: 1.0.0-beta.1+abc\n"),
            Some("1.0.0-beta.1+abc".to_owned())
        );
        assert_eq!(
            read("Environment\nApp version: {}\nEnvironment\nApp version: 0.25.1\n"),
            Some("0.25.1".to_owned())
        );
    }

    #[test]
    fn rejects_anything_else() {
        assert_eq!(read("modrinth/theseus/0.25.0event"), None);
        assert_eq!(read("Environment\nApp version: 0.25\n"), None);
        assert_eq!(read("Environment\nApp version: 0.25.0"), None);
        assert_eq!(read("Environment\nApp version: 0.25.0-\n"), None);
    }
}
