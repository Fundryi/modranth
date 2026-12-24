use std::f32::consts::TAU;
use std::ops::Range;
use std::time::Duration;

use slint::{ComponentHandle, Image, Rgb8Pixel, SharedPixelBuffer, Timer, TimerMode};

use super::ui::{MainWindow, Scenery, Theme};

const NIGHT: &[u8] = include_bytes!("world/night.bin");
const DAY: &[u8] = include_bytes!("world/day.bin");
const NIGHT_GLOW: [u8; 3] = [153, 92, 197];
const DAY_GLOW: [u8; 3] = [203, 165, 228];
const PICTURE_TIME: Duration = Duration::from_millis(50);
const PICTURES: usize = 320;
const TONE: usize = 6;
const CELL_WIDTH: f32 = 5.0;
const CELL_HEIGHT: f32 = 9.2;
const UNITS: [usize; 2] = [6, 11];

const ISLES: [Isle; 4] = [
    Isle {
        units: 0..238,
        sway: 12.0,
        bob: 1.8,
    },
    Isle {
        units: 238..446,
        sway: 7.6,
        bob: 0.95,
    },
    Isle {
        units: 446..622,
        sway: 5.6,
        bob: 0.72,
    },
    Isle {
        units: 622..816,
        sway: 10.5,
        bob: 2.25,
    },
];

struct Isle {
    units: Range<usize>,
    sway: f32,
    bob: f32,
}

pub fn play(ui: &MainWindow) -> Timer {
    let timer = Timer::default();
    let mut world = None;
    show(ui, &mut world);
    let ui = ui.as_weak();
    timer.start(TimerMode::Repeated, PICTURE_TIME, move || {
        if let Some(ui) = ui.upgrade() {
            show(&ui, &mut world);
        }
    });
    timer
}

fn show(ui: &MainWindow, world: &mut Option<World>) {
    let theme = ui.global::<Theme>();
    let scale = ui.window().scale_factor();
    let look = Look {
        dark: theme.get_is_dark(),
        width: (ui.get_page_width() * scale).round() as usize,
        height: (ui.get_stage_height() * scale).round() as usize,
        scale,
    };
    if look.height == 0 || theme.get_high_contrast() || ui.window().is_minimized() {
        return;
    }
    match world {
        Some(world) if world.look == look => {
            if !theme.get_motion() {
                return;
            }
            world.step();
        }
        _ => *world = Some(World::new(look, &ui.global::<Scenery>())),
    }
    if let Some(world) = world {
        ui.set_world(Image::from_rgb8(world.picture()));
    }
}

#[derive(Clone, Copy, PartialEq)]
struct Look {
    dark: bool,
    width: usize,
    height: usize,
    scale: f32,
}

struct World {
    look: Look,
    columns: usize,
    cell_width: usize,
    cell_height: usize,
    left: usize,
    top: usize,
    tones: &'static [u8],
    shapes: Vec<u8>,
    cells: Vec<u8>,
    changes: &'static [u8],
    next: usize,
    sky: SharedPixelBuffer<Rgb8Pixel>,
    isles: Layer<4>,
    glow: Layer<1>,
    time: usize,
}

impl World {
    fn new(look: Look, scenery: &Scenery) -> Self {
        let recording = if look.dark { NIGHT } else { DAY };
        let (head, rest) = recording.split_at(3);
        let [columns, rows, glyphs] = [head[0], head[1], head[2]].map(usize::from);
        let (tones, mut rest) = rest.split_at(256 * TONE);
        let cell_width =
            ((CELL_WIDTH * look.scale).round() as usize).max(look.width.div_ceil(columns));
        let cell_height =
            ((CELL_HEIGHT * look.scale).round() as usize).max(look.height.div_ceil(rows));
        let mut shapes = Vec::with_capacity(glyphs * cell_width * cell_height);
        for _ in 0..glyphs {
            let (strokes, after) = rest[1..].split_at(rest[0].into());
            shapes.extend(shape(strokes, cell_width, cell_height));
            rest = after;
        }
        let (cells, changes) = rest.split_at(columns * rows * 2);
        let size = [columns * cell_width, rows * cell_height];
        let (isles, glow) = if look.dark {
            (scenery.get_night_isles(), scenery.get_night_glow())
        } else {
            (scenery.get_day_isles(), scenery.get_day_glow())
        };
        let mut world = Self {
            look,
            columns,
            cell_width,
            cell_height,
            left: (size[0] - look.width) / 2,
            top: (size[1] - look.height) / 2,
            tones,
            shapes,
            cells: cells.to_vec(),
            changes,
            next: 0,
            sky: SharedPixelBuffer::new(look.width as u32, look.height as u32),
            isles: Layer::new(&isles, size, |[red, green, blue, cover]| {
                let part = |value| (u16::from(value) * u16::from(cover) / 255) as u8;
                [part(red), part(green), part(blue), cover]
            }),
            glow: Layer::new(&glow, size, |[light, ..]| [light]),
            time: 0,
        };
        world.paint(0..columns * rows);
        world
    }

