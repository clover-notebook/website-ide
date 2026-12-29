# Build and host it yourself

The rules for contributors, people and AIs, are in [AGENTS.md](../AGENTS.md).

## Build and verify

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npx playwright install --with-deps chromium --only-shell
npm run e2e
npm run checks            # full checks, such as every feature of every library
```

The Playwright tests open a production build at the root of a local address, like the live site. To use a locally installed Chromium, set `CHROMIUM_PATH` to the executable. Run `npm run example` to regenerate the bundled notebook with real output.

## Hosting

Clover is published with GitHub Pages at [ide.clover-notebook.net](https://ide.clover-notebook.net/). The domain `clover-notebook.net` is registered at OVHcloud, whose DNS zone points this subdomain to GitHub. The custom domain is set under **Settings → Pages** of this repository, so no `CNAME` file is needed.

Clover was at `clover-notebook.github.io/IDE_website/` before. That address no longer works, because this repository was renamed from `IDE_website` and GitHub does not redirect the pages of a renamed repository. A browser that used Clover there can keep opening its offline copy, which no longer gets updates. Browsers keep files separately for each site, so files saved at the old address do not appear at the new one. If Clover still opens at the old address from the browser's offline copy, choose **File → Export workspace ZIP** there, then import the ZIP at the new address with **Open files**. Do not clear the old site's data before you have checked the imported files.

Deploy the contents of `dist/` to a static HTTPS origin, or serve them locally with `npm run preview`. Open the HTTP URL. Workers and offline storage require a web origin. The build uses relative paths and hosts the compiler, JavaScript and fonts together.

For GitHub Pages choose **Settings → Pages → Build and deployment → Source → GitHub Actions**. The [workflow](../.github/workflows/pages.yml) runs checks on pull requests, then builds and publishes pushes to `main`. It also supports **Run workflow**. Deployment uses GitHub's Pages environment.

After the service worker installs and one build with network access finishes, cached assets can support offline reload and compilation. Private browsing and storage eviction can affect availability. The compiler runs in a separate worker, and each program gets a fresh worker. The default runtime limit is 30 seconds, suspended during input. WebAssembly memory is limited to 128 MiB and terminal output to 512 KiB per run.

## Source and notices

The C library for C23 comes from [wasi-sysroot-wasm32-wasip1](https://www.npmjs.com/package/wasi-sysroot-wasm32-wasip1), like the one for C++, and from [C23_compat](https://github.com/S-L-A-K-E-R/C23_compat). A build compiles the sources of C23_compat for that library.

The compiler uses [llvm-core](https://www.npmjs.com/package/@wasm-idle/llvm-core) with assets from [clang-wasm](https://www.npmjs.com/package/@live-codes/clang-wasm). The editor uses CodeMirror 6. The WASI adapter extends browser_wasi_shim for live input. Browser builds include generated dependency notices in `third-party/notices.txt`. The third-party C libraries, with their versions, sources and licenses, are in [web-ide-libraries](https://github.com/clover-notebook/web-ide-libraries). Clover downloads them before a build from one fixed commit and checks every file. The Nord, Dracula, One Dark and Solarized palettes are adapted for contrast, and their licenses are in `src/vendor/palettes/`.

---

[All pages of the guide](README.md)
