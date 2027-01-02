# Fledgent in a browser

This preview runs the shared React UI in a browser tab. [Unkernel](https://github.com/pithings/unkernel) runs the existing Rust application and terminal in a Linux ARM64 guest. The static server only serves assets.

## Run locally

Use Node 24.20 or newer, npm, Rust with rustup, [cargo-zigbuild](https://github.com/rust-cross/cargo-zigbuild), Zig and tar. The build was exercised with Zig 0.14.1. Run from the repository root.

```sh
npm ci
rustup target add aarch64-unknown-linux-musl
npm run web:build
npm run web:serve
```

Open [Projects](http://127.0.0.1:4173/) in Chromium. Keep the same host and port across visits. Each origin and browser profile has its own storage. Use HTTPS for a non-local deployment. The host needs WebAssembly, dedicated workers, Web Locks, storage and byte-range support for the Debian image.

Projects opens the same setup screens as the desktop app. Create a project on the Linux disk or use the folder button to pick a local folder. The browser copies the selected files to its private disk. Check the skipped list when offered. The original folder stays untouched. Save in Files and wait for the unsaved mark to disappear. Use the project menu to download a ZIP, optionally including in-project tasks. The [instructions, rules and skills](GUIDE.md#instructions-rules-and-skills-as-files) in `.fledgent/` of the project come along in both directions, and nothing else from that folder. If you keep them out of source control, only the ZIP with tasks has them. Clearing site data or browser eviction can erase the copy. Keep a backup.

### If the disk stays busy

[Open with IndexedDB](http://127.0.0.1:4173/?storage=idb) in the same tab to skip OPFS. On a hosted site, add `?storage=idb` to the workspace URL. If you already have an OPFS workspace, this opens separate storage. Keep the IndexedDB link for projects you create there. **Settings → Open original workspace** returns to OPFS. The two workspaces do not share project files or stored sign-ins.

On a fresh install, if the browser passes the OPFS test but cannot attach a new disk, Fledgent tries IndexedDB automatically. It remembers the working driver after a successful mount. A saved OPFS disk always requires an explicit choice to open separate storage. Avoid clearing site data because it removes both workspaces.

## Web settings and OpenCode

**Settings** shows the storage driver, estimated site usage and quota. Request persistent storage to reduce the risk of eviction. **Clean up** removes superseded installations of the Linux tools. It preserves the versions in the current build and leaves projects alone.

On the first visit, choose a connection or **Continue with files only**. You can change this later in **Settings → OpenCode**. Save changes before switching connections. The workspace reloads and running sessions stop.

Choose **Check all** to compare the listed relays, or **Check** for a single row. The time in milliseconds measures the WebSocket connection and Wisp handshake. Online means the relay replied. It can still refuse a destination. Results clear after a minute of inactivity. Selecting a name checks it again before saving. A failed check leaves your current choice intact.

- **Free community connections** include Anura, Q13x SE Asia, Q13x US East and Space. These [community-listed](https://github.com/TuffNetwork/Tuff-Client-Builds/discussions/50) [Wisp endpoints](https://eaglercraftclients.pages.dev/) need no local server. Operators can change availability and permitted uses. Checks contact each endpoint without sending project files. If selected, the relay sees the destinations of Linux connections and any unencrypted traffic. Choose an operator you trust.
- **Free local connection** uses the relay provided by `npm run web:serve`. It accepts the local preview origin and forwards HTTPS connections to `opencode.ai` and `models.opencode.ai` on port 443.
- **Mercury Workshop · demo** appears only on localhost or 127.0.0.1. The [operator](https://wisp.mercurywork.shop/) limits this public service to testing and demos. A public relay can see which hosts the Linux workspace contacts. Use a trusted connection for real work.
- **Run a relay on this computer or paste a link** offers a download for Node.js 22 or later. Run the displayed command in the download folder and paste the address it prints. Keep the terminal open and run the command each time you reopen the web app. The helper binds to loopback, accepts only the specified site and allows the same two OpenCode hosts. It tries port 8080 and prints another available port if necessary. You can also paste a trusted Wisp address.

### Sign in to OpenCode

**Add project**, **Choose project folder**, and **Apps** all show the same connection choices, even with a saved account. Select the relay marked **Current** to check it and continue without restarting Linux. A different relay restarts Linux and returns to the same setup without asking again. If Browser Fetch is configured, **Continue with Browser Fetch** keeps that provider without using a relay.

If OpenCode is missing, select **Set up OpenCode** on the shared client chooser. In Apps, **Install one** opens this chooser and preserves the selected example. Claude Code and Codex are available on desktop. For a project without a client, **Continue with files only** is available on the connection screen.

After selecting a relay, the installer checks for a saved account and opens the shared login terminal only if needed. Projects then offers **Start a new one** and **Choose folder**. The folder picker is centered when there are no suggested folders. Apps returns to the selected app without starting a request.

Open the device link printed in the terminal and confirm the matching code on OpenCode’s website. After the login command exits, Fledgent checks the account with the client before continuing. **Try again** restarts a failed login. **Cancel** closes the terminal. **Settings → OpenCode account** uses the same terminal. Use `/models` in a session to choose a [Console model](https://opencode.ai/docs/console/models/) or [Go model](https://opencode.ai/docs/console/go/).

The web launcher runs `opencode auth login opencode --method device --standalone` so the client can connect without a background service. OpenCode manages its credentials on the browser’s Linux disk. Disconnecting the relay stops network access through it and leaves the account on disk. To remove a saved account, run [`/connect`](https://opencode.ai/docs/cli/providers/) in a session, select OpenCode and delete the account before disconnecting.

To provide a default Wisp URL at build time, set `FLEDGENT_WISP` to a trusted Wisp WebSocket endpoint before the build. For example, with your own local relay already running, use the following in Bash.

```sh
FLEDGENT_WISP=ws://127.0.0.1:8080/wisp/ npm run web:build -- --ui-only
```

Use `wss://` for a remote relay. The URL appears in public JavaScript. Keep secrets out of it. Restrict the relay to authorized users and intended destinations. Static hosting needs a separate relay. The build includes a downloadable helper and no credentials. Agent sessions can send code to the signed-in provider. Browser loopback callbacks for sign-in do not automatically reach Linux. A working client prompt alone does not establish that a particular provider can sign in.

### Other model providers

In **Settings → OpenCode → Browser Fetch**, enter an OpenAI-compatible URL and model ID and choose **Connect OpenCode**.

Browser Fetch needs no Wisp server. It requires an existing model endpoint, for example a local model service at `http://localhost:11434/v1` with the name of a model installed there. Use HTTPS for non-loopback addresses. The endpoint must allow CORS from the app origin, including preflight and JSON POST to `/chat/completions`. A browser may also request permission to reach local services. No sign-in, API key, cookie, or redirect is forwarded. Use a model with tool support to run agent commands. Any process in the guest can use the configured completion route. Only open trusted projects.

OpenCode uses its [custom provider configuration](https://opencode.ai/docs/providers/) to talk to a loopback adapter in Linux. The adapter sends the request body to the tab over vsock. The tab checks the selected model, contacts the configured URL and streams the response back. This connection grants no general internet access to Linux. If setup fails, use **Open without OpenCode** and check Settings.

## Architecture

```text
Browser tab
  Shared UI · GetClient → Terminal
       └────── ProjectHost ── apps/web
                               ├── connection options and relay check
                               ├── folder picker, sandboxed HTML and ZIP
                               ├── Browser Fetch → selected model endpoint
                               ├── storage probe and exclusive lock
                               └── guest HTTP and process streams
                                            │
                              Unkernel worker · Debian
                               ├── fledgent-app → fledgent-term → OpenCode
                               ├── account → Wisp → OpenCode Console
                               ├── fetch.py → vsock → Browser Fetch
                               ├── fledgent-web → staged import and ZIP
                               └── one Linux data disk
                                      OPFS or IndexedDB
```

- `apps/web/build.mjs` uses the common UI bundler. `guest.mjs` pins the image and client downloads, cross-compiles the engines and builds the Python archives in `trial/web`. Only `trial/web/site` is served. Use `--ui-only` after a full build for UI changes. `FLEDGENT_WEB_BIN` can supply a directory of prebuilt ARM64 engines.
- `src/entry.ts` supplies the optional interface in `apps/ui/src/services/host.ts` before starting the shared UI. Project setup uses the existing folder inspection, creation and navigation operations. Desktop, local browser and demo builds have no dependency on the guest.
- `src/runtime` starts the normal loopback UI server. The SDK HTTP codec sends the guest origin over a private socket because browser Request drops an explicit Origin. The bearer token stays in memory. The guest locks the vault on boot. Closing a tab is a best-effort flush, so explicit writes wait for disk sync.
- `src/disk` tests synchronous OPFS access in a worker. IndexedDB is the first-use fallback. A saved disk stays on its recorded driver. A reload waits briefly for the previous workspace to release the disk. Connection changes flush the disk and stop Linux before reloading. If the disk stays busy, close any other Fledgent tabs and retry. If only one tab is open, wait a moment before retrying. In a regular profile, restarting the browser can release a stuck worker. Keep private browsing windows open to preserve their temporary files. Clearing site data would erase the browser copy.
- `src/projects` streams a bounded batch of small files per write. `engines/web` validates relative paths independently, creates a unique staging directory and publishes only after an explicit end record. ZIP export operates inside a single project directory. It omits links and common credential names. Exclusions cannot detect every secret.

## Linux tools and browser previews

| Command | Availability |
| --- | --- |
| `python`, `python3`, `browser`, `links` | Ready at startup |
| `node`, `npm`, `npx` | Node 24 with JavaScript and erasable TypeScript syntax, about 55 MiB |
| `go`, `gofmt` | Go 1.27, about 64 MiB, cgo off |
| `rustc`, `rustdoc`, `cargo` | Rust 1.101 with the musl target and bundled linker, about 279 MiB |

All commands are on the guest PATH. Node, Go and Rust load from the static site on first use, then stay on the Linux disk. The first compilation can take several minutes under emulation. Version probes during project setup read release metadata. Fetching third-party packages needs network access. Node executes supported TypeScript directly without type checking.

- In Files, open an HTML file to preview it in a sandbox. Inline code and simple local CSS and JavaScript references work. The frame lacks access to the app origin. External network resources, module graphs, local media files and live development servers are outside this preview.
- In Linux, agents can run `browser -dump index.html` or `links -dump http://127.0.0.1:8000/` to read a page. Links is a text browser without JavaScript. Public sites need general guest networking.

## Tests

```sh
npm run typecheck
npm run web:test
cargo test --locked --manifest-path engines/web/Cargo.toml
cargo clippy --locked --manifest-path engines/web/Cargo.toml --all-targets -- -D warnings
npx playwright-core install chromium
npm run web:test:browser
```

Build the site before the browser tests. Set `CHROME` to use an existing Chromium executable. The tests use temporary profiles and run serially to limit peak memory. They exercise the real Linux guest on both drivers. The login tests run a stand-in CLI inside Linux to exercise terminal input and account checks without connecting an account. The packaged CLI test uses a closed relay endpoint. A separate test runs the real OpenCode CLI against an intercepted streaming response without a live provider account. The toolchain test downloads the staged archives into a temporary profile and compiles small programs.

## Preview limits

The guest is configured for 2 GiB memory and a 4 GiB virtual data disk. Browser quotas can be smaller. Cold boot downloads the kernel and tools, then reads Debian ranges on demand. OpenCode adds about 121 MiB on its first install. Later boots reuse complete installations. A large ZIP still needs room for a browser Blob.

Folder selection preserves file contents and relative names. Empty directories, executable bits and Git history do not transfer. File previews that require a desktop URL, live folder sync, additional clients and restoring running sessions after reload are outside this preview. Use trusted projects. All projects in one browser profile share the guest user and disk.
