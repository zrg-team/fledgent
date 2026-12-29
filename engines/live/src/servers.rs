//! What to call an MCP server that a client has started. Only its command line says it.
use crate::text::{base, short};

/// The name of the server that a command starts, if it looks like one.
pub fn server_name(args: &[String]) -> Option<String> {
    let at = args.iter().position(|a| a == "_builtin");
    if let Some(name) = at.and_then(|i| args.get(i + 1)) {
        return Some(name.clone());
    }
    let part = args.iter().skip(1).find(|a| a.to_lowercase().contains("mcp"))?;
    let path = part.replace('\\', "/");
    let named = path.split('/').find(|p| p.contains("mcp") && !p.starts_with('.'));
    let name = named.unwrap_or_else(|| base(part)).trim_start_matches('-');
    let name = name.split_whitespace().last().unwrap_or(name);
    let ends = [".js", ".mjs", ".cjs", ".ts", ".py", ".exe"];
    let name = ends.iter().find_map(|e| name.strip_suffix(e)).unwrap_or(name);
    Some(short(name.split('@').next().filter(|n| !n.is_empty()).unwrap_or(name), 60))
}
/// The name of the script that Python or Node runs, or of its folder when the name says nothing.
pub fn script_name(args: &[String]) -> Option<String> {
    const ENDS: [&str; 7] = [".pyz", ".py", ".mjs", ".cjs", ".js", ".ts", ".jar"];
    let path = args.iter().skip(1).find(|a| ENDS.iter().any(|e| a.ends_with(e)))?;
    let path = path.replace('\\', "/");
    let mut parts = path.rsplit('/');
    let file = parts.next()?;
    let name = ENDS.iter().find_map(|e| file.strip_suffix(e)).unwrap_or(file);
    let dull = |n: &&str| {
        !["index", "main", "__main__", "server", "cli", "app", "dist", "build", "src", "bin", "lib"]
            .contains(n)
    };
    let name = [name].into_iter().chain(parts).find(dull).filter(|n| !n.is_empty())?;
    Some(short(name, 60))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_a_server_by_its_script() {
        let name =
            |line: &str| script_name(&line.split(' ').map(str::to_owned).collect::<Vec<_>>());
        let own = r"python -ISB -X utf8 C:\x\freehand.pyz C:\repo claude";
        assert_eq!(name(own).as_deref(), Some("freehand"));
        assert_eq!(name("node /a/weather/dist/index.js").as_deref(), Some("weather"));
        assert_eq!(name("tool --stdio"), None);
    }
    #[test]
    fn names_servers() {
        let name =
            |args: &[&str]| server_name(&args.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(
            name(&["npx", "-y", "chrome-devtools-mcp@latest"]).as_deref(),
            Some("chrome-devtools-mcp")
        );
        assert_eq!(
            name(&["node", r"C:\x\mcp-server-git\index.js"]).as_deref(),
            Some("mcp-server-git")
        );
        assert_eq!(
            name(&["node", "cli.mjs", "_builtin", "repo-graph"]).as_deref(),
            Some("repo-graph")
        );
        assert_eq!(name(&["python", "/x/my_mcp.py"]).as_deref(), Some("my_mcp"));
        assert_eq!(name(&["node", "server.js"]), None);
    }
}
