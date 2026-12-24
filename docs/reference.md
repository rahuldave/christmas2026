---
title: Find every project file
---

The code guide includes complete source listings copied from the files used by the build. The table below maps each source file to its explanation. Generated files are identified separately.

## App source

| File | Purpose | Explanation |
|---|---|---|
| `model.blood` | Card data, scene state, camera, picking, particles | [Model](model.md) |
| `browser.blood` | Wasm exports and handle management | [Wasm connection](wasm.md) |
| `main.blood` | Native shader preparation program | [Shader](shader.md) |
| `scene.wgsl` | The authored 3D shader | [Shader](shader.md) |
| `web/blood.js` | JavaScript wrapper for the Wasm exports | [Wasm connection](wasm.md) |
| `web/renderer.js` | Renderer selection, WebGPU drawing, capture, cleanup | [Renderer](renderer.md) |
| `web/webgl-renderer.js` | The same 3D scene through WebGL 2 | [WebGL renderer](renderer.md#keep-the-3d-scene-in-webgl-2) |
| `web/simple-scene.js` | Canvas 2D fallback | [Simpler scene](fallback.md) |
| `web/app.js` | Page events, dialogs, editor, sharing, downloads | [Page](page.md) |
| `web/card-codec.js` | Validation and URL encoding | [Sharing](sharing.md) |
| `web/picture.js` | PNG layout and capture | [Pictures](pictures.md) |
| `web/music.js` | MIDI reader, playback, and cleanup | [Music](music.md) |
| `music/scores.json` | Notes and credits for the old printed scores | [Music sources](music.md#identify-the-scores) |
| `web/index.html` | Page structure and accessible controls | [Page](page.md) |
| `web/style.css`, `web/icons.css` | Layout, colours, forms, and present icons | [Page](page.md) |
| `web/favicon.svg` | The snow globe icon | [Page](page.md) |
| `web/lab/index.html`, `web/lab/lab.js`, `web/lab/lab.css` | Interactive scene example | [Renderer lab](renderer.md#try-the-scene-controls) |

## Project settings

`package.blood` names the package, dependencies, capabilities, entry point, and exported symbols. Capabilities describe which host services a native program may use. The browser module has no host imports.

`package.lock` pins the first-party packages to a Blood source commit and content hashes. `blood-version` records the compiler version. The build checks that version instead of upgrading it automatically.

<!-- SOURCE: package.blood -->
```blood
Package {
    name: "christmas"
    version: "1.0.0"
    entry: "christmas.main"
    deps: [Dep { name: "shader", source: .Blood }, Dep { name: "math", source: .Blood }]
    caps: [.Fs, .Env, .Stdio]
    ffi: Ffi { symbols: [
        "open_card", "close_card", "set_card", "read_card", "scene_frame",
        "scene_drag", "scene_action", "scene_pick", "scene_snapshot",
        "project_gift", "snow_point"
    ] }
}
```
<!-- END SOURCE: package.blood -->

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

<!-- SOURCE: blood-version -->
```text
0.0.19
```
<!-- END SOURCE: blood-version -->

`package.json` names the build and test commands. Playwright drives the browser tests. The pinned `naga-wasm` dependency translates the shader during the build. `package-lock.json` records the npm dependency versions. The published app loads neither Playwright nor the translator.

<!-- SOURCE: package.json -->
```json
{
  "name": "christmas2026",
  "version": "1.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "node tools/build.mjs",
    "test": "node --test tests/*.test.mjs",
    "test:browser": "node tools/test-browser.mjs",
    "docs": "uvx --from smalldocs==0.5.13 smalldocs render docs --strict",
    "site": "node tools/site.mjs",
    "verify": "node tools/verify.mjs"
  },
  "devDependencies": {
    "naga-wasm": "31.1.0",
    "playwright": "1.66.1"
  }
}
```
<!-- END SOURCE: package.json -->

## Tools and tests

| File | Purpose | Explanation |
|---|---|---|
| `tools/toolchain.mjs`, `tools/build.mjs` | Tool selection and compilation | [Build](build.md) |
| `tools/shader-gl.mjs` | Translate Blood's shader for WebGL 2 | [Shader translation](build.md#translate-the-shader-for-webgl-2) |
| `tools/music.mjs` | Build the two MIDI files | [Music build](music.md#build-the-midi-files) |
| `tools/docs.mjs`, `tools/files.mjs` | Source listings and explicit file lists | [Build](build.md) |
| `tools/site.mjs` | Assemble and inspect the website | [Build](build.md) |
| `tools/server.mjs`, `tools/serve.mjs` | Local HTTP server and cleanup | [Build](build.md) |
| `tools/check-links.mjs` | Internal resource and anchor checks | [Build](build.md) |
| `tools/verify.mjs` | Full verification sequence and report | [Tests](tests.md) |
| `tools/test-browser.mjs` | Browser, graphics, sharing, phone, and image checks | [Tests](tests.md) |
| `tools/test-compatibility.mjs` | WebGL artwork comparisons and MIDI checks in three engines | [Compatibility tests](tests.md#compare-the-3d-paths-and-test-music) |
| `model_tests.blood` | Blood behavior and boundary cases | [Tests](tests.md) |
| `tests/wasm.test.mjs` | Execute the compiled module | [Tests](tests.md) |
| `tests/card-codec.test.mjs` | URL and text validation checks | [Tests](tests.md) |
| `tests/picture.test.mjs` | Paragraph and combined-character layout checks | [Tests](tests.md) |
| `tests/music.test.mjs` | MIDI notes, timing, and malformed-input checks | [Tests](tests.md) |
| `.github/workflows/pages.yml` | Verify and deploy on GitHub Pages | [Build](build.md) |

## Generated files

`generated/scene.blood` contains the authored shader as a Blood string constant. It is generated by `tools/build.mjs`. [Download the generated constant](source/generated/scene.blood.txt).

The native preparation program writes `web/scene.wgsl`, `web/scene.metal`, and `web/shader.json`. The controls description comes from the shader's annotations. The browser build writes `web/app.wasm` and `web/build.json`.

`tools/shader-gl.mjs` produces the programs stored in `web/scene-gl.json`. `tools/music.mjs` produces `web/music/jingle-bells.mid` and `web/music/silent-night.mid`. The [music page](music.md) links the MIDI downloads and their printed sources.

You can [download the compiled Wasm](https://rahuldave.com/christmas2026/app.wasm), [read its build record](https://rahuldave.com/christmas2026/build.json), or [inspect the shader controls](https://rahuldave.com/christmas2026/shader.json). The files under `build/` are local test and preparation outputs. The site assembler does not publish that directory.

## Guide and licenses

`docs/_smalldocs.yml` selects pages and navigation. `docs/assets/guide.css` adjusts the Folio theme. The [build page](build.md) includes both files. The other Markdown files are the guide pages you are reading.

The repository's `README.md` explains how to start, and `AGENTS.md` records the workflow for coding agents. `LICENSE` covers the project's own code. `web/COPYING.txt` also carries Blood's MIT notice for the compiled program and shader helpers.

Blood is copyright 2026 Anomaly. The guide uses [Smalldocs](https://docs.smallish.dev/) and a local copy of the [Folio theme](https://github.com/rahuldave/smalldocs-folio). The writing follows [nossaifd](https://github.com/rahuldave/nossaifd), including its credit to Rosalind Reid for advice about explanations and document structure.
