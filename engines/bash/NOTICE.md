# The Bash that comes with Fledgent on Windows

A session works in Bash. Windows has none, so the app brings a small one for computers without Git for Windows. When Git for Windows is there, a session uses that one.

These programs are separate from Fledgent and have their own licenses. Nothing in them was changed. They are a part of [Git for Windows 2.56.1](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.2), which takes them from [MSYS2](https://www.msys2.org/). `parts.json` says which programs these are, and `etc/package-versions.txt` beside them says which version each package has. Only `etc/profile` is our own.

| Programs and libraries | License |
| --- | --- |
| bash, coreutils, diffutils, findutils, gawk, grep, gzip, less, patch, readline, sed, tar, which | GPL-3.0-or-later |
| util-linux (column, getopt, kill, mount, umount) | GPL-2.0-or-later, libraries LGPL-2.1-or-later |
| MSYS2 runtime (Cygwin) | LGPL-3.0-or-later with the linking exception of Cygwin |
| gmp, mpfr, libiconv, gettext | LGPL-3.0-or-later or LGPL-2.1-or-later |
| GCC runtime library | GPL-3.0-or-later with the GCC Runtime Library Exception |
| bzip2, ncurses, pcre2, xz, zlib, zstd | bzip2 license, MIT, BSD-3-Clause, 0BSD, Zlib, BSD-3-Clause |

The full texts are in the folder `licenses`.

## Source code

You can get the source code of every package, in exactly these versions, at no charge:

- `https://repo.msys2.org/msys/sources/NAME-VERSION.src.tar.zst`, with the name and version from `etc/package-versions.txt`, for example [bash-5.3.020-1](https://repo.msys2.org/msys/sources/bash-5.3.020-1.src.tar.zst)
- [the MSYS2 runtime of Git for Windows](https://github.com/git-for-windows/msys2-runtime)