    fn step(&mut self) {
        let size = &self.changes[self.next..self.next + 2];
        let start = self.next + 2;
        let end = start + usize::from(u16::from_le_bytes([size[0], size[1]]));
        let mut runs = &self.changes[start..end];
        let mut cell = 0;
        while let [skip, count, rest @ ..] = runs {
            let first = cell + usize::from(*skip);
            cell = first + usize::from(*count);
            let (new, rest) = rest.split_at((cell - first) * 2);
            self.cells[first * 2..cell * 2].copy_from_slice(new);
            self.paint(first..cell);
            runs = rest;
        }
        self.next = if end == self.changes.len() { 0 } else { end };
        self.time = (self.time + 1) % PICTURES;
    }

    fn paint(&mut self, cells: std::ops::Range<usize>) {
        let (width, height) = (self.cell_width, self.cell_height);
        let canvas = self.sky.make_mut_slice();
        for cell in cells {
            let [glyph, tone] = [self.cells[cell * 2], self.cells[cell * 2 + 1]].map(usize::from);
            let shape = &self.shapes[glyph * width * height..][..width * height];
            let tone = &self.tones[tone * TONE..][..TONE];
            for (at, cover) in shape.iter().enumerate() {
                let x = cell % self.columns * width + at % width;
                let y = cell / self.columns * height + at / width;
                let (Some(x), Some(y)) = (x.checked_sub(self.left), y.checked_sub(self.top)) else {
                    continue;
                };
                if x < self.look.width && y < self.look.height {
                    let mix = |channel: usize| {
                        let [ground, ink] = [tone[channel], tone[channel + 3]].map(u32::from);
                        let cover = u32::from(*cover);
                        ((ground * (255 - cover) + ink * cover) / 255) as u8
                    };
                    canvas[y * self.look.width + x] = Rgb8Pixel::new(mix(0), mix(1), mix(2));
                }
            }
        }
    }

    fn picture(&self) -> SharedPixelBuffer<Rgb8Pixel> {
        let mut picture = self.sky.clone();
        let turn = TAU * self.time as f32 / PICTURES as f32;
        let tint = if self.look.dark { NIGHT_GLOW } else { DAY_GLOW };
        let unit = [
            self.cell_width as f32 / UNITS[0] as f32,
            self.cell_height as f32 / UNITS[1] as f32,
        ];
        let rows = picture.make_mut_slice().chunks_exact_mut(self.look.width);
        let moved = ISLES.each_ref().map(|isle| {
            let own = isle.units.start as f32;
            Moved {
                columns: (isle.units.start as f32 * unit[0]) as usize
                    ..(isle.units.end as f32 * unit[0]) as usize,
                x: isle.sway * unit[0] * turn.sin(),
                y: isle.bob * unit[1] * (turn * 2.0 + own).sin(),
                breath: 0.86 + 0.14 * (turn * 4.0 + own).sin(),
            }
        });
        for (y, row) in rows.enumerate() {
            let place = [self.left, self.top + y, self.look.width];
            for isle in &moved {
                let wave = (y as f32 / unit[1] * 0.09 + turn * 9.0).sin();
                let light = ((isle.breath + 0.12 * wave).min(1.0) * 256.0) as u32;
                self.isles.each(isle, place, |x, own| {
                    if own[3] > 0 {
                        blend(row, x, |channel, under| {
                            own[channel] + under * (255 - own[3]) / 255
                        });
                    }
                });
                self.glow.each(isle, place, |x, [own]| {
                    let own = own * light / 256;
                    if own > 0 {
                        blend(row, x, |channel, under| {
                            (under * (255 - own) + u32::from(tint[channel]) * own) / 255
                        });
                    }
                });
            }
        }
        picture
    }
}

fn blend(row: &mut [Rgb8Pixel], x: usize, mix: impl Fn(usize, u32) -> u32) {
    let pixel = &mut row[x];
    let new = |channel, under| mix(channel, u32::from(under)).min(255) as u8;
    *pixel = Rgb8Pixel::new(new(0, pixel.r), new(1, pixel.g), new(2, pixel.b));
}

struct Moved {
    columns: Range<usize>,
    x: f32,
    y: f32,
    breath: f32,
}

struct Layer<const N: usize> {
    width: usize,
    pixels: Vec<[u8; N]>,
}

