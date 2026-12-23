use std::ops::Range;

const FAT_MAGIC: [u8; 4] = [0xca, 0xfe, 0xba, 0xbe];
const THIN_MAGIC: [u8; 4] = [0xcf, 0xfa, 0xed, 0xfe];
const FAT_HEADER: usize = 8;
const FAT_ENTRY: usize = 20;
const HEADER: usize = 32;
const COMMAND_COUNT: usize = 16;
const COMMAND_SIZE: usize = 20;
const SEGMENT: u32 = 0x19;
const SEGMENT_SECTIONS: usize = 64;
const SEGMENT_HEADER: usize = 72;
const SECTION: usize = 80;
const SECTION_OFFSET: usize = 48;
const WEAK_LIBRARY: u32 = 0x8000_0018;
const LIBRARY_HEADER: usize = 24;
const LIBRARY_VERSION: u32 = 0x1_0000;

pub fn is_program(image: &[u8]) -> bool {
    image.starts_with(&FAT_MAGIC) || image.starts_with(&THIN_MAGIC)
}

struct Slice {
    start: usize,
    count: u32,
    commands: Range<usize>,
    first_section: usize,
    weak_libraries: Vec<String>,
}

pub fn weak_libraries(image: &[u8]) -> Option<Vec<Vec<String>>> {
    let slices = slices(image)?;
    Some(slices.into_iter().map(|s| s.weak_libraries).collect())
}

pub fn add_weak_library(image: &mut [u8], library: &str) -> Option<()> {
    let command = weak_command(library)?;
    let slices = slices(image)?;
    let places: Vec<Range<usize>> = slices
        .iter()
        .map(|slice| {
            let place = slice.commands.end..slice.commands.end + command.len();
            let free = place.end <= slice.first_section
                && image.get(place.clone())?.iter().all(|&b| b == 0);
            free.then_some(place)
        })
        .collect::<Option<_>>()?;
    for (slice, place) in slices.iter().zip(places) {
        let size = u32::try_from(place.end - slice.commands.start).ok()?;
        image.get_mut(place)?.copy_from_slice(&command);
        write(image, slice.start + COMMAND_COUNT, slice.count + 1)?;
        write(image, slice.start + COMMAND_SIZE, size)?;
    }
    Some(())
}

fn weak_command(library: &str) -> Option<Vec<u8>> {
    let size = (LIBRARY_HEADER + library.len() + 1).next_multiple_of(8);
    let mut command = Vec::with_capacity(size);
    for word in [
        WEAK_LIBRARY,
        u32::try_from(size).ok()?,
        u32::try_from(LIBRARY_HEADER).ok()?,
        0,
        LIBRARY_VERSION,
        LIBRARY_VERSION,
    ] {
        command.extend(word.to_le_bytes());
    }
    command.extend(library.as_bytes());
    command.resize(size, 0);
    Some(command)
}

fn slices(image: &[u8]) -> Option<Vec<Slice>> {
    if image.starts_with(&THIN_MAGIC) {
        return Some(vec![slice(image, 0)?]);
    }
    if !image.starts_with(&FAT_MAGIC) {
        return None;
    }
    let number = |at: usize| Some(u32::from_be_bytes(bytes(image, at)?) as usize);
    let count = number(4)?;
    (count > 0).then_some(())?;
    (0..count)
        .map(|i| slice(image, number(FAT_HEADER + i * FAT_ENTRY + 8)?))
        .collect()
}

fn slice(image: &[u8], start: usize) -> Option<Slice> {
    if image.get(start..start + 4)? != THIN_MAGIC {
        return None;
    }
    let count = read(image, start + COMMAND_COUNT)?;
    let first = start + HEADER;
    let end = first.checked_add(read(image, start + COMMAND_SIZE)? as usize)?;
    let mut first_section = usize::MAX;
    let mut weak_libraries = Vec::new();
    let mut at = first;
    for _ in 0..count {
        let kind = read(image, at)?;
        let size = read(image, at + 4)? as usize;
        let command = image.get(at..at.checked_add(size)?)?;
        if size < 8 || at + size > end {
            return None;
        }
        if kind == SEGMENT {
            for section in 0..read(command, SEGMENT_SECTIONS)? as usize {
                let offset = read(command, SEGMENT_HEADER + section * SECTION + SECTION_OFFSET)?;
                if offset != 0 {
                    first_section = first_section.min(start + offset as usize);
                }
            }
        } else if kind == WEAK_LIBRARY {
            let name = command.get(read(command, 8)? as usize..)?;
            let name = name.split(|&b| b == 0).next()?;
            weak_libraries.push(String::from_utf8_lossy(name).into_owned());
        }
        at += size;
    }
    (at == end).then_some(Slice {
        start,
        count,
        commands: first..end,
        first_section,
        weak_libraries,
    })
}

fn bytes(image: &[u8], at: usize) -> Option<[u8; 4]> {
    image.get(at..at.checked_add(4)?)?.try_into().ok()
}

fn read(image: &[u8], at: usize) -> Option<u32> {
    bytes(image, at).map(u32::from_le_bytes)
}

fn write(image: &mut [u8], at: usize, value: u32) -> Option<()> {
    image
        .get_mut(at..at + 4)?
        .copy_from_slice(&value.to_le_bytes());
    Some(())
}

#[cfg(test)]
mod tests {
    use super::{add_weak_library, weak_libraries};

    const LIBRARY: &str = "/Applications/A folder with a long name/libmodranth.dylib";

    fn program(room: usize) -> Vec<u8> {
        let mut image = vec![0xcf, 0xfa, 0xed, 0xfe];
        image.resize(16, 0);
        image.extend(1u32.to_le_bytes());
        image.extend(152u32.to_le_bytes());
        image.resize(32, 0);
        image.extend(0x19u32.to_le_bytes());
        image.extend(152u32.to_le_bytes());
        image.resize(32 + 64, 0);
        image.extend(1u32.to_le_bytes());
        image.resize(32 + 72 + 48, 0);
        image.extend(u32::try_from(184 + room).unwrap().to_le_bytes());
        image.resize(184 + room, 0);
        image.extend([7; 16]);
        image
    }

    #[test]
    fn adds_the_library_without_moving_the_code() {
        let mut image = program(152);
        add_weak_library(&mut image, LIBRARY).unwrap();
        assert_eq!(weak_libraries(&image), Some(vec![vec![LIBRARY.to_owned()]]));
        assert_eq!(image.len(), program(152).len());
        assert_eq!(image[184 + 152..], [7; 16]);
    }

    #[test]
    fn changes_nothing_without_room() {
        let mut image = program(72);
        assert_eq!(add_weak_library(&mut image, LIBRARY), None);
        assert_eq!(image, program(72));
        assert_eq!(weak_libraries(b"MZ"), None);
    }
}
