#!/usr/bin/env bash
# Installs every source control system that Tasks knows, for the tests in `tests/task-storage.test.mjs`.
# Ubuntu has most of them. The others come with a fixed version and their checksum. For Ubuntu on x64.
set -euo pipefail
kept=${1:-$HOME/.cache/source-control}
mkdir -p "$kept"

# File, checksum, address
get() {
  echo "$2  $kept/$1" | sha256sum --check --status 2> /dev/null && return
  curl --fail --silent --show-error --location --retry 3 --output "$kept/$1" "$3"
  echo "$2  $kept/$1" | sha256sum --check --quiet
}
get jj.tar.gz 8b9f6a597d9c06a6e12cc4462438ce0b19c8bf493344423f8d66a099601ffd2e \
  https://github.com/jj-vcs/jj/releases/download/v0.48.0/jj-v0.48.0-x86_64-unknown-linux-musl.tar.gz
get darcs.deb c21560b0347a9a47d04770cf7ba417fb64b7807b7597c5c253a7166bb61cc9a1 \
  https://snapshot.debian.org/archive/debian/20240601T000000Z/pool/main/d/darcs/darcs_2.16.5-1_amd64.deb
perforce=https://package.perforce.com/apt/ubuntu/pool/release/p/perforce
get p4.deb af7e15322e50d4ce4736c8cb5687a695205d08195d1ea20041ad21bac545d0c4 \
  "$perforce/p4-cli-base_2025.1-3138991~noble_amd64.deb"
get p4d.deb 3f525e3c069847c12c7e379b5f8d420c079d40790bea0ba04bcedee09ff257bb \
  "$perforce/p4-server-base-25.1_2025.1-3138991~noble_amd64.deb"

sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends \
  git mercurial subversion fossil brz "$kept/darcs.deb" > /dev/null
# These two bring a service that starts by itself. Only their programs are needed.
open=$(mktemp -d)
dpkg-deb --extract "$kept/p4.deb" "$open"
dpkg-deb --extract "$kept/p4d.deb" "$open"
tar --extract --gzip --file "$kept/jj.tar.gz" --directory "$open"
for name in p4 p4d jj; do
  file=$(find "$open" -type f -name "$name*" -perm -u+x | grep -E "/$name[0-9.-]*$" | head -n 1)
  sudo install "$file" "/usr/local/bin/$name"
done
rm -rf "$open"

for name in git hg svn svnadmin fossil brz darcs jj p4 p4d; do
  command -v "$name" > /dev/null || { echo "$name is missing" >&2; exit 1; }
done