impl<const N: usize> Layer<N> {
    fn new(source: &Image, [width, height]: [usize; 2], own: impl Fn([u8; 4]) -> [u8; N]) -> Self {
        let source = source.to_rgba8().expect("the pictures are in the program");
        let [across, down] = [source.width(), source.height()].map(|size| size as usize);
        let from: Vec<_> = source
            .as_slice()
            .iter()
            .map(|p| own([p.r, p.g, p.b, p.a]))
            .collect();
        let place = |at: usize, new: usize, old: usize| {
            let spot =
                ((at as f32 + 0.5) * old as f32 / new as f32 - 0.5).clamp(0.0, old as f32 - 1.0);
            let first = (spot as usize).min(old - 2);
            (first, spot - first as f32)
        };
        let mut pixels = Vec::with_capacity(width * height);
        for y in 0..height {
            let (row, below) = place(y, height, down);
            for x in 0..width {
                let (column, beside) = place(x, width, across);
                let corners =
                    [0, 1, across, across + 1].map(|step| from[row * across + column + step]);
                pixels.push(mixed(&corners, beside, below));
            }
        }
        Self { width, pixels }
    }

    fn each(
        &self,
        isle: &Moved,
        [left, y, end]: [usize; 3],
        mut paint: impl FnMut(usize, [u32; N]),
    ) {
        let (from_x, from_y) = (left as f32 - isle.x, y as f32 - isle.y);
        let (row, first) = (from_y.floor(), from_x.floor());
        let [beside, below] = [from_x - first, from_y - row].map(|part| (part * 16.0) as u32);
        let weights = [
            (16 - beside) * (16 - below),
            beside * (16 - below),
            (16 - beside) * below,
            beside * below,
        ];
        let last = self.pixels.len() / self.width - 2;
        let start = (row as usize).min(last) * self.width;
        let upper = &self.pixels[start..start + self.width];
        let lower = &self.pixels[start + self.width..start + 2 * self.width];
        let first = first as isize;
        for column in isle.columns.start..isle.columns.end.min(self.width) - 1 {
            let x = column as isize - first;
            let corners = [
                upper[column],
                upper[column + 1],
                lower[column],
                lower[column + 1],
            ];
            if x < 0 || corners.iter().all(|corner| corner[N - 1] == 0) {
                continue;
            }
            if x as usize >= end {
                break;
            }
            paint(
                x as usize,
                std::array::from_fn(|channel| {
                    let sum: u32 = corners
                        .iter()
                        .zip(weights)
                        .map(|(corner, weight)| u32::from(corner[channel]) * weight)
                        .sum();
                    sum / 256
                }),
            );
        }
    }
}

fn mixed<const N: usize>(corners: &[[u8; N]; 4], beside: f32, below: f32) -> [u8; N] {
    std::array::from_fn(|channel| {
        let [a, b, c, d] = corners.map(|corner| f32::from(corner[channel]));
        let upper = a + (b - a) * beside;
        let lower = c + (d - c) * beside;
        (upper + (lower - upper) * below).round() as u8
    })
}

fn shape(strokes: &[u8], width: usize, height: usize) -> Vec<u8> {
    let (across, down) = (width as f32, height as f32);
    let weight = (across * 0.2).max(1.2);
    let edge = weight / 2.0 + across * 0.02;
    let point = |pair: &[u8; 2]| {
        let [x, y] = pair.map(|digit| f32::from(digit - b'0'));
        (
            edge + x / 4.0 * (across - 2.0 * edge),
            down * (0.07 + y / 8.0 * 0.88),
        )
    };
    let mut cover = vec![0; width * height];
    for stroke in strokes.split(|byte| *byte == b' ') {
        let points: Vec<_> = stroke.as_chunks::<2>().0.iter().map(point).collect();
        for ends in points.windows(2) {
            let ((x0, y0), (x1, y1)) = (ends[0], ends[1]);
            let (dx, dy) = (x1 - x0, y1 - y0);
            let length = dx * dx + dy * dy;
            let is_dot = length == 0.0;
            let reach = weight * if is_dot { 1.35 } else { 1.0 } / 2.0 + 0.5;
            for (at, value) in cover.iter_mut().enumerate() {
                let x = (at % width) as f32 + 0.5 - x0;
                let y = (at / width) as f32 + 0.5 - y0;
                let along = if is_dot {
                    0.0
                } else {
                    ((x * dx + y * dy) / length).clamp(0.0, 1.0)
                };
                let away = (x - along * dx).hypot(y - along * dy);
                *value = (*value).max(((reach - away).clamp(0.0, 1.0) * 255.0) as u8);
            }
        }
    }
    cover
}
