"""Combine verified Rust distribution components into a relocatable guest archive."""
from pathlib import Path
import gzip
import sys
import tarfile

cache = Path(sys.argv[1])
with (gzip.GzipFile(sys.argv[2], "wb", compresslevel=1, mtime=0) as compressed,
      tarfile.open(fileobj=compressed, mode="w|") as target):
    for package in ("rustc", "rust-std", "cargo"):
        with tarfile.open(cache / (package + ".tgz"), "r|gz") as source:
            for member in source:
                path = member.name.split("/", 2)
                if len(path) != 3 or not member.isfile():
                    continue
                data = source.extractfile(member)
                member.name = path[2]
                target.addfile(member, data)
    with tarfile.open(cache / "libgcc.apk", "r:gz", ignore_zeros=True) as source:
        library = source.getmember("usr/lib/libgcc_s.so.1")
        data = source.extractfile(library)
        library.name = "lib/libgcc_s.so.1"
        target.addfile(library, data)
    with (cache / "musl.deb").open("rb") as data:
        info = tarfile.TarInfo("musl.deb")
        info.size = (cache / "musl.deb").stat().st_size
        target.addfile(info, data)
