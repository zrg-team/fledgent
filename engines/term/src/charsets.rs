//! The old national character sets, as xterm.js knows them. The first one draws lines and boxes.

/// The letter that chooses a set, and what the set shows: each sign with the one it stands for.
const SETS: [(u8, &str); 16] = [
    (b'0', "`◆a▒b␉c␌d␍e␊f°g±h␤i␋j┘k┐l┌m└n┼o⎺p⎻q─r⎼s⎽t├u┤v┴w┬x│y≤z≥{π|≠}£~·"),
    (b'4', "#£@¾[i\\½]|{¨|f}¼~´"),
    (b'5', "[Ä\\Ö]Å^Ü`é{ä|ö}å~ü"),
    (b'6', "@Ä[Æ\\Ø]Å^Ü`ä{æ|ø}å~ü"),
    (b'7', "@É[Ä\\Ö]Å^Ü`é{ä|ö}å~ü"),
    (b'A', "#£"),
    (b'B', ""),
    (b'C', "[Ä\\Ö]Å^Ü`é{ä|ö}å~ü"),
    (b'R', "#£@à[°\\ç]§{é|ù}è~¨"),
    (b'Q', "@à[â\\ç]ê^î`ô{é|ù}è~û"),
    (b'K', "@§[Ä\\Ö]Ü{ä|ö}ü~ß"),
    (b'Y', "#£@§[°\\ç]é`ù{à|ò}è~ì"),
    (b'E', "@Ä[Æ\\Ø]Å^Ü`ä{æ|ø}å~ü"),
    (b'Z', "#£@§[¡\\Ñ]¿{°|ñ}ç"),
    (b'H', "@É[Ä\\Ö]Å^Ü`é{ä|ö}å~ü"),
    (b'=', "#ù@à[é\\ç]ê^î_è`ô{ä|ö}ü~û"),
];

/// Whether there is a set with this letter. `None` in it stands for plain letters.
pub fn find(letter: u8) -> Option<Option<u8>> {
    let known = SETS.iter().any(|(name, _)| *name == letter);
    known.then_some((letter != b'B').then_some(letter))
}

pub fn swap(set: u8, sign: char) -> char {
    let Some((_, pairs)) = SETS.iter().find(|(name, _)| *name == set) else { return sign };
    let mut signs = pairs.chars();
    while let (Some(from), Some(to)) = (signs.next(), signs.next()) {
        if from == sign {
            return to;
        }
    }
    sign
}
