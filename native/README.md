# Native Open Media Transport (OMT) Binaries

Switchboard's native OMT integration loads `libomt` (and its companion `libvmx` codec library) via `koffi` inside an isolated Electron utility process.

No proprietary or prebuilt native binaries are committed to this repository. Download the official MIT-licensed releases for your platform and place them under the folder matching `<platform>-<arch>`:

Release downloads:
https://github.com/openmediatransport/libomt/releases

## Required Directory Layout

| Platform / Arch | Folder | Files |
| --- | --- | --- |
| Windows x64 | `native/win32-x64/` | `libomt.dll`, `libvmx.dll` |
| macOS Apple Silicon | `native/darwin-arm64/` | `libomt.dylib`, `libvmx.dylib` |
| macOS Intel | `native/darwin-x64/` | `libomt.dylib`, `libvmx.dylib` |
| Linux x64 | `native/linux-x64/` | `libomt.so`, `libvmx.so` |
| Linux arm64 | `native/linux-arm64/` | `libomt.so`, `libvmx.so` |

## Optional Environment Override

During development you can point Switchboard at a custom `libomt` build without copying files:

```bash
export LIBOMT_PATH=/path/to/libomt.so
```

## Installing the FFI Loader (Desktop Electron Only)

Install `koffi` when packaging or running the desktop Electron build with native OMT enabled:

```bash
npm install koffi
```

## Verifying the Native Binding

Run the verification script to discover OMT sources on your network and log the frame size and FPS from the first source found:

```bash
npx tsx scripts/verify-omt.ts
```

## Packaging

`electron-builder.yml` automatically copies `native/${os}-${arch}` into `resources/native/${os}-${arch}` (via `extraResources`) and unpacks `node_modules/koffi/**/*` and `native/**/*` outside the `.asar` archive so the OS dynamic loader can open the libraries directly.
