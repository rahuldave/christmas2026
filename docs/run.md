---
title: Build and run the card
---

You can use the [published card](https://rahuldave.com/christmas2026/) without installing anything. To change the code, get the project and build it on your computer.

The tools for this project are Blood 0.0.19, Node.js 22.19.0 or newer, LLVM Clang 20 or newer, `wasm-ld`, and `uv`. Clang must include its `wasm32` target for WebAssembly, or Wasm. Wasm is compiled code that a browser can run.

Blood's general native requirement is Clang 16 or newer. This project requires Clang 20 or newer for its Wasm build. The build checks that requirement. An older Clang may reject the compiler's Wasm output.

## Install the tools on a Mac

Use an Apple Silicon Mac with macOS 15 or newer. Install Apple's command line tools if they are missing:

```sh
xcode-select --install
```

Install [Homebrew](https://brew.sh/) if it is missing. Then install LLVM, its linker, Node.js, and uv:

```sh
brew install llvm lld node uv
```

Download Blood's versioned installer and inspect it before running it:

```sh
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh -o /tmp/install-blood.sh
less /tmp/install-blood.sh
sh /tmp/install-blood.sh --version 0.0.19
export PATH="$HOME/.blood/bin:$PATH"
blood --version
```

The last command should report Blood 0.0.19. Set the Wasm compiler and linker paths for an Apple Silicon Homebrew installation:

```sh
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld
"$BLOOD_CC" --version
"$BLOOD_CC" --print-targets
"$BLOOD_WASM_LD" --version
```

The target list must include `wasm32`. `wasm-ld` joins the compiled parts into the final Wasm file. The build can also find that linker inside an existing Rust installation. Rust itself is not a project requirement.

## Install the tools on Linux

Use a supported Blood host, such as an x86-64 Ubuntu 24.04 computer with the required CPU instructions. Blood also has an arm64 release. Check the [Blood installation notes](https://github.com/anomalyco/blood/tree/v0.0.19#installation) for your host.

Install Node.js 22.19.0 or newer from the [Node.js download page](https://nodejs.org/en/download). Choose Linux and your machine's architecture. Follow the [uv installation instructions](https://docs.astral.sh/uv/getting-started/installation/), then install LLVM 20:

```sh
curl -fsSL https://apt.llvm.org/llvm.sh -o /tmp/install-llvm.sh
less /tmp/install-llvm.sh
sudo bash /tmp/install-llvm.sh 20
export BLOOD_CC=/usr/bin/clang-20
export BLOOD_WASM_LD=/usr/bin/wasm-ld-20
```

Use the Blood installer in the Mac section to install version 0.0.19. That installer selects the supported release for the host.

## Get and build the project

Run these commands in a terminal:

```sh
git clone https://github.com/rahuldave/christmas2026.git
cd christmas2026
npm ci
blood pkg fetch
npm run build
npm run docs
npm run site
```

`npm ci` installs the exact JavaScript tool versions recorded by the project. `blood pkg fetch` gets the locked Blood packages.

`npm run build` builds and runs the shader preparation program on your computer. It then translates the shader for WebGL 2, builds the MIDI files, and compiles Blood to `web/app.wasm`.

`npm run docs` checks the code examples and renders the Markdown guide with Smalldocs 0.5.13 through `uvx`. You do not need a separate Smalldocs installation.

`npm run site` combines the app and guide in `_site/`. The [build chapter](build.md) shows the code behind each command.

## Open the local website

Start the local server:

```sh
node tools/serve.mjs
```

Open [the card](http://127.0.0.1:4173/christmas2026/) or [the guide](http://127.0.0.1:4173/christmas2026/learn/). The server runs until you press Control+C in that terminal.

Local photo sharing also needs the Worker. Follow the [photo service commands](photos.md#run-and-deploy-your-own-service) in a second terminal. Photo preview stays local, but **Share this card** must reach that service to save photos and return a short link.

Open `http://127.0.0.1:4173/christmas2026/?view=webgl` to try WebGL 2 directly. Use `?view=simple` for the flat illustration. Put these options before `#` in a shared card URL so the card values stay intact.

If port 4173 is busy, choose another port:

```sh
PORT=4174 node tools/serve.mjs
```

Open the same address with `4174` in place of `4173`. Press Control+C when finished. The server closes its connections and exits. Opening `index.html` directly as a file will not load Wasm correctly. Use HTTP locally or the published HTTPS site.

## Run the checks

Install the browser engines and run the full verification:

```sh
npx playwright install chromium firefox webkit
npm run verify
```

Playwright is the tool that operates real browser engines during tests. The tests start their own temporary server and close it even after a failure. You do not need to leave the preview server running.

On a Linux server, install browser libraries and a virtual display:

```sh
sudo apt-get install -y libgl1-mesa-dri xvfb xauth pulseaudio pulseaudio-utils
npx playwright install --with-deps --no-shell chromium firefox webkit
sh tools/test-linux.sh
```

The helper supplies a software screen and a private, silent audio output for browser tests. Linux uses the CPU for these graphics checks. Firefox opens its test window on that display. The helper closes its own audio process and temporary display when the command ends.

To reproduce the verified Mac run, install [Google Chrome](https://www.google.com/chrome/). The runner prefers its standard Mac path. Otherwise it uses Playwright's Chromium. `BROWSER_EXECUTABLE` can select another compatible Chromium executable. The Mac checks require the real WebGPU drawing method.

The [testing chapter](tests.md) explains the checks, saved reports, and limits. A fresh clone takes longer because the tools must download packages and browser engines.
