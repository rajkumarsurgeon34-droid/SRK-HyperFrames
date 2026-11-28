<p align="center"><img src="apps/windows/build/icon.png" width="120" alt="SRK HyperFrames"></p>

<h1 align="center">SRK HyperFrames</h1>
<p align="center"><b>Make, edit and render videos from HTML — on your own PC.</b><br>
by <b>Dr. M. Rajkumar</b> · <a href="https://shazverse.com">ShazVerse Technologies</a></p>

---

## 💻 Windows 11 app

Download the latest **`SRK-HyperFrames-Setup-….exe`** (or the Portable `.exe`) from **[Releases](../../releases)**.

What it does:

- **New video** — start from a ready style (warm grain, kinetic type, product promo, charts, maps, 300+ catalog items) or from your own footage
- **Open in studio** — live timeline editor and preview for the project
- **Render** — MP4, WebM (transparent), MOV ProRes or GIF; draft, standard or high quality; 24–60 fps
- **Renders gallery** — play or locate every render
- FFmpeg is built in. On first launch, click **First-time setup** once to download the render browser (~150 MB).

Projects are saved in `Documents\SRK HyperFrames`.

The app's source is in [`apps/windows`](apps/windows). Every push to `main` that touches it builds a new release automatically ([workflow](.github/workflows/srk-windows.yml)).

## 🧩 Engine (the rest of this repo)

Everything outside `apps/` is the HyperFrames engine: CLI, renderer, studio, player, catalog, agent skills and docs. The original project README is in [README.upstream.md](README.upstream.md).

Quick start with the engine directly (Node.js 22+ and FFmpeg):

```bash
npx hyperframes init my-video
cd my-video
npx hyperframes preview   # live studio in the browser
npx hyperframes render    # render to MP4
```

> Note: large regression-test media under `packages/producer/tests` were stored with Git LFS upstream and are kept here only as small pointer files.

## 📜 Licence and credit

SRK HyperFrames is built on **[HyperFrames](https://github.com/heygen-com/hyperframes) by HeyGen**, used under the **Apache License 2.0** ([LICENSE](LICENSE), [NOTICE](NOTICE)). It is an independent build and is not affiliated with or endorsed by HeyGen.
