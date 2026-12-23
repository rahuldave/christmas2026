# Work on A little Christmas

Use the installed Blood skill and Blood 0.0.19. Read the workspace instructions in the parent `AGENTS.md` too.

Run `npm run build` after a shader change. The build copies `scene.wgsl` into `generated/scene.blood`, then uses Blood's first-party shader package. Do not edit the generated file by hand.

Run `blood test` while changing Blood code. Before finishing, run `npm run verify`. That command runs fresh native Blood tests, check, lint, Wasm tests, browser tests, and a strict Smalldocs build.

Keep every drawing path usable. Test WebGPU, the Canvas 2D fallback, reduced motion, phone layout, URL sharing, and picture export. State which browser engines and operating systems were tested.

Use the nossaifd skill for Markdown prose. Keep source blocks synchronized with `node tools/docs.mjs`. The code guide must explain any changed behavior.

Stop task servers and close task terminals when done. Keep `.blood`, `node_modules`, and the temporary outputs under `build/` out of commits and published pages. Those outputs include test screenshots. Publish only the compiled Wasm, generated shaders, and other app files selected by `tools/site.mjs`.
