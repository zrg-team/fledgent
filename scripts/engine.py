from importlib.util import MAGIC_NUMBER
import marshal
import sys
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist"
out.mkdir(parents=True, exist_ok=True)

def translated(source, name):
    """What Python makes of a file before it runs it. In here, it does not do that at every start.

    The number in front is the version of Python. Another version sees that and takes the source.
    The one after it says that nobody has to compare this with the source.
    """
    code = compile(source, name, "exec", dont_inherit=True, optimize=0)
    return MAGIC_NUMBER + (1).to_bytes(4, "little") + bytes(8) + marshal.dumps(code)


# The live shell stays separate from the offline learning engine.
for folder, file in (("learning", "engine.pyz"), ("freehand", "freehand.pyz")):
    source = root / "engines" / folder
    with zipfile.ZipFile(out / file, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(source.rglob("*")):
            if p.is_file() and (p.suffix == ".py" or p.name in ("LICENSE", "UPSTREAM.md")):
                name, body = p.relative_to(source).as_posix(), p.read_bytes()
                parts = {name: body}
                if p.suffix == ".py":
                    parts[name + "c"] = translated(body, name)
                for part, data in parts.items():
                    z.writestr(zipfile.ZipInfo(part), data, compress_type=zipfile.ZIP_DEFLATED)
