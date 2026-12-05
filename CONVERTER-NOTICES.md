# Converter engine notices and sources

Socrates Video Pro is Copyright (c) 2026 NotThatRandomGuy, licensed GPL-3.0-only. Converter engines are separate third-party tools with unmodified upstream code. Their respective licenses continue to apply.

## FFmpeg and FFprobe

The desktop app bundles FFmpeg/FFprobe 9.0.2 GPL-3.0-or-later builds selected from the pinned @seankit packages. Packages include the license, exact binary hash, upstream download, build configuration, and corresponding-source location in BUILDINFO.json. These records and licenses are copied beside the binaries under resources/converter. The npm lockfile pins package integrity; preparation also verifies each upstream binary's published SHA-256 before platform signing. Packaging may add or replace executable signatures; the release checksum list verifies the final packages.

- [FFmpeg source, version 9.0.2](https://ffmpeg.org/releases/ffmpeg-9.0.2.tar.xz)
- [FFmpeg license and external library information](https://ffmpeg.org/legal.html)
- [Windows builds, dependency sources, and build configuration (Gyan)](https://www.gyan.dev/ffmpeg/builds/)
- [Linux build recipes and dependency sources (BtbN)](https://github.com/BtbN/FFmpeg-Builds)
- [Mac builds and build information (Martin Riedl)](https://ffmpeg.martin-riedl.de/)
- [Platform packaging scripts and provenance](https://github.com/seansongx/ffmpeg-npm)

These builds include libraries such as x264, x265, libvpx, LAME, Vorbis, and Opus. Refer to the exact platform BUILDINFO.json and upstream build recipes for the matching configuration and dependency source versions. The binaries are invoked with fixed argument arrays; no shell or user-supplied command line is exposed.

## ImageMagick / magick-wasm

ImageMagick is Copyright ImageMagick Studio LLC; magick-wasm is Copyright Dirk Lemstra and contributors. The bundled magick-wasm 0.0.46 wraps ImageMagick 7.1.2-35. Its complete NOTICE, including the licenses of linked image libraries, is distributed as resources/converter/ImageMagick-NOTICE.txt. The wrapper is Apache-2.0; ImageMagick uses its own GPLv3-compatible license.

- [magick-wasm source, version 0.0.46](https://github.com/dlemstra/magick-wasm/tree/0.0.46)
- [Native WebAssembly build recipes and dependency sources](https://github.com/dlemstra/Magick.Native)
- [ImageMagick source](https://github.com/ImageMagick/ImageMagick/tree/7.1.2-35)
- [ImageMagick license](https://imagemagick.org/license/)

HEIC input uses ImageMagick's libheif decoder. HEIC output uses FFmpeg's x265 encoder and Socrates' single-image HEIF container writer. Conversion runs in a worker/process separate from the editor; nothing is downloaded at application startup.
