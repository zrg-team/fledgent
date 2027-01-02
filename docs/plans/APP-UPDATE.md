# Fledgent updates itself

People open Fledgent, see that a new version is there, and get it with one click. With a switch it downloads by itself. In both cases the last step is **Reload**.

**State:** 30 December 2026. Built and decided. What was tried is under [Tried](#tried).

## The answer in short

- **Use the updater of Tauri with GitHub Releases.** It checks, downloads, verifies the signature, installs and opens the app again. It needs no server.
- **GitHub Pages is not needed.** A release can hold the installers and the small file that names the newest version.
- **The repository is public,** so that installed apps can download its releases.
- **The standard installer breaks on our helper programs.** They keep running when the window closes, and Windows does not let anybody overwrite them. A small addition to the installer solves it.

## Where the files are

| Way | Works for users | Verdict |
| --- | --- | --- |
| **Releases of this repository, public** | Yes | **Chosen.** One place, no bandwidth limit, up to 2 GiB per file, and the build machines are free |
| Releases of a second, public repository, with only the installers | Yes | Good when the code stays private. Needs a token that may write there |
| Releases of this repository, private | No | Every app would need a GitHub token, and anybody could take it out of the app |
| GitHub Pages | Only for the small file | About 100 GB a month, 1 GB for the whole site, and on the Free plan only from a public repository |

The app asks one fixed address, which always leads to the newest published release. Drafts and prereleases do not count.

```
https://github.com/zrg-team/fledgent/releases/latest/download/latest.json
```

```json
{
  "version": "0.15.0",
  "notes": "What is new",
  "platforms": {
    "windows-x86_64-nsis": { "url": "https://github.com/…/Fledgent_0.15.0_x64-setup.exe", "signature": "…" },
    "darwin-aarch64-app": { "url": "https://github.com/…/Fledgent_aarch64.app.tar.gz", "signature": "…" }
  }
}
```

The keys with the kind of installer at the end are not in the documentation of Tauri. They are in the source of the updater (2.14.1), which looks for them first and then for `windows-x86_64`.

## What people see

| Moment | In the notification item at the bottom left |
| --- | --- |
| A new version is there | "Fledgent 0.15.0 is available", with **Update** and what is new |
| Download | The same line with its progress, and the ring around the bell. Everything else goes on |
| Ready | **Reload**. When Fledgent itself is working on something, the line says how many tasks would stop |
| After the click | The window closes, a small progress window shows, and the new version opens |
| It went wrong | The reason and **Try again**. The old version stays |

- **The app looks for a new version each time it is opened,** and not in between. A message at the bottom left says when there is one.
- **Settings** shows the version, **Check now** and the switch **Update automatically**, which is off at first. With it, the download starts without a click. Only **Reload** is left, so nobody loses the page that they are working on.
- **In the browser** (`npm start`) there is no update, because that version comes from the source code.

## The problem with programs that keep running

When the window closes, `fledgent-term` keeps the sessions alive and `fledgent-wait` watches the projects. On this computer 11 copies of `fledgent-wait` were running. The installer of Tauri closes only the window itself.

Tested on 30 December 2026 with two small installers made with the same NSIS, over a running `fledgent-wait`:

| | Without the addition | With it |
| --- | --- | --- |
| **With a progress window** | Stops with "Error opening file for writing" and Abort, Retry, Ignore | New version, helper goes on |
| **Silent** | **Reports success, but keeps the old program beside new files** | New version, helper goes on |

The addition does what `scripts/place.mjs` does for every build: the running file gets another name, and the new one takes its place. Moving the whole folder does not work, because a program is running in it.

- `NSIS_HOOK_PREINSTALL` in `installer.nsh` does it for everything in `runtime`, also in `python` and `bash`. Files that the new version does not have are gone afterwards.
- The old programs are deleted at the next update, or when the app is uninstalled.
- `fledgent-wait` already notices a new version of the app and hands over to it. Terminals stay with their old program until they end, which the app already understands.

## On each system

| System | How | To know |
| --- | --- | --- |
| **Windows, setup.exe** | Installs for one user, without an administrator | The only one to offer on Windows |
| **Windows, .msi** | Installs for the computer | Asks for an administrator at each update, so it is no longer built |
| **macOS** | Replaces the app in one step | Works without an Apple certificate, but people have to allow the first start, see [below](#macos-without-a-certificate) |
| **Linux, .deb** | Installs with the system's own program | Asks for the password at each update |
| **Linux, AppImage and .rpm** | | Not built. Whether sessions survive the end of an AppImage is not known |

## macOS without a certificate

| | Without | With "Developer ID Application" |
| --- | --- | --- |
| **Cost** | Nothing | 99 dollars a year for the Apple Developer Program. The free account is not enough |
| **First start** | macOS blocks it once. People open **System Settings → Privacy & Security** and choose **Open Anyway** | It opens after the usual question |
| **What we do** | **Chosen for now.** Sign without an identity (`"signingIdentity": "-"`). Without even that, a Mac with an Apple chip calls the app broken | Sign, and have Apple check each version (notarization) |
| **Updates** | Expected to work without a new warning, because the updater has its own signature and downloads the file itself. macOS may ask again for access to folders | Work |

Both ways need a Mac to build on. The build machines of GitHub have one.

## Safety

- **A signature is required** and cannot be turned off. The app has the public key and refuses everything else.
- **The private key** is made once with `tauri signer generate`. It is a secret of the repository on GitHub, with a copy in a safe place. **When it is lost, installed apps can never be updated again.**
- **`requireSignedVersion` is on from the first release.** Otherwise somebody could offer an old, signed version as a new one. It needs `@tauri-apps/cli` 2.13.1. The 2.11.4 that we had before does not write the version into the signature.
- **This signature is not the one of Windows.** The first download can still show a SmartScreen warning until there is a certificate for that.
- **Privacy:** GitHub sees the IP address of the computer, as with any download. Nothing about projects is sent.

## Where it is in the code

| Part | Place |
| --- | --- |
| Look, download, install | `apps/desktop/src-tauri/src/update.rs`. The download waits on the disk, so it is still there after the app was closed, and its signature is checked again before it is installed |
| Addition to the installer | `apps/desktop/src-tauri/installer.nsh` |
| The line, the message and the settings | `apps/ui/src/features/update` |
| Publishing | `CHANGELOG.md`, `scripts/version.mjs`, `scripts/release.mjs`, `.github/workflows/release.yml`. How it goes is in [CONTRIBUTING.md](../../CONTRIBUTING.md#publishing-a-version) |
| Tests | `tests/update.test.mjs`, and the trial in `scripts/try-update.mjs` |

- One last job of the workflow writes `latest.json`, puts everything into a draft and publishes it. Until then nobody sees anything, so there is never half a release.
- The builds for a release use `release.json`, because a build with updates turned on stops without the private key. `npm run desktop:build` stays as it is.
- A version from the source code has no name of an installer in it, so it never looks for a new one.

The first version with the updater has to be installed by hand. Every later one comes by itself.

## Tried

`scripts/try-update.mjs` installs one version of the real app on a machine of GitHub, updates it to the next, and looks at everything afterwards. A session in a terminal, a project that waits and Python run all the time. On 30 December 2026:

| What | Windows | macOS | Linux |
| --- | --- | --- | --- |
| The new version opens by itself | 4.7 s after **Reload** | 6 s for the whole way | 4.6 s for the whole way |
| What was running goes on | Yes | Yes | Yes |
| Only files of the new version are left | Yes | Yes | Yes |
| A download that somebody changed | Refused | Not tried | Not tried |
| Special | The uninstaller leaves no old programs | The signature of the app is whole | Installed as root, without a question on this machine |

On Windows a script clicks through the page like a person. The page cannot be asked from outside on macOS and Linux, so there the app goes the same way without clicks. GitHub Actions requests this trial when a push to `main` includes a new version, complete notes and pictures. Run `npm run release:try` to request it separately.

Never tried: a Mac on which somebody has to choose **Open Anyway** first, the question for the password on Linux, and a proxy or a very slow connection.

## Decisions

Of 30 December 2026.

1. **Where are the releases?** In this repository, which is public now.
2. **May Fledgent look for a new version by itself?** Yes, each time the app is opened. This is the one exception to the rule that Fledgent uses the network only when somebody [opens or chooses something](../principles/FOCUS.md#peoples-data-and-files-stay-theirs).
3. **Is Update automatically on or off at first?** Off, like [every switch of this kind](../principles/UI-UX.md#reading-starts-by-itself-changing-waits-for-a-yes).
4. **An Apple certificate?** Not for now.

## Not known yet

- The first start on a real Mac after a download with the browser. The machines of GitHub do not go through that question.
- Whether macOS asks again for access to folders after an update.
- Whether an older version can read the data of a newer one. The updater never goes back by itself, but people could install an old version.

## Sources

- [Tauri: signing on macOS](https://v2.tauri.app/distribute/sign/macos/), [Apple: opening apps safely](https://support.apple.com/en-us/102445)
- [Tauri: Updater](https://v2.tauri.app/plugin/updater/) and the source of [tauri-plugin-updater 2.14.1](https://docs.rs/crate/tauri-plugin-updater/2.14.1/source/src/updater.rs)
- [Tauri issue 15134](https://github.com/tauri-apps/tauri/issues/15134): others have the problem with running programs, too
- GitHub: [releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases), [links to the newest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases), [limits of Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [Pages and private repositories](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), [build machines](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
