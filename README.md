# Drawing Tool

A simple drawing app that runs in the browser. No installs, no libraries — just open the file and start drawing.

**[Try it live](https://aahmed1009.github.io/drawing/drawing.html)**

![Overview of the drawing tool](screenshots/overview.png)

## What you can do

Pick a tool from the toolbar, choose your colors, and draw on the canvas. You can draw rectangles, circles, polygons, or just freehand with the pen. The eraser works like a brush too — adjust the size slider to make it bigger or smaller.

![Drawing shapes on the canvas](screenshots/shapes.png)

If you want to move something you already drew, switch to Select, click on it, and drag it. You can also grab the corner handles to resize it.

![Selecting and resizing a shape](screenshots/select.png)

The panel on the right shows a list of everything on the canvas. Clicking an item there selects it.

## Tools

- **Select** — click and drag shapes to move them, corner handles to resize
- **Rect** — drag to draw a rectangle
- **Circle** — drag to draw a circle
- **Polygon** — click to add points, double-click to finish
- **Pen** — draw freehand
- **Eraser** — erase parts of the canvas

## Files

```
drawing/
├── drawing.html
├── main.js
└── styles.css
```

Open `drawing.html` in any browser and it just works.
