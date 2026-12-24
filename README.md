# A little Christmas

A little Christmas is a snow globe card that you can send with a link. Turn the globe, shake the snow, and open three presents. Each present holds a personal message.

[Open the card](https://rahuldave.com/christmas2026/) or [read the code guide](https://rahuldave.com/christmas2026/learn/).

The app is written in the Blood programming language, using version 0.0.19. It compiles to WebAssembly (Wasm) and uses Blood's first-party `shader`, `math`, and `color` packages. WebGPU and WebGL 2 draw the same 3D scene. A Canvas 2D illustration runs if both 3D paths fail or you choose **Simpler scene**. The editor uses standard HTML fields and dialogs.

## Build and run

Install Blood 0.0.19, LLVM Clang 20 or newer with its `wasm32` target, `wasm-ld`, Node.js 22 or newer, and `uv`. The [setup page](docs/run.md) gives the commands for macOS and Linux.

```sh
git clone https://github.com/rahuldave/christmas2026.git
cd christmas2026
npm ci
blood pkg fetch
npm run build
npm run docs
npm run site
node tools/serve.mjs
```

Open `http://127.0.0.1:4173/christmas2026/`. Press Control+C to stop the server.

## Test the app

```sh
npx playwright install chromium firefox webkit
npm run verify
```

On Linux, follow [the test setup](docs/run.md#run-the-checks). Use the helper below to supply a private software screen and silent audio output.

```sh
sh tools/test-linux.sh
```

The verification command runs Blood tests, checks and lint. It builds and executes the Wasm exports and tests the card in browsers. When the graphics paths are available, it compares WebGPU and WebGL 2 pictures with the same scene drawn by Blood on the main processor (CPU). The comparisons use the same shader and settings. The command also tests MIDI playback, renders the guide, and checks the published files. The [testing page](docs/tests.md) explains each check and its limits.

## Share a card

1. Choose **Make your own**.
2. Enter your messages and choose optional Christmas music.
3. Choose **Preview my card**.
4. Choose **Share this card**.
5. Choose **Copy the link** in the share dialog.

**Make your own** starts with default names, messages, and scene settings. It clears the current card link from the address bar before opening the editor. Cancelling leaves that fresh card open. To keep and revise the card already open, choose **Edit this card** in the footer.

The app stores the text and scene choices after `#` in the URL. It has no database or account system.

Music is off by default. You can preview a short **Jingle Bells** or **Silent Night** excerpt while editing. The recipient chooses **Play** to listen; music never starts by itself. The [music guide](docs/music.md) identifies the old printed scores and explains the MIDI files.

Anyone with the link can read the messages. The text is encoded and may be compressed. It is not encrypted. A link already sent keeps its original contents when you edit your own card.

## Read the code

The [guide](docs/index.md) explains every app module and includes the source that the build uses. The [file map](docs/reference.md) covers the page, shader, Blood code, browser code, tests, and build tools.

The project uses the [nossaifd writing guide](https://github.com/rahuldave/nossaifd). That guide credits Rosalind Reid for its advice about explanations, figures, and document structure.
