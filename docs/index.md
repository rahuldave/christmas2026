---
title: How the Christmas card works
---

A little Christmas is a card that you can send without an account or a database. Its link holds the greeting, three present messages, choices for the winter scene, and optional music. The recipient opens the link to read the same card. Music starts only after the recipient chooses **Play**.

The app combines the Blood programming language, WebAssembly, and a shader. WebAssembly, or Wasm, is compiled code that a browser can run. A shader is a program that calculates the colour of each pixel on the graphics card.

[Open the card](https://rahuldave.com/christmas2026/) or [get the complete project](https://github.com/rahuldave/christmas2026).

## Try the connection

The controls below run the project's compiled Blood program. Turn the globe, change the snow, and switch the lights. The same shader and Wasm file run in the card.

<iframe class="shader-lab" src="../lab/" title="Try the live Blood Christmas scene" loading="lazy"></iframe>

The globe changes because the controls update Blood's scene state. The browser copies that state into two small blocks of bytes. The shader reads the bytes and draws the next picture.

## Follow the work through the files

| Part | What it does | Read next |
|---|---|---|
| Blood model | Holds the card, camera, clock, and opened presents | [The model](model.md) |
| Wasm connection | Lets browser code call Blood functions | [The Wasm connection](wasm.md) |
| Scene shader | Draws the tree, cabin, presents, snow, and glass | [The shader](shader.md) |
| Browser renderer | Sends the same scene settings to WebGPU or WebGL 2 | [The renderer](renderer.md) |
| Card page | Connects the editor, messages, buttons, and scene | [The page](page.md) |
| Share link | Encodes and reads the card in the URL | [URL sharing](sharing.md) |
| Music | Builds MIDI excerpts from old scores and plays them on request | [Music](music.md) |

The [fallback page](fallback.md) explains the illustration used when neither 3D path works or the visitor chooses **Simpler scene**. The [picture page](pictures.md) explains the PNG download. The [file map](reference.md) lists every source file, including tests and build tools.

## Know which parts come from Blood

The app uses Blood's first-party `shader` and `math` packages. The `shader` package also uses Blood's `color` package. The compiler, standard library, JSON reader, shader parser, shader helpers, and CPU reference renderer come from Blood.

The snow globe shader, browser renderer, page, and link format are code in this project. The app does not use a third-party 3D engine or Blood's `ui.web` package. We chose ordinary HTML fields and dialogs beside a custom shader canvas.

The build uses the pinned Naga translator to turn Blood's assembled shader into the language WebGL 2 accepts. Both 3D paths use the same scene, camera, lights, colours, and snow settings. The browser uses WebGPU first, WebGL 2 next, and the separate Canvas illustration as a last resort.

Blood 0.0.19's supplied browser UI renderer draws rectangles and text, while its native Mac renderer supports more shapes. The [browser rendering code](https://github.com/anomalyco/blood/blob/v0.0.19/pkg/ui/web/js/render.js) does not draw the triangle, stroke, or image planes produced by its [window code](https://github.com/anomalyco/blood/blob/v0.0.19/pkg/ui/web/js/window.js).

The [run page](run.md) starts from a fresh clone. The [build page](build.md) explains how the source becomes the website, and the [testing page](tests.md) explains what the tests measure.

## Sources and writing

The package versions are pinned in `blood-version` and `package.lock`. The [build record](https://rahuldave.com/christmas2026/build.json) identifies the compiler, Wasm target, and generated module. The [Blood source](https://github.com/anomalyco/blood/tree/v0.0.19) describes the packages used here.

The guide follows [nossaifd](https://github.com/rahuldave/nossaifd), which credits Rosalind Reid for advice about explanations, figures, and document structure. [Smalldocs](https://docs.smallish.dev/) renders the Markdown pages with a local copy of the [Folio theme](https://github.com/rahuldave/smalldocs-folio).
