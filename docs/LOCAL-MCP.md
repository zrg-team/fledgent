# The 91 MCP servers that come with Fledgent

Each entry is a read-only tool that runs on your machine, and all of them use the same stdio program. Choose a server on the **MCP** page, in the **Discover** tab, and then try its command in Freehand's Bash. The file names and data in the examples are made up. Replace them with relative paths and parameters that fit your repo.

## Save tokens · 4

| Server | What it does | Example |
| --- | --- | --- |
| File outline | List the functions, classes and types of a file with line numbers instead of its full text. | `freehand mcp call repo-outline file_outline '{"path":"src/main.ts"}'` |
| One function | Read the source of one function, class or type instead of the whole file. | `freehand mcp call repo-symbol read_symbol '{"path":"src/main.ts","symbol":"main"}'` |
| Short log | Shorten a log by joining lines that differ only in numbers. Errors and warnings are kept. | `freehand mcp call repo-condense condense_log '{"path":"app.log"}'` |
| Token size | Estimate how many tokens each file and folder costs to read. | `freehand mcp call repo-tokens token_cost '{}'` |

## Code graph · 4

| Server | What it does | Example |
| --- | --- | --- |
| Module map | Show which files of the repo are used most and where the code starts. | `freehand mcp call repo-graph module_graph '{}'` |
| Who uses a file | Find every file that a change to this file can affect, directly or through others. | `freehand mcp call repo-dependents file_dependents '{"path":"src/main.ts"}'` |
| Where a name is used | Find every use of a function or type, with the function it is in. | `freehand mcp call repo-uses symbol_uses '{"symbol":"main"}'` |
| Import cycles | Find files that import each other in a circle. | `freehand mcp call repo-cycles import_cycles '{}'` |

## Knowledge · 3

| Server | What it does | Example |
| --- | --- | --- |
| Search docs by topic | Rank the sections of all documents for a question and return the best ones. | `freehand mcp call repo-knowledge search_sections '{"query":"install"}'` |
| Table of contents | List the headings of all documents with line numbers. | `freehand mcp call repo-contents doc_contents '{}'` |
| One section | Read one section of a document by its heading. | `freehand mcp call repo-section read_section '{"path":"README.md","heading":"Install"}'` |

## Source code · 9

| Server | What it does | Example |
| --- | --- | --- |
| Find files | Find files by name and extension in the current repo. | `freehand mcp call repo-files find_files '{"query":"readme"}'` |
| Search code | Find text in source code and return file names and line numbers. | `freehand mcp call repo-search search_code '{"query":"main"}'` |
| Declarations | Find function, class and type declarations in a source file. | `freehand mcp call repo-symbols list_declarations '{"path":"src/main.ts"}'` |
| Imports | List the modules a JavaScript or TypeScript file uses. | `freehand mcp call repo-imports list_imports '{"path":"src/main.ts"}'` |
| Duplicate files | Group files with identical content by SHA-256. | `freehand mcp call repo-duplicates duplicate_files '{}'` |
| File sizes | Count files and total size by extension. | `freehand mcp call repo-size size_by_extension '{}'` |
| TODO | Find TODO, FIXME and HACK notes left in source code. | `freehand mcp call repo-comments find_todos '{}'` |
| Compare files | Show the region between the first and last lines that differ. | `freehand mcp call repo-diff changed_region '{"left":"README.md","right":"CHANGELOG.md"}'` |
| WebAssembly | Inspect imports and exports without running the module. | `freehand mcp call repo-wasm wasm_interface '{"path":"module.wasm"}'` |

## Documents · 11

| Server | What it does | Example |
| --- | --- | --- |
| Markdown | Find passages that contain a keyword in Markdown documents. | `freehand mcp call repo-docs search_docs '{"query":"install"}'` |
| Word | Read the paragraphs of a Word file. | `freehand mcp call repo-docx docx_text '{"path":"spec.docx"}'` |
| Excel | View sheet names and the first rows of data. | `freehand mcp call repo-xlsx xlsx_rows '{"path":"data.xlsx"}'` |
| PowerPoint | Extract text from a presentation in slide order. | `freehand mcp call repo-pptx pptx_slides '{"path":"demo.pptx"}'` |
| Broken links | Check relative links in Markdown. | `freehand mcp call repo-links broken_links '{"path":"README.md"}'` |
| Release history | Find versions and release dates in a changelog. | `freehand mcp call repo-changelog release_headings '{"path":"CHANGELOG.md"}'` |
| Skills | Find SKILL.md files and read each skill's name and description. | `freehand mcp call repo-skills skill_inventory '{}'` |
| Jupyter | Summarize cells, languages and execution counts. | `freehand mcp call repo-notebooks notebook_cells '{"path":"analysis.ipynb"}'` |
| EPUB | View the title and XHTML chapter content of a book. | `freehand mcp call repo-epub epub_chapters '{"path":"book.epub"}'` |
| RSS and Atom | Read post titles and publish dates from an XML feed. | `freehand mcp call repo-feed feed_items '{"path":"feed.xml"}'` |
| Calendar | List event names, start dates and end dates from iCalendar. | `freehand mcp call repo-ics calendar_events '{"path":"events.ics"}'` |

