//! What a repo is made of, from its own files. The answer only sorts a list that is already
//! on this machine and is never part of a request.
use serde_json::Value;
use std::{collections::BTreeSet, fs, path::Path};

/// A part of a stack, the packages that show it, and the words in names of skills for it.
const PACKAGES: &[(&str, &[&str], &str)] = &[
    ("React", &["react"], "react"),
    ("Next.js", &["next"], "next nextjs"),
    ("Vue", &["vue"], "vue"),
    ("Nuxt", &["nuxt"], "nuxt"),
    ("Svelte", &["svelte"], "svelte sveltekit"),
    ("Angular", &["@angular/core"], "angular"),
    ("Astro", &["astro"], "astro"),
    ("Tailwind", &["tailwindcss"], "tailwind tailwindcss"),
    ("three.js", &["three"], "threejs three"),
    ("GSAP", &["gsap"], "gsap"),
    ("Remotion", &["remotion"], "remotion"),
    ("Playwright", &["playwright", "@playwright/test"], "playwright"),
    ("Vitest", &["vitest"], "vitest"),
    ("Jest", &["jest"], "jest"),
    ("Storybook", &["storybook"], "storybook"),
    ("Prisma", &["prisma", "@prisma/client"], "prisma"),
    ("Drizzle", &["drizzle-orm"], "drizzle"),
    ("Supabase", &["@supabase/supabase-js", "supabase"], "supabase"),
    ("Firebase", &["firebase", "firebase-admin"], "firebase firestore"),
    ("Convex", &["convex"], "convex"),
    ("Stripe", &["stripe", "@stripe/stripe-js"], "stripe"),
    ("Clerk", &["@clerk/nextjs", "@clerk/clerk-sdk-node", "@clerk/clerk-react"], "clerk"),
    ("Expo", &["expo"], "expo"),
    ("React Native", &["react-native"], "native"),
    ("Electron", &["electron"], "electron"),
    ("Tauri", &["@tauri-apps/api", "@tauri-apps/cli"], "tauri"),
    ("NestJS", &["@nestjs/core"], "nestjs"),
    ("Express", &["express"], "express"),
    ("Hono", &["hono"], "hono"),
    ("GraphQL", &["graphql"], "graphql"),
    ("TanStack", &["@tanstack/react-query", "@tanstack/react-router"], "tanstack"),
    ("AI SDK", &["ai"], "aisdk ai-sdk"),
    ("Claude API", &["@anthropic-ai/sdk", "anthropic"], "claude-api anthropic"),
    ("Cloudflare", &["wrangler"], "cloudflare workers"),
    ("TypeScript", &["typescript"], "typescript"),
    ("Django", &["django"], "django"),
    ("FastAPI", &["fastapi"], "fastapi"),
    ("Flask", &["flask"], "flask"),
    ("pandas", &["pandas"], "pandas"),
    ("PyTorch", &["torch"], "pytorch"),
];
/// Files at the top of the repo.
const FILES: &[(&str, &[&str], &str)] = &[
    ("TypeScript", &["tsconfig.json"], "typescript"),
    ("Rust", &["Cargo.toml"], "rust"),
    ("Go", &["go.mod"], "golang go"),
    ("Python", &["pyproject.toml", "requirements.txt", "setup.py"], "python"),
    ("Ruby", &["Gemfile"], "ruby rails"),
    ("PHP", &["composer.json"], "php laravel"),
    ("Java", &["pom.xml", "build.gradle"], "java spring"),
    ("Flutter", &["pubspec.yaml"], "flutter"),
    ("Godot", &["project.godot"], "godot"),
    ("Unity", &["ProjectSettings"], "unity"),
    ("Construct 3", &["project.c3proj"], "construct"),
    ("Docker", &["Dockerfile", "docker-compose.yml", "compose.yaml"], "docker"),
    ("Terraform", &["main.tf"], "terraform"),
    ("GitHub Actions", &[".github/workflows"], "actions"),
];

