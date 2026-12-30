//! The picture: the character of Fledgent, with a dot while a session needs the user or works.
use tray_icon::Icon;

/// Windows shows it in 16 to 32 points. A Mac and Linux make a larger one smaller.
#[cfg(windows)]
const PICTURE: (&[u8], usize) = (include_bytes!("../pictures/32.rgba"), 32);
#[cfg(not(windows))]
const PICTURE: (&[u8], usize) = (include_bytes!("../pictures/64.rgba"), 64);

/// For a notification.
#[cfg(windows)]
pub const LARGE: (&[u8], usize) = (include_bytes!("../pictures/64.rgba"), 64);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mood {
    Quiet,
    Working,
    Waiting,
}
impl Mood {
    fn color(self) -> Option<[u8; 3]> {
        match self {
            Mood::Quiet => None,
            Mood::Working => Some([0x3f, 0xc9, 0xa0]),
            Mood::Waiting => Some([0xff, 0x9a, 0x3c]),
        }
    }
}

/// A dot at the lower right, with a gap around it so that it stands apart from the character.
fn draw(picture: &[u8], size: usize, color: [u8; 3]) -> Vec<u8> {
    let mut picture = picture.to_vec();
    let full = size as f32;
    let (radius, gap) = (full * 0.21, full * 0.07);
    let middle = full - radius - 0.5;
    for (i, point) in picture.chunks_exact_mut(4).enumerate() {
        let (x, y) = ((i % size) as f32 + 0.5, (i / size) as f32 + 0.5);
        let far = (x - middle).hypot(y - middle);
        // How much of the point the dot has, so that its edge is smooth.
        let dot = (radius - far + 0.5).clamp(0.0, 1.0);
        let free = (radius + gap - far + 0.5).clamp(0.0, 1.0);
        let below = f32::from(point[3]) * (1.0 - free);
        let all = 255.0 * dot + below * (1.0 - dot);
        if free > 0.0 && all > 0.0 {
            for (old, new) in point.iter_mut().zip(color) {
                let mixed = f32::from(new) * 255.0 * dot + f32::from(*old) * below * (1.0 - dot);
                *old = (mixed / all).round() as u8;
            }
        }
        point[3] = all.round() as u8;
    }
    picture
}
pub fn icon(mood: Mood) -> Option<Icon> {
    let (picture, size) = PICTURE;
    let picture = match mood.color() {
        None => picture.to_vec(),
        Some(color) => draw(picture, size, color),
    };
    Icon::from_rgba(picture, size as u32, size as u32).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn there_is_a_picture_for_every_mood() {
        for mood in [Mood::Quiet, Mood::Working, Mood::Waiting] {
            assert!(icon(mood).is_some(), "{mood:?}");
        }
    }
    #[test]
    fn the_dot_is_only_in_its_corner() {
        let (picture, size) = PICTURE;
        let with = draw(picture, size, [1, 2, 3]);
        assert_eq!(with[..size * size], picture[..size * size], "the upper quarter stays");
        let middle = (size as f32 * 0.79 - 0.5) as usize;
        let at = (middle * size + middle) * 4;
        assert_eq!(with[at..at + 4], [1, 2, 3, 255]);
    }
}
