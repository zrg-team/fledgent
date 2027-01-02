"""Pack files so that the same content always makes the same archive.

pack.py ARCHIVE FOLDER ITEM...

The browser installs an archive again when its hash is new. The time of a build is no reason for that.
"""
from pathlib import Path
import gzip
import sys
import tarfile


def plain(info):
    info.mtime = info.uid = info.gid = 0
    info.uname = info.gname = ""
    # Windows knows no executable bit.
    info.mode = 0o755
    return info


archive, folder, *items = sys.argv[1:]
with (open(archive, "wb") as file,
      gzip.GzipFile("", "wb", fileobj=file, mtime=0) as compressed,
      tarfile.open(fileobj=compressed, mode="w") as target):
    for item in items:
        target.add(Path(folder, item), item, filter=plain)