## Packages · 12

| Server | What it does | Example |
| --- | --- | --- |
| Node.js | View scripts and libraries declared in package.json. | `freehand mcp call repo-packages inspect_package '{}'` |
| npm lock | Look up versions and duplicate installs in package-lock. | `freehand mcp call repo-lockfile npm_versions '{"path":"package-lock.json"}'` |
| Python | Read PEP 621 and Poetry dependencies. | `freehand mcp call repo-python python_dependencies '{"path":"pyproject.toml"}'` |
| Rust | List the crates and features of a Cargo package. | `freehand mcp call repo-rust cargo_crates '{"path":"Cargo.toml"}'` |
| Go | Read modules and versions in go.mod. | `freehand mcp call repo-go go_modules '{"path":"go.mod"}'` |
| Maven | List groups, artifacts and versions from a POM. | `freehand mcp call repo-maven maven_artifacts '{"path":"pom.xml"}'` |
| .NET | View PackageReference entries and NuGet versions. | `freehand mcp call repo-dotnet nuget_packages '{"path":"App.csproj"}'` |
| Composer | Read regular and development PHP package names. | `freehand mcp call repo-php composer_packages '{"path":"composer.json"}'` |
| Ruby | Find gems declared in a Gemfile. | `freehand mcp call repo-ruby gem_names '{"path":"Gemfile"}'` |
| Swift | Read packages and versions from Package.resolved. | `freehand mcp call repo-swift swift_packages '{"path":"Package.resolved"}'` |
| Flutter | View the libraries in pubspec.yaml. | `freehand mcp call repo-dart dart_packages '{"path":"pubspec.yaml"}'` |
| Gradle | Find library coordinates in build.gradle and Kotlin DSL. | `freehand mcp call repo-gradle gradle_deps '{"path":"build.gradle"}'` |

## Infrastructure · 8

| Server | What it does | Example |
| --- | --- | --- |
| Git | Read the current branch, commit and local branches. | `freehand mcp call repo-git git_refs '{}'` |
| Git patch | Count added and deleted lines per file in a patch. | `freehand mcp call repo-patch patch_stats '{"path":"change.patch"}'` |
| Dockerfile | View base images, stage names and EXPOSE ports. | `freehand mcp call repo-dockerfile docker_stages '{"path":"Dockerfile"}'` |
| Docker Compose | View images, ports and dependencies between services. | `freehand mcp call repo-compose compose_services '{"path":"compose.yaml"}'` |
| Kubernetes | List resource kinds, names, namespaces and replica counts. | `freehand mcp call repo-k8s k8s_resources '{"path":"k8s.yaml"}'` |
| GitHub Actions | View the jobs in a workflow and how they depend on each other. | `freehand mcp call repo-ci workflow_jobs '{}'` |
| Makefile | List targets and their prerequisites. | `freehand mcp call repo-make make_targets '{"path":"Makefile"}'` |
| Terraform | Read resource, variable, module and output names from HCL. | `freehand mcp call repo-terraform terraform_blocks '{"path":"main.tf"}'` |

## Data · 8

| Server | What it does | Example |
| --- | --- | --- |
| SQLite | List tables, indexes and views in a copy of the database. | `freehand mcp call repo-sqlite sqlite_schema '{"path":"app.db"}'` |
| CSV | Read columns, count records and count empty cells. | `freehand mcp call repo-csv csv_profile '{"path":"data.csv"}'` |
| JSON Pointer | Read the value at a JSON Pointer path. | `freehand mcp call repo-json json_value '{"path":"package.json","pointer":"/name"}'` |
| JSON Lines | Count records and how often each field appears. | `freehand mcp call repo-jsonl jsonl_fields '{"path":"events.jsonl"}'` |
| YAML | View the key structure of each YAML document with values hidden. | `freehand mcp call repo-yaml yaml_structure '{"path":"config.yaml"}'` |
| TOML | List TOML tables and field names. | `freehand mcp call repo-toml toml_sections '{"path":"Cargo.toml"}'` |
| XML | Count elements by tag name. | `freehand mcp call repo-xml xml_elements '{"path":"pom.xml"}'` |
| ZIP | View file names and sizes without extracting to disk. | `freehand mcp call repo-zip archive_entries '{"path":"data.zip"}'` |

## API · 8

