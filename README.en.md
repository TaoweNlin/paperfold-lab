# Paperfold Lab

[中文](README.md) | [English](README.en.md)

Paperfold Lab is an interactive origami geometry simulator built with React, Three.js, and TypeScript. It focuses on the hands-on folding workflow: choosing paper, drawing creases, adjusting fold angles, folding a single layer or a visible stack, editing existing creases, following tutorials, saving work, and replaying the folding process.

Live demo: <https://taowenlin.github.io/paperfold-lab/>

GitHub: <https://github.com/TaoweNlin/paperfold-lab>

## Highlights

- Three.js workbench with orbit-style viewing, zooming, and camera reset.
- Face and layer-stack folding model, including legal 180-degree stacked paper folds.
- Persistent hinge constraint graph so already-folded connected faces move as rigid components.
- Single-layer and stack-fold modes to prevent accidental folding of hidden layers.
- Crease selection and secondary hinge adjustment without rolling history back first.
- Node snapping for corners, edges, crease lines, and intersections.
- Regular and special paper material tabs, including neon ink, holographic, pearlescent, and foil-like paper styles.
- Built-in tutorials: beginner paper plane, fox face, and small envelope.
- Local save slots for paper material, geometry state, history, and tutorial progress.
- Action replay that animates the folding history.

## Quick Start

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open:

```text
http://127.0.0.1:5173
```

On Windows, you can also double-click:

```text
start_origami_playground.bat
```

## Scripts

```powershell
npm run lint
npm run build
npm run preview -- --host 127.0.0.1
```

Build for the GitHub Pages subpath:

```powershell
npm run build -- --base=/paperfold-lab/
```

## Controls

- `C`: crease tool.
- `F`: fold tool.
- `V`: view tool.
- `M`: move the whole paper model.
- `S`: select a face or crease.
- `N`: toggle node snapping / free crease drawing.
- `Esc`: cancel the current draft or selection.

## Current Limits

- This is a geometric constraint simulation, not a finite-element, elasticity, stress, or dynamics simulator.
- Only straight creases are supported. Curved folds, wet folding, and continuous bending are out of scope for now.
- Self-intersection checks try to prevent obvious penetrations, but there is no full paper-thickness collision solver.
- Save slots use browser `localStorage`; there is no cloud sync.

## Stack

- React
- TypeScript
- Vite
- Three.js
- lucide-react

## License

MIT
