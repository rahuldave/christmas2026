---
title: Find every project file
---

Get the complete project from [GitHub](https://github.com/rahuldave/christmas2026). The [run chapter](run.md) gives the clone, build, and server commands.

Every code chapter shows short excerpts beside its explanations. Complete source listings and plain text downloads follow at the end. The build checks the short excerpts and refreshes the full listings from the actual files.

## App source

| File | What it does | Explanation |
|---|---|---|
| `model.blood` | Stores the card and calculates movement, clicks, and snow | [Model](model.md) |
| `browser.blood` | Makes selected Blood functions callable from the browser | [Wasm connection](wasm.md) |
| `main.blood` | Prepares shaders and a CPU reference picture | [Shader](shader.md) |
| `scene.wgsl` | Calculates the 3D scene's pixel colours | [Shader](shader.md) |
| `web/blood.js` | Loads Wasm, copies values, and keeps photos outside Blood | [Wasm connection](wasm.md) |
| `web/renderer.js` | Chooses drawing methods and runs WebGPU | [Renderer](renderer.md) |
| `web/webgl-renderer.js` | Runs the same 3D scene through WebGL 2 | [Compatible 3D](renderer.md#keep-the-3d-scene-in-webgl-2) |
| `web/simple-scene.js` | Draws the separate flat illustration | [Simpler scene](fallback.md) |
| `web/app.js` | Connects the editor, messages, and buttons | [Page](page.md) |
| `web/card-codec.js` | Checks values and writes or reads a card link | [Sharing](sharing.md) |
| `web/stock-photos.js` | Supplies three stock photos and their credits; chooses each present's photo | [Stock photo functions](photos.md#choose-the-photo-for-a-present) |
| `web/photo-data.js` | Fits photo dimensions, packs gray pixels, and checks the saved format | [Photo data](photos.md#make-the-small-copy) |
| `web/photos.js` | Shrinks whole photos without cropping, makes previews, and draws their shapes | [Photo views](photos.md#turn-the-photo-into-a-shape) |
| `web/card-service.js` | Saves and loads complete cards through the service | [Short links](photos.md#save-the-card-under-a-short-id) |
| `worker/index.js` | Stores cards and enforces shared save limits | [Card service](photos.md#save-the-card-under-a-short-id) |
| `worker/wrangler.jsonc` | Configures the service, storage, and request limits | [Service setup](photos.md#run-and-deploy-your-own-service) |
| `web/picture.js` | Arranges the scene and greeting in a PNG | [Pictures](pictures.md) |
| `web/music.js` | Reads MIDI files and plays them on request | [Music](music.md) |
| `music/scores.json` | Records the notes and old printed sources | [Music sources](music.md#identify-the-scores) |
| `web/index.html` | Provides fields, buttons, and dialogs | [Page](page.md) |
| `web/style.css`, `web/icons.css` | Style the page and draw the present icons | [Page](page.md) |
| `web/favicon.svg` | Supplies the browser tab icon | [Page](page.md) |
| `web/lab/index.html`, `web/lab/lab.js`, `web/lab/lab.css` | Provide the guide's live scene controls | [Renderer lab](renderer.md#try-the-scene-controls) |

## Project settings

`package.blood` names the Blood package and its direct dependencies:

<!-- SNIPPET: package.blood -->
```blood
Package {
    name: "christmas"
    version: "1.0.0"
    entry: "christmas.main"
    deps: [Dep { name: "shader", source: .Blood }, Dep { name: "math", source: .Blood }]
    caps: [.Fs, .Env, .Stdio]
```
<!-- END SNIPPET: package.blood -->

`entry` selects the native preparation program. `caps` lists host services that program may use, including files, environment settings, and terminal output. The WebAssembly (Wasm) module needs no such services from the page.

The exported functions are named explicitly:

<!-- SNIPPET: package.blood -->
```blood
    ffi: Ffi { symbols: [
        "open_card", "close_card", "reset_card", "set_card", "read_card", "scene_frame",
        "scene_drag", "scene_action", "scene_pick", "scene_snapshot",
        "project_gift", "snow_point"
    ] }
}
```
<!-- END SNIPPET: package.blood -->

`reset_card` lets the browser restore the default card and scene. The `ffi` list describes the functions other code can call. `browser.blood` gives them matching `@export` names. The [Wasm chapter](wasm.md) follows the calls from JavaScript into Blood.

`package.lock` pins the package source to a commit and content fingerprint. For example, its math entry is:

<!-- SNIPPET: package.lock -->
```text
    LockedDep {
      name: "math"
      url: "https://github.com/anomalyco/blood.git"
      version: "0.1.0"
      ref: "refs/tags/v0.0.19"
      commit: "2d107f137191b2c89b36998034017627a48fbf34"
      hash: "blake3:ed33d581885eda5b049506c1cff471befee739d664fd3d3f40aa65a416eff604"
      path: "pkg/math"
    }
```
<!-- END SNIPPET: package.lock -->

The lock file makes package selection repeatable. The file `blood-version` records 0.0.19, and the build returns an error for another compiler version.

`package.json` defines the main commands:

<!-- SNIPPET: package.json -->
```json
  "scripts": {
    "build": "node tools/build.mjs",
    "test": "node --test tests/*.test.mjs",
    "test:browser": "node tools/test-browser.mjs",
    "docs": "uvx --from smalldocs==0.5.13 smalldocs render docs --strict",
    "site": "node tools/site.mjs",
    "verify": "node tools/verify.mjs",
    "test:photos": "node tools/test-photos.mjs",
    "worker:dev": "wrangler dev --config worker/wrangler.jsonc --port 8787 --var ALLOWED_ORIGINS:http://127.0.0.1:4173",
    "worker:deploy": "wrangler deploy --config worker/wrangler.jsonc"
```
<!-- END SNIPPET: package.json -->

`npm run build` produces the runtime files. `npm test` runs the Node.js tests, and `npm run verify` runs the complete sequence. The documentation command pins Smalldocs 0.5.13.

The versions of the development tools are fixed too:

<!-- SNIPPET: package.json -->
```json
"devDependencies": {
  "esbuild": "0.28.2",
  "miniflare": "5.20261217.1",
  "naga-wasm": "31.1.0",
  "playwright": "1.66.1",
  "wrangler": "4.177.0"
},
```
<!-- END SNIPPET: package.json -->

Naga translates the shader during the build, and Playwright drives browser tests. Wrangler starts or deploys the Worker. esbuild combines the Worker modules for tests, and Miniflare supplies the local Worker runtime and storage. Card recipients load none of these npm tools. `package-lock.json` records npm's full dependency selection.

The Worker development tools require Node.js 22.19.0 or newer. The package records that minimum:

<!-- SNIPPET: package.json -->
```json
"engines": {
  "node": ">=22.19.0"
}
```
<!-- END SNIPPET: package.json -->

## Tools and tests

| File | What it does | Explanation |
|---|---|---|
| `tools/toolchain.mjs`, `tools/build.mjs` | Select tools and compile the app | [Build](build.md) |
| `tools/shader-gl.mjs` | Translate the shader for WebGL 2 | [Shader translation](build.md#translate-the-shader-for-webgl-2) |
| `tools/music.mjs` | Build the two MIDI files | [Music build](music.md#build-the-midi-files) |
| `tools/docs.mjs`, `tools/snippets.mjs` | Check nearby excerpts and refresh full listings | [Guide build](build.md#keep-the-guides-source-blocks-current) |
| `tools/files.mjs`, `tools/site.mjs` | Select and assemble the published files | [Build](build.md) |
| `tools/server.mjs`, `tools/serve.mjs` | Serve the local site and close it cleanly | [Build](build.md) |
| `tools/test-linux.sh` | Supply private software screen and audio output | [Linux checks](build.md#give-linux-tests-a-screen-and-sound-output) |
| `tools/check-links.mjs` | Check local resources and heading links | [Build](build.md) |
| `tools/verify.mjs` | Run all checks and save the report | [Tests](tests.md) |
| `tools/test-browser.mjs` | Test the page, input, sharing, and pictures | [Tests](tests.md) |
| `tools/test-compatibility.mjs` | Compare 3D pictures and test music in three engines | [Compatibility tests](tests.md#compare-the-3d-paths-and-test-music) |
| `tools/test-photos.mjs` | Check photo ratios, full edges, shape framing, sharing, reset, and failures | [Photo tests](tests.md#test-photos-and-saved-cards) |
| `tools/worker-runtime.mjs` | Run a local Worker with storage for tests | [Service tests](tests.md#test-photos-and-saved-cards) |
| `model_tests.blood` | Test Blood behaviour and boundary values | [Tests](tests.md) |
| `tests/wasm.test.mjs` | Execute the compiled module | [Tests](tests.md) |
| `tests/card-codec.test.mjs` | Check link formats and text validation | [Tests](tests.md) |
| `tests/photos.test.mjs` | Check dimensions, gray pixels, and photos beside the Wasm model | [Photo tests](tests.md#test-photos-and-saved-cards) |
| `tests/worker.test.mjs` | Check maximum photo records, refused requests, and concurrent saves | [Service tests](tests.md#test-photos-and-saved-cards) |
| `tests/picture.test.mjs` | Check line breaks and combined characters | [Tests](tests.md) |
| `tests/music.test.mjs` | Check MIDI notes, timing, and damaged input | [Tests](tests.md) |
| `tests/snippets.test.mjs` | Check that stale teaching excerpts fail | [Guide tests](tests.md#check-the-guide-and-publishing-inputs) |
| `.github/workflows/pages.yml` | Verify and deploy on GitHub Pages | [Build](build.md#publish-after-verification) |

## Generated files

`generated/scene.blood` holds the authored shader as a Blood string constant. The build creates it so native code and Wasm read the same shader. [Download that generated file](source/generated/scene.blood.txt).

The preparation program writes `web/scene.wgsl`, `web/scene.metal`, and `web/shader.json`. The browser build writes `web/app.wasm` and `web/build.json`. Shader translation produces `web/scene-gl.json`.

The music build writes `web/music/jingle-bells.mid` and `web/music/silent-night.mid`. The [music chapter](music.md) links both downloads and their printed sources.

You can [download the compiled Wasm](https://rahuldave.com/christmas2026/app.wasm), [read its build record](https://rahuldave.com/christmas2026/build.json), or [inspect the shader controls](https://rahuldave.com/christmas2026/shader.json).

Files under `build/` are local preparation and test outputs. The site does not publish that directory. The final verification report is copied to `web/verification.json` for publication.

## Guide and licenses

`docs/_smalldocs.yml` selects pages and navigation. `docs/assets/guide.css` adjusts Folio's colours and layout. The [build chapter](build.md) includes their source and downloads.

`README.md` explains how to start. `AGENTS.md` records instructions for coding agents. `LICENSE` covers the project's own code, and `web/COPYING.txt` carries Blood's MIT notice for the compiled program and shader helpers. It also carries the stock-photo credits and their Unsplash License link.

Blood is copyright 2026 Anomaly. The guide uses [Smalldocs](https://docs.smallish.dev/) with a local copy of the [Folio theme](https://github.com/rahuldave/smalldocs-folio). Its writing follows [nossaifd](https://github.com/rahuldave/nossaifd), including credit to Rosalind Reid for advice about explanations and document structure.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### package.blood

[Download package.blood](source/package.blood.txt).

<!-- SOURCE: package.blood -->
```blood
Package {
    name: "christmas"
    version: "1.0.0"
    entry: "christmas.main"
    deps: [Dep { name: "shader", source: .Blood }, Dep { name: "math", source: .Blood }]
    caps: [.Fs, .Env, .Stdio]
    ffi: Ffi { symbols: [
        "open_card", "close_card", "reset_card", "set_card", "read_card", "scene_frame",
        "scene_drag", "scene_action", "scene_pick", "scene_snapshot",
        "project_gift", "snow_point"
    ] }
}
```
<!-- END SOURCE: package.blood -->

### package.lock

[Download package.lock](source/package.lock.txt).

<!-- SOURCE: package.lock -->
```text
Lock {
  deps: [
    LockedDep {
      name: "color"
      url: "https://github.com/anomalyco/blood.git"
      version: "0.1.0"
      commit: "2d107f137191b2c89b36998034017627a48fbf34"
      hash: "blake3:cd96123c71c45a6918a9c776d73d48a75cae1024bd964741fdf65d6d545ee6c4"
      path: "pkg/color"
    }
    LockedDep {
      name: "math"
      url: "https://github.com/anomalyco/blood.git"
      version: "0.1.0"
      ref: "refs/tags/v0.0.19"
      commit: "2d107f137191b2c89b36998034017627a48fbf34"
      hash: "blake3:ed33d581885eda5b049506c1cff471befee739d664fd3d3f40aa65a416eff604"
      path: "pkg/math"
    }
    LockedDep {
      name: "shader"
      url: "https://github.com/anomalyco/blood.git"
      version: "0.1.0"
      ref: "refs/tags/v0.0.19"
      commit: "2d107f137191b2c89b36998034017627a48fbf34"
      hash: "blake3:94efc2510a26e49d4e127f802f17b1bf4ad78ff1781fe0e87d5bddfa14477ad2"
      path: "pkg/shader"
      deps: ["color"]
    }
  ]
}
```
<!-- END SOURCE: package.lock -->

### blood-version

[Download blood-version](source/blood-version.txt).

<!-- SOURCE: blood-version -->
```text
0.0.19
```
<!-- END SOURCE: blood-version -->

### package.json

[Download package.json](source/package.json.txt).

<!-- SOURCE: package.json -->
```json
{
  "name": "christmas2026",
  "version": "1.2.3",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "node tools/build.mjs",
    "test": "node --test tests/*.test.mjs",
    "test:browser": "node tools/test-browser.mjs",
    "docs": "uvx --from smalldocs==0.5.13 smalldocs render docs --strict",
    "site": "node tools/site.mjs",
    "verify": "node tools/verify.mjs",
    "test:photos": "node tools/test-photos.mjs",
    "worker:dev": "wrangler dev --config worker/wrangler.jsonc --port 8787 --var ALLOWED_ORIGINS:http://127.0.0.1:4173",
    "worker:deploy": "wrangler deploy --config worker/wrangler.jsonc"
  },
  "devDependencies": {
    "esbuild": "0.28.2",
    "miniflare": "5.20261217.1",
    "naga-wasm": "31.1.0",
    "playwright": "1.66.1",
    "wrangler": "4.177.0"
  },
  "engines": {
    "node": ">=22.19.0"
  }
}
```
<!-- END SOURCE: package.json -->
