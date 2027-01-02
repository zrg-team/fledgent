#!/usr/bin/env python3
"""Start the selected guest tool, materializing a pinned package on first use."""
import os
import socket
import sys

name = os.path.basename(sys.argv[0])
package, port = {
    "node": ("NODE", 42001), "npm": ("NODE", 42001), "npx": ("NODE", 42001),
    "go": ("GO", 42002), "gofmt": ("GO", 42002),
    "cargo": ("RUST", 42003), "rustc": ("RUST", 42003),
    "rustdoc": ("RUST", 42003), "rust-lld": ("RUST", 42003),
}[name]
root = os.environ["FLEDGENT_" + package]
if not os.path.isfile(root + "/.ready"):
    # Fledgent inventories programs during setup. Answer its metadata probes from
    # the pinned release versions without downloading hundreds of MB.
    versions = {"node": "v24.20.0", "cargo": "cargo 1.101.0"}
    if name in versions and sys.argv[1:] == ["--version"]:
        print(versions[name])
        sys.exit(0)
    print("Preparing " + package + " on the workspace disk…", file=sys.stderr)
    with socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM) as guest:
        guest.connect((2, port))
        if guest.recv(1) != b"1":
            sys.exit("Installation failed. Check network access and browser storage.")

args = sys.argv[1:]
binary = root + "/bin/" + name
if package == "RUST":
    # The official musl toolchain includes its own linker and static target.
    if name == "rust-lld":
        binary = root + "/lib/rustlib/aarch64-unknown-linux-musl/bin/rust-lld"
    elif name in ("rustc", "rustdoc"):
        args = ["--sysroot", root, "-C", "linker=rust-lld", *args]
    loader = root + "/usr/lib/aarch64-linux-musl/libc.so"
    os.execv(loader, [loader, "--library-path", root + "/lib", binary, *args])
os.execv(binary, [binary, *args])