| Server | What it does | Example |
| --- | --- | --- |
| OpenAPI | Look up the method, path and operationId of each API. | `freehand mcp call repo-openapi api_routes '{"path":"openapi.yaml"}'` |
| GraphQL | Look up type, union, enum and directive declarations. | `freehand mcp call repo-graphql graphql_types '{"path":"schema.graphql"}'` |
| Protocol Buffers | Find messages, services and RPC signatures in a proto file. | `freehand mcp call repo-grpc proto_methods '{"path":"service.proto"}'` |
| Postman | List folders, names and methods of requests. | `freehand mcp call repo-postman collection_requests '{"path":"postman.json"}'` |
| HTTP Archive | Summarize HTTP status and latency, leaving out headers and URLs. | `freehand mcp call repo-har har_stats '{"path":"traffic.har"}'` |
| SQL DDL | Find tables, views and indexes in CREATE statements. | `freehand mcp call repo-sql ddl_objects '{"path":"schema.sql"}'` |
| Prisma | List models, enums and data sources in a schema. | `freehand mcp call repo-prisma prisma_models '{"path":"schema.prisma"}'` |
| Migrations | Sort migration files and detect duplicate version prefixes. | `freehand mcp call repo-migrations migration_order '{}'` |

## Interface · 8

| Server | What it does | Example |
| --- | --- | --- |
| HTML | View the title, heading structure and images without alt text. | `freehand mcp call repo-html html_outline '{"path":"index.html"}'` |
| CSS | Find CSS variables and uses of var() with no declaration. | `freehand mcp call repo-css css_variables '{"path":"theme.css"}'` |
| Translations | Compare two JSON translation files and find missing keys. | `freehand mcp call repo-i18n locale_gaps '{"left":"en.json","right":"vi.json"}'` |
| SVG | View the viewBox, size and number of paths. | `freehand mcp call repo-svg svg_metrics '{"path":"icon.svg"}'` |
| PNG | Read the width, height and color depth of a PNG image. | `freehand mcp call repo-images png_dimensions '{"path":"icon.png"}'` |
| Sitemap | Extract paths from an XML sitemap, without query or fragment. | `freehand mcp call repo-sitemap sitemap_paths '{"path":"sitemap.xml"}'` |
| Web app | Check the name, display mode and icon sizes of a PWA. | `freehand mcp call repo-manifest pwa_manifest '{"path":"manifest.webmanifest"}'` |
| Design tokens | Group JSON design tokens by data type and name. | `freehand mcp call repo-design design_tokens '{"path":"tokens.json"}'` |

## Testing · 8

| Server | What it does | Example |
| --- | --- | --- |
| Test suites | Group test, spec and Python test files by folder. | `freehand mcp call repo-tests test_inventory '{}'` |
| LCOV | Calculate line coverage per file from an LCOV report. | `freehand mcp call repo-coverage line_coverage '{"path":"coverage/lcov.info"}'` |
| JUnit | Count test cases and list failed and skipped ones. | `freehand mcp call repo-junit junit_results '{"path":"junit.xml"}'` |
| Logs | Count errors and warnings and return their lines in the log. | `freehand mcp call repo-logs log_levels '{"path":"app.log"}'` |
| Chrome Trace | Rank Chromium events by run time. | `freehand mcp call repo-traces slow_events '{"path":"trace.json"}'` |
| Benchmark | Compare median and mean times from pytest-benchmark. | `freehand mcp call repo-benchmarks benchmark_times '{"path":"bench.json"}'` |
| Jest | Find saved snapshots without running test code. | `freehand mcp call repo-snapshots snapshot_names '{"path":"ui.snap"}'` |
| TypeScript | Check strict, target, module and inherited configuration. | `freehand mcp call repo-tsconfig ts_options '{"path":"tsconfig.json"}'` |

## Utilities · 8

| Server | What it does | Example |
| --- | --- | --- |
| Time zones | Convert an ISO time to an IANA time zone. | `freehand mcp call repo-time convert_time '{"iso":"2026-12-27T08:00:00Z","zone":"Asia/Ho_Chi_Minh"}'` |
| Byte sizes | Convert bytes to KiB, MiB and GiB. | `freehand mcp call repo-units convert_bytes '{"bytes":"1048576"}'` |
| Calculator | Evaluate arithmetic with parentheses, powers and remainders. | `freehand mcp call repo-calc calculate '{"expression":"(24 + 8) * 3"}'` |
| Text | Count words, Unicode characters and lines in text. | `freehand mcp call repo-text count_words '{"text":"Hello Fledgent"}'` |
| Colors | Convert HEX to RGB and calculate contrast with white and black. | `freehand mcp call repo-color color_contrast '{"hex":"#A6C4FF"}'` |
| URL | Split a URL into host, path and parameter names, dropping query values. | `freehand mcp call repo-url url_parts '{"url":"https://example.org/docs?page=2"}'` |
| UUID | Create a UUID v4 on this machine. | `freehand mcp call repo-uuid new_uuid '{}'` |
| GeoJSON | Calculate the bounding box around geographic features. | `freehand mcp call repo-geo geo_bounds '{"path":"map.geojson"}'` |

