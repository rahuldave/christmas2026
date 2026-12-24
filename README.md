# A little Christmas

A little Christmas is a snow globe card that you can send with a short link. Turn the globe, shake the snow, and open three presents. Each present holds a personal message and an optional photo in 256 gray shades. Photos keep their proportions and shrink to a long side of at most 512 pixels.

The presents begin with stock pictures of a winter cabin, hot chocolate, and a snowy Christmas tree. Open them to try the photo effects before making your card. Upload your own picture to replace a stock photo, or choose **Use stock photo** to restore it. The [photo guide](docs/photos.md) gives the credits and explains the functions that choose and draw each photo beside their code.

[Open the card](https://rahuldave.com/christmas2026/) or [read the code guide](https://rahuldave.com/christmas2026/learn/).

The app is written in the Blood programming language, using version 0.0.19. It compiles to WebAssembly (Wasm) and uses Blood's first-party `shader`, `math`, and `color` packages. WebGPU and WebGL 2 draw the same 3D scene. A Canvas 2D illustration runs if both 3D paths fail or you choose **Simpler scene**. The editor uses standard HTML fields and dialogs.

## Build and run

Install Blood 0.0.19, LLVM Clang 20 or newer with its `wasm32` target, `wasm-ld`, Node.js 22.19.0 or newer, and `uv`. The [setup page](docs/run.md) gives the commands for macOS and Linux.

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
2. Enter your messages, add optional photos, and choose Christmas music if you want it.
3. Choose **Preview my card**.
4. Choose **Share this card**.
5. Choose **Copy the link** in the share dialog.

**Make your own** starts with default names, messages, and scene settings. It clears the current card link from the address bar before opening the editor. Cancelling leaves that fresh card open. To keep and revise the card already open, choose **Edit this card** in the footer.

The browser keeps the whole photo and its proportions while making the smaller gray copy. It does not enlarge a small original. Preview does not upload it. The original photo stays on your device, and the small copy contains no camera information or original file name. A photo card stays in the current page until you share it, so reloading before then loses the draft.

**Share this card** sends the complete card to a Cloudflare Worker, a small server program. It stores the card in a private bucket in R2, Cloudflare's file storage, and returns a short link.

A card can hold up to three photos. With ordinary text, 1 GB (one billion bytes) holds about 1,250 cards with three 4:3 photos, or 950 with three square photos. The 1152 KiB record cap and total limit of 2,500 saves bound card files to about 2.95 GB. A KiB is 1,024 bytes. Unchanged stock pictures stay bundled with the app; changing one of their shapes stores a copy.

Open a present to tilt its photo, wrap it around a bubble, or turn it into a swirl. All shapes use the same small image. The [photo guide](docs/photos.md) explains the code, local server, storage limits, and deployment commands.

Older links that contain the card's words still work. When the saving service is unavailable, cards using only unchanged stock pictures can use that longer link format. No recipient account is needed.

A new card has **Jingle Bells** attached. Press the small **Play music** button in the letter to hear it, or **Stop music** to stop it. Opening a card never starts sound by itself.

To change the attached tune, choose **Edit this card** and use **Christmas music**. The editor also has **Preview music** and **Download MIDI**. Choose **No music** to remove the tune. Choose **Preview my card** to apply your change, then **Share this card**. The [music guide](docs/music.md) identifies the old printed scores and explains the MIDI files.

Anyone with the link can read the saved messages and photos. The app does not encrypt the card data. The service operator can also read saved cards. A link already sent keeps its original contents when you edit your own card.

## Read the code

The [guide](docs/index.md) explains every app module and includes the source that the build uses. The [file map](docs/reference.md) covers the page, shader, Blood code, browser code, tests, and build tools.

The project uses the [nossaifd writing guide](https://github.com/rahuldave/nossaifd). That guide credits Rosalind Reid for its advice about explanations, figures, and document structure.
