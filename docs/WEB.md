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

**Choose local folder** copies the selected files onto a private browser disk. Check the skipped list when offered. The original folder stays untouched. Save in Files and wait for the unsaved mark to disappear. Use the project menu to download a ZIP, optionally including in-project tasks. Clearing site data or browser eviction can erase the copy. Keep a backup.

The default build opens in files-only mode. To enable OpenCode, set `FLEDGENT_WISP` to a trusted Wisp WebSocket endpoint before the build. For example, with your own local relay already running, use the following in Bash.

```sh
FLEDGENT_WISP=ws://127.0.0.1:8080/ npm run web:build -- --ui-only
```

Use `wss://` for a remote relay. The URL appears in public JavaScript. Keep secrets out of it. Restrict the relay to authorized users and intended destinations. The browser build includes no relay or credentials. Agent sessions can send code to the signed-in provider. Browser loopback callbacks for sign-in do not automatically reach Linux. A working client prompt alone does not establish that a particular provider can sign in.

## Architecture

```text
Browser tab
  Shared UI ── ProjectHost ── apps/web
                               ├── folder picker and ZIP download
                               ├── storage probe and exclusive lock
                               └── guest HTTP and process streams
                                            │
                              Unkernel worker · Debian
                               ├── fledgent-app → fledgent-term → OpenCode
                               ├── fledgent-web → staged import and ZIP
                               └── one Linux data disk
                                      OPFS or IndexedDB
```

- `apps/web/build.mjs` uses the common UI bundler. `guest.mjs` pins the image and client downloads, cross-compiles the engines and builds the Python archives in `trial/web`. Only `trial/web/site` is served. Use `--ui-only` after a full build for UI changes. `FLEDGENT_WEB_BIN` can supply a directory of prebuilt ARM64 engines.
- `src/entry.ts` supplies the optional interface in `apps/ui/src/services/host.ts` before starting the shared UI. Project setup uses the existing folder inspection, creation and navigation operations. Desktop, local browser and demo builds have no dependency on the guest.
- `src/runtime` starts the normal loopback UI server. The SDK HTTP codec sends the guest origin over a private socket because browser Request drops an explicit Origin. The bearer token stays in memory. The guest locks the vault on boot. Closing a tab is a best-effort flush, so explicit writes wait for disk sync.
- `src/disk` tests synchronous OPFS access in a worker. IndexedDB is the first-use fallback. A saved disk stays on its recorded driver. A second tab, missing disk or failed sync reports an error. Fix the storage issue and retry.
- `src/projects` streams a bounded batch of small files per write. `engines/web` validates relative paths independently, creates a unique staging directory and publishes only after an explicit end record. ZIP export operates inside a single project directory. It omits links and common credential names. Exclusions cannot detect every secret.

## Tests

```sh
npm run typecheck
npm run web:test
cargo test --locked --manifest-path engines/web/Cargo.toml
cargo clippy --locked --manifest-path engines/web/Cargo.toml --all-targets -- -D warnings
npx playwright-core install chromium
npm run web:test:browser
```

Build the site before the browser tests. Set `CHROME` to use an existing Chromium executable. The tests use temporary profiles and run serially to limit peak memory. They exercise the real Linux guest on both drivers. The client test uses a closed local relay endpoint and a fresh project. It never signs into a provider or submits a prompt.

## Preview limits

The guest is configured for 2 GiB memory and a 4 GiB virtual data disk. Browser quotas can be smaller. Cold boot downloads the kernel and tools, then reads Debian ranges on demand. OpenCode adds about 121 MiB on its first install. Later boots reuse complete installations. A large ZIP still needs room for a browser Blob.

Folder selection preserves file contents and relative names. Empty directories, executable bits and Git history do not transfer. File previews that require a desktop URL, live folder sync, additional clients and restoring running sessions after reload are outside this preview. Use trusted projects. All projects in one browser profile share the guest user and disk.
