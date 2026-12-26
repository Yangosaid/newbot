#!/bin/bash
# Installs Blender 4.2 LTS (GPL-3.0) for headless use: blender -b --python script.py
# Needs network access to download.blender.org. ~350 MB download, ~1 GB on disk. Idempotent.
set -e
command -v blender >/dev/null && { blender --version | head -1; exit 0; }
V=4.2; F=$(curl -s https://download.blender.org/release/Blender$V/ | grep -o 'blender-4\.2\.[0-9]*-linux-x64\.tar\.xz' | sort -V | tail -1)
mkdir -p /opt/blender && cd /opt/blender && curl -s -o b.tar.xz "https://download.blender.org/release/Blender$V/$F" && tar -xf b.tar.xz && rm b.tar.xz
ln -sf "/opt/blender/${F%.tar.xz}/blender" /usr/local/bin/blender && blender --version | head -1
