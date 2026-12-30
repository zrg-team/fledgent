# The Python that comes with Fledgent

Two parts of Fledgent are written in Python: Microsoft Freehand, which runs the Bash of a session, and the engine that drafts and grows skills. The app brings its own Python for them, so nobody has to install one. It is not in PATH, and other programs do not notice it.

It is [CPython](https://www.python.org/) 3.13.18 as built by [python-build-standalone](https://github.com/astral-sh/python-build-standalone) (release 20261215), without the parts that nothing in here uses. Its library is there in translated form only. Nothing else was changed. `parts.json` has the address and the checksum of every file.

| Part | License |
| --- | --- |
| CPython | Python Software Foundation License 2, see `LICENSE.txt` in its folder |
| OpenSSL | Apache-2.0 |
| SQLite | Public domain |
| bzip2, expat, libffi, libuuid, mpdecimal, xz, zlib | bzip2 license, MIT, MIT, BSD-3-Clause, BSD-2-Clause, 0BSD, Zlib |
| pydantic 2.13.4, pydantic-core 2.46.4, annotated-types 0.9.0, typing-inspection 0.4.5 | MIT, see the folder `site-packages` |
| typing-extensions 4.16.0 | Python Software Foundation License 2, see the folder `site-packages` |
