fn main() {
    let words = std::env::args_os().skip(1).map(|word| word.to_string_lossy().into_owned());
    std::process::exit(fledgent_app::command::main(words.collect()))
}