#[derive(Clone, Debug, PartialEq)]
pub struct Part {
    pub name: &'static str,
    pub words: &'static str,
}
fn json_packages(file: &Path, out: &mut BTreeSet<String>) {
    let Ok(text) = fs::read_to_string(file) else { return };
    let Ok(v) = serde_json::from_str::<Value>(&text) else { return };
    for key in ["dependencies", "devDependencies", "peerDependencies"] {
        out.extend(
            v.get(key).and_then(Value::as_object).into_iter().flat_map(|m| m.keys().cloned()),
        );
    }
}
fn python_packages(root: &Path, out: &mut BTreeSet<String>) {
    for file in ["requirements.txt", "pyproject.toml"] {
        let text = fs::read_to_string(root.join(file)).unwrap_or_default().to_lowercase();
        let names = text.split(|c: char| !(c.is_alphanumeric() || c == '-' || c == '_'));
        let known = |n: &&str| PACKAGES.iter().any(|p| p.1.contains(n));
        // Only for the Python names: `next` in a sentence is not the package.
        let python = ["django", "fastapi", "flask", "pandas", "torch", "anthropic"];
        out.extend(names.filter(known).filter(|n| python.contains(n)).map(str::to_owned));
    }
}
pub fn detect(root: &Path) -> Vec<Part> {
    let mut packages = BTreeSet::new();
    json_packages(&root.join("package.json"), &mut packages);
    python_packages(root, &mut packages);
    let mut roots = vec![root.to_owned()];
    // The packages of a monorepo are one level down.
    for group in ["", "apps", "packages"] {
        let list = fs::read_dir(root.join(group)).into_iter().flatten().flatten();
        for item in list.filter(|d| d.file_type().is_ok_and(|t| t.is_dir())).take(60) {
            let name = item.file_name();
            if name.to_string_lossy().starts_with('.') || name == "node_modules" {
                continue;
            }
            json_packages(&item.path().join("package.json"), &mut packages);
            python_packages(&item.path(), &mut packages);
            roots.push(item.path());
        }
    }
    let mut out: Vec<Part> = Vec::new();
    let mut add = |name, words| {
        if !out.iter().any(|p| p.name == name) {
            out.push(Part { name, words });
        }
    };
    for (name, any, words) in PACKAGES {
        if any.iter().any(|p| packages.contains(*p)) {
            add(name, words);
        }
    }
    for (name, any, words) in FILES {
        if any.iter().any(|f| roots.iter().any(|r| r.join(f).exists())) {
            add(name, words);
        }
    }
    out
}
/// The part of the stack that a skill is for.
pub fn fits(stack: &[Part], words: &[String]) -> Option<&'static str> {
    let named = |list: &str| list.split(' ').any(|w| w != "next" && words.iter().any(|x| x == w));
    // Made for React with something else that this repo does not have, such as React Native.
    if PACKAGES.iter().any(|p| named(p.2) && !stack.iter().any(|s| s.name == p.0)) {
        return None;
    }
    let has = |p: &&Part| p.words.split(' ').any(|w| words.iter().any(|x| x == w));
    stack.iter().find(has).map(|p| p.name)
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Temp;
    #[test]
    fn finds_the_stack_of_a_monorepo() {
        let t = Temp::new("stack");
        fs::create_dir_all(t.0.join("apps/web")).unwrap();
        fs::write(
            t.0.join("apps/web/package.json"),
            r#"{"dependencies":{"react":"19","next":"16"}}"#,
        )
        .unwrap();
        fs::write(t.0.join("Cargo.toml"), "").unwrap();
        fs::write(t.0.join("requirements.txt"), "FastAPI==1\n# next version\n").unwrap();
        let stack = detect(&t.0);
        let names: Vec<_> = stack.iter().map(|p| p.name).collect();
        assert_eq!(names, ["React", "Next.js", "FastAPI", "Rust", "Python"]);
        assert_eq!(
            fits(&stack, &crate::topic::words("vercel-react-best-practices")),
            Some("React")
        );
        for other in ["vue-basics", "react-native-tips", "gsap-react"] {
            assert_eq!(fits(&stack, &crate::topic::words(other)), None, "{other}");
        }
    }
}
