---
title: How the Christmas card works
---

A little Christmas is a card that opens from a short link. Write a greeting, put messages and optional photos in the presents, and choose the snow, colours, lights, and music. The recipient opens the link to read your card. They choose **Play** if they want to hear the tune.

Choose **Make your own** to start a fresh card and clear the received link from the address bar. Choose **Edit this card** in the footer to keep and revise the open card. The [page chapter](page.md#start-your-own-card) shows both actions.

[Open the card](https://rahuldave.com/christmas2026/) or [get all the code on GitHub](https://github.com/rahuldave/christmas2026). The [run page](run.md) gives the commands to build your own copy.

This guide assumes that you can read a little code but have not used Blood before. Small excerpts sit beside their explanations. The complete files and downloads are at the end of each code chapter.

## Try the connection

These controls run the compiled Blood program used by the card. Turn the globe, change the snow, and switch the lights.

<iframe class="shader-lab" src="../lab/" title="Try the live Blood Christmas scene" loading="lazy"></iframe>

Blood stores the current scene settings. For example, `model.blood` gives the scene a starting camera position and clock:

<!-- SNIPPET: model.blood -->
```blood
pub struct Scene {
    pub card: Card
    pub yaw: f32 = -0.16
    pub pitch: f32 = 0.23
    pub zoom: f32 = 1.0
    pub time: f32 = 0.0
    pub last: f32 = -1.0
    pub shake: f32 = 0.0
    pub paused: bool = false
```
<!-- END SNIPPET: model.blood -->

A `struct` groups named values. Here, `yaw` turns the camera left or right, `pitch` tilts it, and `zoom` brings it closer. The `f32` type stores a number with a fractional part. The `bool` type stores `true` or `false`.

The browser calls that Blood program through WebAssembly, usually shortened to Wasm. Wasm is compiled code that a browser can run. This excerpt from `web/lab/lab.js` changes the saved snow amount when you move the slider:

<!-- SNIPPET: web/lab/lab.js -->
```javascript
  $('lab-snow').addEventListener('input', event => {
    core.setCard({ ...core.card, snow: Number(event.target.value) / 100 }); request();
  }, { signal: listeners.signal });
```
<!-- END SNIPPET: web/lab/lab.js -->

The slider gives a number from 0 to 100. Dividing by 100 gives Blood the 0 to 1 value it expects. `request()` asks the browser to draw the changed scene.

A shader then calculates each pixel's colour. This shader draws a small 3D world from the camera and scene settings. You will trace that work in the [shader chapter](shader.md).

## Follow the work through the files

Start with [building and running the project](run.md). Then follow one card from its saved words to its picture:

| Part | Question it answers | Read next |
|---|---|---|
| Blood model | Where are the words and scene settings stored? | [The model](model.md) |
| Wasm connection | How does JavaScript call Blood? | [The Wasm connection](wasm.md) |
| Scene shader | How do the tree, cabin, snow, and glass become pixels? | [The shader](shader.md) |
| Browser drawing | How does the browser run the shader? | [The renderer](renderer.md) |
| Card page | How do the editor and buttons change the card? | [The page](page.md) |
| Share link | What does each kind of link contain? | [URL sharing](sharing.md) |
| Small photos | How do photos fit in presents, and where does a short link get its card? | [Photos and saving](photos.md) |
| Music | Where do the MIDI notes come from, and how do they play? | [Music](music.md) |

The [simpler scene](fallback.md) is a separate illustration for browsers where both 3D methods fail. The [picture chapter](pictures.md) covers the PNG download. The [build](build.md), [tests](tests.md), and [file map](reference.md) chapters explain the remaining files.

## Know which parts come from Blood

The packages from the Blood project itself are named in `package.blood`:

<!-- SNIPPET: package.blood -->
```blood
    name: "christmas"
    version: "1.0.0"
    entry: "christmas.main"
    deps: [Dep { name: "shader", source: .Blood }, Dep { name: "math", source: .Blood }]
    caps: [.Fs, .Env, .Stdio]
```
<!-- END SNIPPET: package.blood -->

`shader` reads and prepares the graphics program. `math` supplies the point and direction calculations. The shader package also uses Blood's `color` package. Blood supplies the compiler, standard library, JSON reader, shader helpers, and a renderer that can calculate a reference picture on the CPU, the computer's main processor.

This project supplies the snow globe shader, browser drawing code, HTML page, and link format. It uses ordinary HTML fields and dialogs beside a drawing area called a canvas. It does not use a third-party 3D engine.

The browser tries WebGPU first, then WebGL 2. WebGPU and WebGL 2 are browser interfaces for drawing with the graphics hardware. Both run the same scene calculations. A build tool translates the shader into the language WebGL 2 accepts.

Only if both methods fail does the card use the Canvas illustration. A visitor can also choose it with **Simpler scene**. That illustration keeps the messages and controls, but its picture differs from the 3D globe.

Blood 0.0.19's supplied browser UI renderer draws rectangles and text. Its native Mac renderer supports more shapes. The [browser drawing code](https://github.com/anomalyco/blood/blob/v0.0.19/pkg/ui/web/js/render.js) does not draw the triangle, stroke, or image planes produced by its [window code](https://github.com/anomalyco/blood/blob/v0.0.19/pkg/ui/web/js/window.js). This app uses its own browser drawing code rather than `ui.web`.

## Sources and writing

`blood-version` and `package.lock` record the exact compiler and package versions. The [build record](https://rahuldave.com/christmas2026/build.json) identifies the tools and compiled Wasm file. The [Blood source](https://github.com/anomalyco/blood/tree/v0.0.19) describes the packages used here.

The guide follows [nossaifd](https://github.com/rahuldave/nossaifd), which credits Rosalind Reid for advice about explanations, figures, and document structure. [Smalldocs](https://docs.smallish.dev/) renders these Markdown pages with a local copy of the [Folio theme](https://github.com/rahuldave/smalldocs-folio).
