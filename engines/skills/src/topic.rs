//! Sorts skills by what they are for, from the words in their name.
pub const TOPICS: [&str; 15] = [
    "design",
    "frontend",
    "backend",
    "testing",
    "review",
    "docs",
    "agents",
    "data",
    "devops",
    "security",
    "mobile",
    "marketing",
    "media",
    "planning",
    "other",
];
/// The first rule with a matching word decides, so narrow topics come before wide ones.
const RULES: [(&str, &str); 14] = [
    ("security", "security secure vulnerability vulnerabilities owasp pentest pentesting threat modelarmor secrets exploit"),
    ("testing", "test tests testing tdd bdd playwright vitest jest cypress e2e qa pytest storybook"),
    ("review", "review reviewer reviews refactor refactoring simplify debug debugging debugger diagnosing diagnose bugs lint quality slop antislop perf performance optimize optimization commit"),
    ("mobile", "ios android swift swiftui kotlin flutter expo mobile xcode native"),
    ("media", "video videos image images audio music remotion hyperframes ffmpeg captions speech tts voice media photo higgsfield podcast imagegen"),
    ("marketing", "seo geo marketing sales cro ads ad copywriting outreach social growth launch leads lead crm campaign newsletter pricing deal prospecting"),
    ("design", "design designer ui ux figma css tailwind tailwindcss shadcn gsap animate animation animations motion typography color colors taste layout interface theme brand canvas svg"),
    ("frontend", "react next nextjs vue nuxt svelte angular frontend web website webpage vite astro threejs three html component components accessibility a11y javascript typescript tanstack extension"),
    ("data", "data sql analytics pandas csv postgres postgresql mysql database databases db bigquery duckdb neon prisma drizzle supabase firestore firebase redis convex mongodb clickhouse etl scrape scraping scraper firecrawl crawl crawler"),
    ("devops", "deploy deployment docker kubernetes k8s terraform aws azure gcp cloud cloudflare vercel ci cd github gitlab actions git monitoring observability sre infra infrastructure workers sentry appinsights"),
    ("backend", "api apis backend server golang go rust python django fastapi flask node nodejs nestjs express java spring php laravel ruby rails dotnet csharp graphql grpc stripe auth authentication payments clerk webhook webhooks architecture microservices"),
    ("docs", "doc docs docx pdf pptx slides slide xlsx sheet sheets excel document documents documentation readme markdown writing writer write email emails gmail obsidian notion wiki humanizer translate translation gws lark drive calendar"),
    ("planning", "plan planning plans planner prd spec specs brainstorm brainstorming product roadmap tickets ticket triage bmad task tasks project meeting minutes research grill grilling handoff prototype strategy"),
    ("agents", "agent agents mcp prompt prompts skill skills claude codex llm llms ai rag subagent subagents openai anthropic gemini langchain genkit foundry memory context browser workflow workflows loop"),
];
pub fn words(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_owned)
        .collect()
}
fn sort(words: &[String]) -> Option<&'static str> {
    let has = |list: &str| list.split(' ').any(|w| words.iter().any(|x| x == w));
    RULES.iter().find(|(_, list)| has(list)).map(|(topic, _)| *topic)
}
pub fn topic(name: &str, source: &str) -> &'static str {
    // Most repos are called something like `agent-skills`, which says nothing.
    let repo = source.rsplit('/').next().unwrap_or_default();
    let plain = |w: &String| {
        !matches!(w.as_str(), "agent" | "agents" | "skill" | "skills" | "claude" | "ai")
    };
    let repo: Vec<_> = words(repo).into_iter().filter(plain).collect();
    sort(&words(name)).or_else(|| sort(&repo)).unwrap_or("other")
}
/// The categories of SkillMD.
pub fn category(name: &str) -> Option<&'static str> {
    Some(match name {
        "Design & Media" => "design",
        "Docs & Writing" => "docs",
        "Web & Frontend" => "frontend",
        "Data & Analytics" => "data",
        "AI & ML" => "agents",
        "Productivity" | "Research & Search" | "Product & Planning" => "planning",
        "CI/CD" | "DevOps & Infra" => "devops",
        "Marketing & Growth" => "marketing",
        "Integrations & APIs" => "backend",
        "Security" => "security",
        _ => return None,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_have_a_topic() {
        for (name, source, want) in [
            ("frontend-design", "a/skills", "design"),
            ("vercel-react-best-practices", "a/agent-skills", "frontend"),
            ("tdd", "a/skills", "testing"),
            ("azure-ai", "a/azure-skills", "devops"),
            ("find-skills", "a/skills", "agents"),
            ("hello", "a/playwright-cli", "testing"),
            ("hello", "a/agent-skills", "other"),
        ] {
            assert_eq!(topic(name, source), want, "{name}");
        }
        assert!(RULES.iter().all(|(t, _)| TOPICS.contains(t)));
    }
}
