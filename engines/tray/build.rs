//! Windows shows the name and the picture of the program above its notifications.
fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    #[cfg(windows)]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let version = env!("CARGO_PKG_VERSION");
        let icon = std::path::absolute("../../apps/desktop/src-tauri/icons/icon.ico").unwrap();
        println!("cargo:rerun-if-changed={}", icon.display());
        let text = format!(
            r#"#pragma code_page(65001)
1 ICON "{}"
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
BEGIN
  BLOCK "StringFileInfo" BEGIN BLOCK "040904b0" BEGIN
    VALUE "FileDescription", "Fledgent"
    VALUE "FileVersion", "{version}"
    VALUE "ProductName", "Fledgent"
    VALUE "ProductVersion", "{version}"
  END END
  BLOCK "VarFileInfo" BEGIN VALUE "Translation", 0x409, 1200 END
END
"#,
            icon.display().to_string().replace('\\', "\\\\"),
            numbers = version.split('-').next().unwrap().replace('.', ","),
        );
        let file = std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("about.rc");
        std::fs::write(&file, text).unwrap();
        embed_resource::compile(&file, embed_resource::NONE).manifest_optional().unwrap();
    }
}
