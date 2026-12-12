# Socrates Video Pro

A local multitrack video editor for Windows, Linux, and macOS, with offline file conversion and optional studios for short-form video and layered image editing. Edit, animate, mix, convert, and export on your own machine. Desktop apps bundle the editing runtime and offline conversion engines. See the [1.4.0 changelog](CHANGELOG.md).

**Web support ended with version 1.3.2.** Version 1.3.6 and future releases are desktop-only. The final supported web ZIP remains available in the [1.3.2 release](https://github.com/NotThatRandomGuy/socrates-video-pro/releases/tag/v1.3.2). It continues to run locally, but receives no further web updates or converter features. Its updater may show newer desktop releases; use the 1.3.2 link for the final web download.

![Socrates Video Pro workspace](tests/screenshot.png)

## Install and run

Download the latest files from [Releases](https://github.com/NotThatRandomGuy/socrates-video-pro/releases/latest):

| Download | How to use it |
| --- | --- |
| `Socrates-Video-Pro-1.4.0-Setup-x64.exe` | Windows 10/11, 64-bit. Run the installer, choose a folder, and launch from Start or the desktop shortcut. Uninstall through Windows Settings. |
| `Socrates-Video-Pro-1.4.0-Portable-x64.exe` | Place in a writable folder and run. No installation is required. Recovery and media cache live in the adjacent `SocratesVideoPro-data` folder; keep that folder with the executable when moving it. |
| `Socrates-Video-Pro-1.4.0-Linux-x86_64.AppImage` | Linux x86-64, Ubuntu 22.04 or compatible. Make executable and launch; instructions below. |
| `Socrates-Video-Pro-1.4.0-Linux-amd64.deb` | Debian/Ubuntu x86-64. Install with the system package manager; instructions below. |
| `Socrates-Video-Pro-1.4.0-macOS-arm64.dmg` | macOS 13 or later on Apple silicon (M-series). Open the disk image and drag the app to Applications. |
| `Socrates-Video-Pro-1.4.0-macOS-x64.dmg` | macOS 13 or later on an Intel Mac. Open the disk image and drag the app to Applications. |

Windows executables are signed locally with a **self-signed** certificate attributed to NotThatRandomGuy. Windows can still show an unknown-publisher warning. The public certificate is included; its non-exportable private key stays on the signing machine. All release downloads are covered by a locally signed checksum list, including the Mac disk images, and Linux packages. See verification below.

### macOS installation

Open **Apple menu → About This Mac**. Choose the **arm64** download for an Apple M-series chip or **x64** for an Intel processor. Open the DMG, drag **Socrates Video Pro** into **Applications**, eject the disk image, and launch the installed copy. Opening a project from another machine requires its original media files so you can relink them.

The app bundles are ad-hoc signed. This release has no Apple Developer ID notarization, so Gatekeeper may ask you to approve the first launch. Verify the download first. If you choose to open it, follow the instructions under **System Settings → Privacy & Security**. [Apple’s guide to opening apps](https://support.apple.com/en-us/102445).

Use **Command** for the editing shortcuts shown below and **Option** for Alt. Closing the last window keeps the app in the Dock. Click the Dock icon to reopen the editor, or press **Command-Q** to quit.

Allow camera, microphone, or screen recording in **Privacy & Security** when prompted. Screen recording with system sound requires macOS 14.2 or later and capture support from the OS. Recovery and imported media are stored in the app's folder under `~/Library/Application Support`. [Electron screen capture support](https://www.electronjs.org/docs/latest/api/desktop-capturer).

### Linux installation

For AppImage:

```sh
chmod +x Socrates-Video-Pro-1.4.0-Linux-x86_64.AppImage
./Socrates-Video-Pro-1.4.0-Linux-x86_64.AppImage
```

If your distribution lacks AppImage's FUSE support, extract and run instead:

```sh
./Socrates-Video-Pro-1.4.0-Linux-x86_64.AppImage --appimage-extract
./squashfs-root/AppRun
```

For Debian/Ubuntu:

```sh
sudo apt install ./Socrates-Video-Pro-1.4.0-Linux-amd64.deb
socrates-video-pro
# To uninstall:
sudo apt remove socrates-video-pro
```

Linux keeps recovery and media cache in your user configuration directory (normally `~/.config/Socrates Video Pro`). Launch as your normal user. The AppImage requires working unprivileged user namespaces; if your distribution restricts them, use the Debian package with its installed sandbox helper. The app keeps Chromium's sandbox enabled. Wayland screen capture needs a working PipeWire desktop portal. Linux screen recording supports video and microphone capture; system-audio loopback is not provided by this desktop integration. Camera, microphone, codecs, and GPU support depend on your distribution and hardware.

For development, Node.js 24 and `npm start` launch the desktop app. The renderer's static files can still be served for automated UI tests, but this is not a supported web client.

## Audio, video, and image conversion

Click **Convert** beside Export, or choose **File → Convert audio, video, or image**. Choose Audio, Video, or Image, select a file, choose an output format and quality, then choose where to save it. Every format in each row can be read and converted into every other format in that row.

| Converter | Input and output formats |
| --- | --- |
| Audio | MP3, WAV, FLAC, AAC, OGG (Vorbis), M4A (AAC), WMA, Opus |
| Video | MP4, MKV, AVI, MOV, WebM, WMV, MPEG |
| Image | PNG, JPEG (also .jpg), WebP, BMP, TIFF (also .tif), ICO, GIF, HEIC (also .heif) |

Converters run locally using bundled FFmpeg 9.0.2 and ImageMagick 7.1.2-35 / magick-wasm 0.0.46. They need no internet connection, extra installation, account, or upload. Originals are protected, including links pointing to the same file. Conversion writes a temporary output in the destination folder and replaces the destination only after success. Cancelling or a failed conversion preserves any existing output.

Progress and cancellation are available while working. **Keep editing** closes the converter panel while the job continues; reopen Convert to see its progress or reveal the finished file. One conversion runs at a time. New jobs wait for editing exports and recordings to finish. Closing or quitting during conversion asks whether to keep it running or cancel it; the updater also waits for it to finish.

Audio converts the first audio track. Video converts the first video track and, when present, the first audio track; it omits subtitles, attachments, chapters, and extra tracks. MP4/MKV/MOV use H.264 and AAC; WebM uses VP9 and Opus; AVI uses MPEG-4 and MP3; WMV uses WMV2 and WMA; MPEG uses MPEG-2 and MP2 at 25 fps. Video output uses square pixels and even dimensions; anamorphic display proportions are retained. WMA and video audio are stereo; Opus uses 48 kHz.

Image conversion uses the first frame/page of animated or multipage inputs. JPEG, BMP, and HEIC flatten transparency onto white; other formats retain alpha where supported. Large icons fit within 256 × 256 pixels. Orientation is applied and images use sRGB. Image inputs are limited to 256 MB, 60 megapixels, and 16,000 pixels per side. HEIC output contains a real HEVC still image, including valid cropping for odd or tiny dimensions. Lossy formats can reduce quality; converting to a lossless format cannot restore detail already lost.

A container's extension does not guarantee its internal codec is supported. Damaged, encrypted, or unsupported streams fail with a message and leave the original intact. Converters create files; they do not replace the editor's timeline export or automatically import the result. Convert media to editor-friendly MP4, WAV, PNG, or JPEG when its original format cannot play in the editor.

See [converter engine notices and sources](CONVERTER-NOTICES.md) for third-party licensing and build information.

## Optional Image Studio

Choose **Install optional Image Studio** in Windows Setup, including when updating. On Windows portable, Linux, and macOS, select it in the component chooser. You can change either studio independently through **Help → Optional components**. Both components are bundled for offline installation.

**To edit a photo on its own**, open the welcome screen and switch from **Video Editing** to **Image Editing**. This switch appears when Image Studio is installed. Choose **Create Layered Image**, **Open Photo in Image Studio**, or **Open Image Studio Project**. **Save layers…** writes a self-contained `.svi` file with the artwork, editable text, imported fonts, masks, layer order, groups, and adjustment settings. Use **Welcome** to return to the workspace switch. The video project stays open while you work.

**To edit an image in a video**, right-click its timeline clip and choose **Edit in Image Studio**. **Apply to clip** adds an edited media item and points that clip to it. Other clips using the original keep their image. Video Undo restores the previous clip. Saving the video project embeds both the finished pixels and the editable layers. The image travels with the video project, renders on a base-only installation, and can be edited again when Image Studio is installed.

| Task | How to do it |
| --- | --- |
| Frame the image | Drag a selection and choose **Crop**, enter exact dimensions with **Resize**, rotate 90°, flip either axis, or enter a **Straighten** angle. Move individual layers with **Move layer**. |
| Organize layers | Add paint, photos, text, and groups in the right panel. Use the **Group** menu to move a layer into or out of a group. Adjust visibility, stacking order, opacity, blending, or locking. |
| Select and mask | Use rectangle, ellipse, freehand lasso, or contiguous magic wand. Tool options control feathering and wand tolerance. The blue overlay shows the selection. **Use selection as mask** keeps the selected area visible. **Clip to layer below** uses the next layer’s transparency. |
| Draw and retouch | Choose a brush, pencil, eraser, rectangle, ellipse, or two-color gradient. Alt-click (Option-click on Mac) to sample the clone stamp or healing brush. Blemish removal samples the area around the brush automatically. |
| Correct color and add effects | Change brightness, contrast, saturation, exposure, black and white levels, and the shadow, midpoint, and highlight controls of the tone curve. Blur, sharpen, glow, distortion, noise, and shadow remain adjustable. |
| Add type | Add a text layer, edit its contents, and set the font, size, fill, outline, and shadow. Import a local TTF, OTF, WOFF, or WOFF2 font to include it in the layered project. |
| Save and export | Ctrl/Cmd+S saves layers. Undo and Redo track image edits during the session. Choose a format beside **Export image…** to send the visible composite directly to the offline image converter. PNG, JPEG, WebP, BMP, TIFF, ICO, GIF, and HEIC are available. |

Image Studio opens still photos that the desktop runtime can decode directly, including PNG, JPEG, WebP, and BMP. For other sources, use **Convert** in the video workspace to create a PNG first. Canvas limits are 8,192 pixels per side and 12 megapixels total. A project can contain up to 64 layers including groups, one level of groups, and 60 megapixels of embedded layer and mask data. The layered file limit is 128 MB. Undo retains up to 24 recent edits within a memory budget. Export produces a single flattened image. Use **Save layers…** for an editable standalone copy.

## Optional Short Form Studio

Short Form Studio is an optional authoring component for edits, reels, and short videos. The installation payload is bundled for offline use. Its code is copied into the desktop user-data components folder and loaded only after you choose to install it. The base editor remains available with the component declined. Rendering support for saved masks and perspective is included in the editor so projects keep their appearance when the authoring component is disabled.

The Windows setup wizard includes an **Install optional Short Form Studio** checkbox during fresh installations and update installations. Existing installer choices are preselected. Portable Windows, Mac DMG, and Linux AppImage/DEB editions use the in-app component chooser during first-launch setup. Windows updates use the setup wizard's component checkbox. Other desktop editions offer component settings before showing the downloaded package. Use **Help → Optional components** to change your choice later. Disabling removes the installed desktop component code while keeping projects.

Click **Short Form** beside Text to open the workspace. Select a clip on the timeline before applying clip tools. Generated overlays and templates are added at the playhead. Edits are undoable and saved with the project.

| Tool | How it works |
| --- | --- |
| Animated text | Bounce, shake, glow, kinetic, and word-by-word title presets |
| Beat sync | Detect peaks in up to ten minutes of decoded music or create a BPM grid, review the resulting markers, then fit selected cuts and linked audio |
| Motion tracking | Choose a textured video point and track a selected overlay for up to 30 seconds, baking editable position keys |
| Rotoscoping and masking | Draw a subject outline at the playhead, repeat with the same point count to animate it, and choose to reveal or hide the outlined area |
| Speed ramping | Bake a gradual rate change into linked video/audio segments with continuous source offsets |
| Smooth zooms and shakes | Keyframed zooms, pans, and impact shakes |
| Visual effects | Editable glitch/distortion effects, explosion sparks, lightning, and particle overlays |
| Transitions | Wipes, spins, zooms, dissolves, and pushes using the editor's transition controls |
| Motion blur | Transform motion trails for keyframed movement |
| 3D animation | Tilt text and graphics as perspective-projected planes, animate turns, and adjust depth |
| Audio reaction | Bake decoded music amplitude into a visual clip's scale |
| Color correction | Color, lift/gamma/gain, and LUT grading controls |
| Templates | Vertical 9:16 canvases, animated intros, and caption designs |
| Expressions | Bake sine, pulse, or linear formulas into position, rotation, scale, or opacity keys |

Tracking uses local texture matching and needs review for occlusion, rapid movement, and changing appearance. Rotoscoping is a manual animated-outline workflow. Perspective tools animate 2D layers in 3D space. Expressions use the supported formulas shown in the interface. The resulting edits remain local and editable.

## Optional updates

The editor checks the [latest stable GitHub release](https://github.com/NotThatRandomGuy/socrates-video-pro/releases/latest) in the background after startup. A quiet **Update available** button lets you choose when to read the news. Connection failures leave editing available. Background checks fetch release information only.

**Update Now** lets desktop users choose a download location. The updater verifies the package against the release checksum list and its signature using the public certificate bundled with the app. Windows downloads also have their embedded signature checked. Download and file verification show their current stage, percentage, and byte counts. A connection that stops responding times out with a retry message, and cancelled or failed transfers remove their temporary files.

Installation is a separate choice. **Keep editing** leaves a verified download ready for later, including after restarting or going offline. Reopen it using **Update downloaded** or **Help → Downloaded update**. The file is checked again before use. A newer available release takes priority over an older cached download.

For Windows setup, save your project and finish playback, recording, or export. Choose **Open installer…**, then explicitly confirm **Open installer and close editor**. The updater saves a recovery checkpoint, starts the installer, and closes the editor only after Windows acknowledges the new process. This lets setup replace the old files. A failed checkpoint or launch leaves the editor open and the download available to retry. Setup offers separate checkboxes for Short Form Studio and Image Studio.

**Upgrading from 1.3.0 or earlier:** the updater fix cannot repair the copy already running. If its update stalls, save your project, close the editor, and run the downloaded installer yourself, or download the current installer from Releases. The corrected flow has been available since 1.3.2.

For portable Windows and Linux AppImage, finish editing, close the old application, and replace or launch the verified download yourself. Keep the portable app's adjacent data folder. Debian packages come with package-manager guidance. Mac downloads match Intel or Apple silicon and include disk-image installation guidance. Your existing edition and projects remain available while you decide.

Choose **Remind Me Later** for an hour, a day, or a week. **Skip This Update** suppresses that release. **Don’t notify me about future updates** disables background checks. These preferences survive upgrades in the desktop app's user data folder. Use **Help → Check for updates** manually or **Help → Update settings** to re-enable checks. Closing an update message dismisses that release's notification, and Help can open it again.

In the final 1.3.2 web edition, hosted deployments check whether that site has deployed a newer version before offering to reload. Save your project first. For a downloaded web archive, download and extract the new archive separately, then reopen your project there. Web notification preferences are stored in the browser profile.

## Opening older projects

Projects from 1.0.0, 1.1.0, 1.2.0, 1.2.5, 1.2.10, 1.3.0, and 1.3.2 have regression coverage for reopening, saving, and preserving their stored fields. Extra metadata is retained. Invalid files leave the current project and undo history intact.

Version 1.0.0 stored LUT filenames without the contents of the .cube files. The editor keeps those names and identifies missing lookup files. Reimport the original .cube files to restore those looks when their contents are unavailable. Continue to keep original video, audio, and images alongside your project files.

## Welcome and tutorial

Every launch offers **Create New Project**, **Open Existing Project**, **Open File in Editor**, and **Continue Editing** (or **Explore the Editor** for an empty workspace). Continue resumes the session recovered from this browser or desktop app. Open File imports video, audio, or images and places them in sequence from the playhead.

First startup offers an optional tutorial. Choose **Take the tutorial** to walk through the workspace, editing tools, recording, project files, and export. Use **Next**, **Back**, **Skip tutorial**, or **Finish**. The tutorial preserves your work. On later launches, its small button remains below the main actions. **Help → Tutorial** and **Help → Welcome screen** reopen them while editing. The first-run preference is stored locally for each browser profile or desktop installation.

## Start editing

1. Click **Import**, or drop video, audio, or images into the Media panel. Drag a media item onto the timeline. Double-clicking a media item also adds it.
2. Drag clips to arrange them, trim their edges, or press **S** to split at the playhead. Use the Inspector for transforms, text, effects, and audio controls.
3. Select a visual clip and drag it in the preview. Keep **Snap** enabled to align its visible center with the canvas center. Green guides show horizontal and vertical alignment. Hold **Alt** to bypass snapping, or **Shift** to constrain movement to one axis. The two **Center** buttons align selected clips precisely; animated positions receive a keyframe at the playhead.
4. Click **Crop canvas** above the preview to frame the final output. Drag the corners to resize, drag inside to move, or drag outside to draw a new rectangle. Choose a common ratio or enter exact pixel dimensions. **Apply crop** changes the preview and export dimensions while preserving clip sizes, positions, effects, and keyframes. Reopen the dialog to revise it; **Restore original** reveals the full composition. Cropping is undoable and saved with the project.
5. Click **Save** to download a `.vep.json` project. Click **Export** for video, or use **File** for PNG frames and WAV audio.

Canvas cropping applies to the whole project. The Inspector's clip crop controls trim an individual source. Changing project resolution or applying a project template clears the canvas crop and resizes the composition. Use **Project size** in Export to retain your crop's aspect ratio; other aspect ratios add margins while preserving the picture's proportions. Video dimensions are rounded to even pixels for codec compatibility, while PNG preserves exact dimensions.

## Files, recovery, and privacy

Media editing, conversion, and export happen locally. There is no upload service or account requirement. Optional Google Fonts are fetched from Google when online; offline use falls back to installed fonts, so typography can differ.

Autosave and imported media are cached in IndexedDB. Browser caches, installed-app data, and portable-app data are separate. A project file stores editing instructions, master volume and mute, and media references, **not the original media files**. Keep your originals alongside saved projects. To move a project between machines, copy both; then double-click missing items in the Media panel to relink them. Browser storage may be evicted or cleared, so autosave is recovery assistance rather than a backup.

Codec availability depends on the browser, hardware, and operating system. MP4/H.264 with AAC and WebM with Opus are offered where supported; unsupported video encoders fall back to WebM. HEVC and AV1 are optional. Unsupported source codecs may need conversion before import. Large projects require substantial RAM and disk space, and exports are assembled in memory. The desktop editions use the same editor and share these limits.

## Features

**Timeline**
- Unlimited video/audio tracks with mute / solo / lock / hide, per-track volume & pan, rename, reorder
- Select / Razor / Hand tools, multi-select (Shift/Ctrl, marquee), snapping to clip edges, playhead, markers, In/Out
- Overwrite and Ripple/Insert editing modes, ripple delete, ripple trim, close gaps, extract/lift In→Out
- Drag between tracks, Alt-drag to duplicate, linked audio/video (auto-created on import, unlink/relink)
- Frame-accurate trimming with source bounds, speed/duration (linked clips follow), freeze frame
- Markers (named/colored/ranged), In/Out points with loop playback
- Waveforms, video filmstrips, keyframe lane on clips (drag to retime, Alt-click to delete)
- Adaptive timecode ruler, Ctrl+wheel zoom at cursor, Alt+wheel track height, zoom to fit

**Compositing (per clip)**
- Position / scale (uniform or free) / rotation / anchor / opacity — all keyframeable with easing (linear, ease in/out, back, bounce, elastic, hold…)
- Fit modes (fit / fill / stretch / original), crop, rounded corners, 16 blend modes
- On-canvas gizmo: drag to move, 8 scale handles, rotation handle, Shift to constrain
- Motion presets (Ken Burns, pans, drift, float, pulse, shake, spin, bounce-in…)
- 24 transitions incl. true cross-transitions between adjacent clips (dissolve, dips, wipes, slides, push, zoom, iris, blur, spin, pop, clock, diagonal, blinds, pixelate)
- Adjustment layers (effects applied to everything below), solid/gradient generators, shapes, stickers

**Effects (GPU / WebGL2, all parameters keyframeable)**
- Color correction (exposure, brightness, contrast, saturation, vibrance, temperature, tint, hue, highlights, shadows, gamma), Lift/Gamma/Gain, Levels, 3D LUT (.cube)
- Chroma key (with color picker from preview, spill suppression), Luma key
- Gaussian blur, sharpen, glow, vignette, film grain, pixelate, posterize, invert, sepia, B&W, chromatic aberration, mirror, flip, wave distortion, drop shadow
- Shape masks (rect / ellipse / rounded) with feather, rotation, invert
- One-click Looks (Cinematic, Teal & Orange, Vintage, Noir, VHS, …)

**Text**
- Google Fonts + system fonts, weight, italic, size, letter spacing, line height, alignment, word-wrap box, case transform
- Solid/gradient fill, stroke, shadow, background box (padding/radius/opacity)
- 16 in-animations (typewriter, char/word/line reveals, pop, blur, wave…) and out-animations
- Title presets, lower thirds, captions, countdown

**Audio (Web Audio)**
- Sample-accurate scheduled playback, per-clip volume (keyframeable), pan, fades, mute, normalize
- 3-band EQ, high-pass / low-pass, presets (voice, bass boost, phone)
- Track & master mixing with solo/mute, live level meters
- Voice-over recording (with timeline playback), screen recording (with mic), webcam recording

**Export**
- Frame-accurate WebCodecs rendering (faster than real-time) to **MP4 (H.264/HEVC + AAC)** or **WebM (VP9/AV1/VP8 + Opus)** using built-in muxers
- Resolution presets up to 4K, frame rate, bitrate/quality, In→Out range, progress with ETA & cancel
- Real-time MediaRecorder fallback, WAV audio export, PNG frame export

**Project**
- Save/open `.vep.json` project files; autosave + media cache in IndexedDB (session recovery on reload)
- Missing-media relinking, undo/redo (200 steps), copy/paste/paste-attributes across tracks
- Project templates (YouTube, Reels, Square, Cinematic 24p letterbox, …), resolution/fps/background settings

## Keyboard shortcuts

Press `?` in the app for the full list. Highlights: `Space` play/pause · `J K L` shuttle · `← →` frame step · `I O` in/out · `M` marker · `S` split · `C V H` razor/select/hand · `N` snap · `R` ripple · `Del` delete (`Shift+Del` ripple) · `Ctrl+Z/Y` undo/redo · `Ctrl+C/X/V` clipboard · `Ctrl+D` duplicate · `Ctrl+T` text · `Ctrl+M` export · `= -` zoom · `Shift+Z` zoom to fit.

## Build from source

The desktop renderer uses plain HTML, CSS, and JavaScript with classic scripts. Node.js 24 and npm are needed for development and packaging. Install optional npm dependencies: they contain the platform-specific converter binaries.

```sh
npm ci
npm start           # desktop app
npm test            # syntax + browser regression suites
npm run prepare:converters # prepare the bundled engines (also run by start, tests, and builds)
npm run build:win   # Windows x64 installer and portable EXE in dist
npm run build:linux # Linux x64 AppImage and Debian package in dist
npm run build:mac   # macOS disk image for the build machine’s architecture
```

Build on the target operating system. The Mac release builds on separate Apple silicon and Intel machines. Dependency versions are pinned in `package-lock.json`; the 1.3.6 audit updates the desktop runtime, command-launch, archive, and filename-matching tools. An upstream moderate glob advisory remains in the unused optional Squirrel installer dependency; supported NSIS, portable, Linux, and Mac packages use the patched archive path. The converter engines are copied to resources, with no new renderer Node access. The desktop renderer is sandboxed, has no Node access, and requests permission for recording. The Windows installer supports per-user installation and directory selection. See [Electron security](https://www.electronjs.org/docs/latest/tutorial/security) for the underlying platform documentation.

The [release workflow](.github/workflows/release.yml) tests and packages Windows, Linux, and both Mac architectures on pushes to `main`, pull requests, and manual runs. A version tag creates a **draft** release after all four native jobs pass. The maintainer builds signed Windows packages locally, stages the draft files with `node scripts/release.mjs stage`, signs the manifest with `powershell -File scripts/sign-manifest.ps1`, and publishes with `node scripts/release.mjs publish`. Publishing verifies signatures, checksums, the tag, and successful release checks. Binaries are release assets rather than Git source files. Starting with 1.3.6, the workflow produces six desktop packages and no web ZIP.

### Signing and checking downloads

Download all assets into one folder. From this repository, run `node scripts/verify-release.mjs /path/to/downloads` to verify the manifest's RSA/SHA-256 signature and every listed file. Compare the printed certificate fingerprint with this published SHA-256 fingerprint:

```text
44:C3:F8:0F:45:42:FD:AA:66:C5:D0:D9:90:B1:40:F1:AB:75:32:BD:CA:99:30:43:29:4E:7E:8D:D3:14:FC:C3
```

You can also verify the detached manifest signature with `openssl dgst -sha256 -verify release-public-key.pem -signature SHA256SUMS.txt.sig SHA256SUMS.txt`, then use `sha256sum -c SHA256SUMS.txt` on Linux or `shasum -a 256 -c SHA256SUMS.txt` on macOS. Obtain the public key from this repository or compare the certificate fingerprint independently; a signature checked against an unverified replacement key cannot authenticate a download. Windows file Properties → Digital Signatures shows the embedded executable signature. Self-signing does not provide a publicly trusted publisher or timestamp. Do not install this certificate as a trusted root to hide warnings.

Maintainers can create their own local certificate with `powershell -File scripts/create-signing-certificate.ps1`, commit the public signing identity, then run `npm run build:win:signed` from a clean checkout. The build records its source commit, and release staging rejects packages from another commit. A new certificate changes the signing identity; update the published fingerprint for your own distribution. No private key belongs in GitHub or release assets.

## Tests

```
node tests/smoke.mjs      # boots the app headless in Chrome, exercises engine + export, reports console errors
node tests/interact.mjs   # mouse/keyboard interaction tests (drag, trim, snap, marquee, gizmo, menus)
node tests/fileproto.mjs  # verifies file:// operation (direct double-click of index.html)
node tests/canvas.mjs     # crop pixels, save/load, undo, snapping, dialogs, cropped export
node tests/audit.mjs      # project safety, editing, audio, GPU, recording and export regressions
node tests/version120.mjs # linked edits, media undo, recovery, fractional rates, audio and MP4 timing
node tests/version125.mjs # startup, tutorial, downloaded project round trips and damaged files
node tests/compatibility.mjs # projects generated with each earlier release
node tests/updates.mjs       # release versions, signatures, preferences, offline checks
node tests/update-transfer.mjs # corrupt transfers, cancellation, cleanup, hashing and installer launch
node tests/updater-ui.mjs    # download progress, deferred installation, offline retry and late cancellation
node tests/converters.mjs    # all 177 audio/video/image format pairs using real encoded files
node tests/converter-native.mjs # file protection, Unicode paths, cancellation, errors and cleanup
node tests/converter-ui.mjs  # controls, progress, background completion and unchanged projects
node tests/storage.mjs       # recovery storage open failures, aborted transactions and version changes
node tests/image-studio.mjs  # layered files, pixels, tools, converter handoff and timeline round trips
node tests/shortform.mjs     # consent, short-form tools, tracking, ramps, masks and tutorial clarity
node tests/screenshot.mjs # renders a populated project → tests/screenshot.png
```

The native release checks launch each packaged editor and export a short video. Browser tests also exercise real video and audio, mouse and keyboard editing, cropping, and direct-file operation. Camera hardware, microphone hardware, OS permission prompts, and Gatekeeper approval require hands-on testing on the target machine. macOS package checks run on macOS 15.

Requires Node ≥ 22 and Google Chrome or Edge installed. Node 24 is used in CI. Tests use isolated browser profiles and dynamically assigned local ports.

## License

[GNU GPL version 3](LICENSE) (GPL-3.0-only) — Copyright (c) 2026 NotThatRandomGuy. Third-party desktop components retain their respective licenses.
