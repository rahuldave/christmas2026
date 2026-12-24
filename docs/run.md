---
title: Build and run the card
---

The project needs Blood 0.0.19, Node.js 22 or newer, LLVM Clang 20 or newer, `wasm-ld`, and `uv`. Clang needs its `wasm32` target. The build checks the compiler version and target before it starts.

Blood's general native requirement is Clang 16 or newer. This project uses Clang 20 or newer for WebAssembly, the compiled code that runs in the browser. An older Clang can reject the compiler's Wasm output.

## Install the tools on a Mac

Use an Apple Silicon Mac with macOS 15 or newer. Install the command line tools if they are missing:

```sh
xcode-select --install
```

Install [Homebrew](https://brew.sh/) if it is missing. Then install the remaining tools:

```sh
brew install llvm lld node uv
```

Download and inspect Blood's installer:

```sh
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh -o /tmp/install-blood.sh
less /tmp/install-blood.sh
sh /tmp/install-blood.sh --version 0.0.19
export PATH="$HOME/.blood/bin:$PATH"
blood --version
```

Set the Wasm tools on an Apple Silicon Homebrew installation:

```sh
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld
"$BLOOD_CC" --version
"$BLOOD_CC" --print-targets
"$BLOOD_WASM_LD" --version
```

The build can also find `wasm-ld` inside an installed Rust toolchain. That fallback does not make Rust a project dependency.

## Install the tools on Linux

Use a supported Blood host, such as Ubuntu 24.04 on an x86-64 machine with the required CPU instructions. Blood also has an arm64 release. Read the [Blood installation notes](https://github.com/anomalyco/blood/tree/v0.0.19#installation) for the host requirements.

Install Node.js 22 or newer using the [Node.js download page](https://nodejs.org/en/download). Choose Linux and your machine's architecture. Follow the [uv installation instructions](https://docs.astral.sh/uv/getting-started/installation/) for Linux. Then install LLVM 20 from the LLVM repository:

```sh
curl -fsSL https://apt.llvm.org/llvm.sh -o /tmp/install-llvm.sh
less /tmp/install-llvm.sh
sudo bash /tmp/install-llvm.sh 20
export BLOOD_CC=/usr/bin/clang-20
export BLOOD_WASM_LD=/usr/bin/wasm-ld-20
```

Use the Blood installer above to install version 0.0.19. The website runs in a browser after it is built. Visitors do not need Blood or Clang.

## Get and build the project

```sh
git clone https://github.com/rahuldave/christmas2026.git
cd christmas2026
npm ci
blood pkg fetch
npm run build
npm run docs
npm run site
```

`npm run build` compiles the native shader preparation program and executes it. It also translates the shader for WebGL 2, builds the two MIDI files, and compiles the Blood app to `web/app.wasm`. `npm ci` installs the pinned shader translator. The documentation build uses Smalldocs 0.5.13 through `uvx`, so a separate Smalldocs installation is unnecessary.

`npm run site` combines the app and guide in `_site/`. It refuses compiler caches, links to other filesystem paths, and unexpected build folders.

## Open the local website

```sh
node tools/serve.mjs
```

Open `http://127.0.0.1:4173/christmas2026/`. The guide is at `http://127.0.0.1:4173/christmas2026/learn/`.

Open `http://127.0.0.1:4173/christmas2026/?view=webgl` to try the WebGL 2 path without WebGPU. `?view=simple` explicitly selects the illustration. In a shared card URL, put either option before `#` to keep the card values in the fragment.

If port 4173 is busy, choose another port:

```sh
PORT=4174 node tools/serve.mjs
```

Press Control+C when finished. The server closes its connections and exits. Opening `index.html` as a file will not load the Wasm module correctly. Use the local server or the published HTTPS website.

## Run the checks

```sh
npx playwright install chromium firefox webkit
npm run verify
```

On a Linux server, install the browser libraries and a virtual display. The virtual display supplies a screen in software, so tests can run without a physical monitor.

```sh
sudo apt-get install -y libgl1-mesa-dri xvfb xauth
npx playwright install --with-deps --no-shell chromium firefox webkit
LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a --server-args="-screen 0 1920x1600x24" npm run verify
```

The Linux tests use the CPU for graphics. Firefox opens a browser window on the virtual display to test WebGL 2. The virtual display closes when the command ends.

Playwright is the tool that drives real browser engines in the tests. The browser tests start a temporary local server and close it when they finish, including after a failure.

To reproduce the verified Mac run, install [Google Chrome](https://www.google.com/chrome/). The test runner prefers Chrome at its standard Mac path and otherwise uses Playwright's Chromium. `BROWSER_EXECUTABLE` can select another compatible Chromium executable. The Mac browser checks require the real WebGPU drawing path.

The full verification can take longer on a fresh clone because Blood fetches its packages and the tools prepare browser engines. The [testing page](tests.md) explains the checks and saved results.