## Servers from other projects · 21

The **Discover** tab also has the servers below. They do not come with Fledgent. Nothing is downloaded or contacted until you choose **Add and turn on**. The ones that run on your machine need Node.js (`npx`) or uv (`uvx`). They are downloaded at the first start, in a fixed version, and start again for each call. The online ones get what the agent asks them. None of them needs a key.

| Server | Group | What it does | Command or address |
| --- | --- | --- | --- |
| [Semble](https://github.com/MinishLab/semble) | Save tokens | Finds the code that answers a question and returns only those lines. Downloads a small search model at the first use. | `uvx --from semble[mcp]==0.9.2 semble` |
| [CodeGraph](https://github.com/colbymchenry/codegraph) | Code graph | Answers how code works, with the source and the calls between functions, from an index of the project. | `npx -y @colbymchenry/codegraph@1.6.7 serve --mcp --no-telemetry` |
| [Code Review Graph](https://github.com/tirth8205/code-review-graph) | Code graph | Maps functions, callers and tests, so a review reads only what a change affects. | `uvx code-review-graph==2.4.0.1 serve` |
| [Codebase Memory](https://github.com/DeusData/codebase-memory-mcp) | Code graph | Keeps a graph of functions, calls and routes that stays between sessions. | `npx -y codebase-memory-mcp@0.13.0` |
| [Context7](https://github.com/upstash/context7) | Knowledge | Current documentation and code examples for the libraries you use, by version. | `https://mcp.context7.com/mcp` |
| [DeepWiki](https://docs.devin.ai/work-with-devin/deepwiki-mcp) | Knowledge | Answers questions about any public GitHub repo and shows its wiki. | `https://mcp.deepwiki.com/mcp` |
| [GitMCP](https://gitmcp.io) | Knowledge | Reads the documentation and code of any public GitHub repo. | `https://gitmcp.io/docs` |
| [Basic Memory](https://github.com/basicmachines-co/basic-memory) | Knowledge | Notes the agent writes and finds again later, kept as Markdown files you can read. | `uvx basic-memory==1.1.0 mcp` |
| [Obsidian](https://github.com/bitbonsai/mcpvault) | Knowledge | Reads, searches and edits the notes in an Obsidian vault or a folder of Markdown. | `npx -y @bitbonsai/mcpvault@0.20.0 FOLDER` |
| [MarkItDown](https://github.com/microsoft/markitdown) | Knowledge | Turns PDF, Office files and web pages into short Markdown. | `uvx markitdown-mcp==0.0.1a9` |
| [Exa](https://exa.ai/docs) | Knowledge | Searches the web and returns the relevant text of each page. | `https://mcp.exa.ai/mcp` |
| [grep.app](https://grep.app) | Source code | Searches real code in public GitHub repos for examples of how something is used. | `https://mcp.grep.app` |
| [Microsoft Learn](https://learn.microsoft.com/training/support/mcp) | Knowledge | Official Microsoft and Azure documentation with code samples. | `https://learn.microsoft.com/api/mcp` |
| [AWS Knowledge](https://awslabs.github.io/mcp) | Knowledge | Official AWS documentation, guides and regional availability. | `https://knowledge-mcp.global.api.aws` |
| [Cloudflare Docs](https://developers.cloudflare.com) | Knowledge | Searches the Cloudflare documentation. | `https://docs.mcp.cloudflare.com/mcp` |
| [OpenAI Docs](https://developers.openai.com) | Knowledge | OpenAI developer documentation and API reference. | `https://developers.openai.com/mcp` |
| [Claude Code Docs](https://code.claude.com/docs) | Knowledge | The Claude Code documentation: settings, hooks, skills and more. | `https://code.claude.com/docs/mcp` |
| [Hugging Face](https://huggingface.co/docs/hub/agents-mcp) | Knowledge | Looks up models, datasets and other repos on Hugging Face. | `https://huggingface.co/mcp` |
| [LangChain Docs](https://docs.langchain.com) | Knowledge | Documentation of LangChain, LangGraph and LangSmith. | `https://docs.langchain.com/mcp` |
| [Svelte](https://svelte.dev/docs/ai) | Knowledge | Svelte and SvelteKit documentation, and a check for common mistakes in components. | `https://mcp.svelte.dev/mcp` |
| [Astro Docs](https://docs.astro.build) | Knowledge | Searches the Astro documentation. | `https://mcp.docs.astro.build/mcp` |
