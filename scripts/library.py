"""Adds packages to a Python and translates its library, so that it starts faster and is smaller.

library.py FOLDER LIBRARY WHEEL...
"""
from compileall import compile_dir
from pathlib import Path
from py_compile import PycInvalidationMode
from shutil import rmtree
import sys
from zipfile import ZipFile


def main(root, library, *wheels):
    library = Path(root, library)
    for wheel in wheels:
        with ZipFile(wheel) as z:
            for name in z.namelist():
                if not name.endswith((".pyi", "/py.typed")):
                    z.extract(name, library / "site-packages")
    # Python takes these files as they are. Nobody compares them with sources, and nothing is ever
    # written into the app, which would break its signature on a Mac.
    fine = compile_dir(library, quiet=1, force=True, legacy=True, workers=0, stripdir=root,
                       invalidation_mode=PycInvalidationMode.UNCHECKED_HASH)
    if not fine:
        raise SystemExit("Some of the library could not be translated.")
    # What was translated before, and the sources. Python looks for them only without the new files.
    for folder in list(library.rglob("__pycache__")):
        rmtree(folder)
    for file in library.rglob("*.py"):
        file.unlink()


# The processes that help with it read this file too.
if __name__ == "__main__":
    main(*sys.argv[1:])
