const cv = document.getElementById("cv");
const ctx = cv.getContext("2d");
const cw = document.getElementById("cwrap");

let shapes = [];
let sel = -1;
let tool = "select";
let fc = "#5b8dee";
let sc = "#1a3060";

let isDown = false;
let dmode = null; // 'draw' | 'move' | 'resize' | 'pen' | 'erase'
let dstart = null;
let moff = null; // mouse offset from shape corner when moving
let rh = -1; // active resize handle index
let ranch = null; // fixed corner during resize
let rcur = "default";
let prev = null; // shape preview while drawing

let pp = []; // polygon or pen points in progress
let brushSize = 3;
let cursorPos = null; // for eraser ring

const HR = 6; // handle radius

function sizeCanvas() {
  const r = cw.getBoundingClientRect();
  cv.width = r.width;
  cv.height = r.height;
  redraw();
}
new ResizeObserver(sizeCanvas).observe(cw);
sizeCanvas();

const HINTS = {
  select:
    "Click to select · Drag to move · Corner handles to resize · Delete to remove",
  rect: "Click and drag to draw a rectangle",
  circle: "Click and drag to draw a circle / ellipse",
  poly: "Click to place points · Double-click to close shape · Esc to cancel",
  pen: "Click and drag to draw freely · Adjust Size slider for stroke width",
  eraser:
    "Click and drag over shapes to erase them · Adjust Size for eraser radius",
};

function setTool(t) {
  if (tool === "poly" && t !== "poly") {
    pp = [];
    redraw();
  }
  if (tool === "pen" && t !== "pen") {
    pp = [];
  }
  tool = t;
  cursorPos = null;
  document
    .querySelectorAll(".btn[data-t]")
    .forEach((b) => b.classList.toggle("active", b.dataset.t === t));
  document.getElementById("hint").textContent = HINTS[t] || "";
  cv.style.cursor = t === "select" ? "default" : "crosshair";
  prev = null;
  redraw();
}

document.getElementById("bsize").oninput = (e) => {
  brushSize = +e.target.value;
  document.getElementById("bsize-val").textContent = brushSize;
};
document.getElementById("fc").oninput = (e) => {
  fc = e.target.value;
  if (sel >= 0) {
    shapes[sel].fill = fc;
    redraw();
    buildPanel();
  }
};
document.getElementById("sc").oninput = (e) => {
  sc = e.target.value;
  if (sel >= 0) {
    shapes[sel].stroke = sc;
    redraw();
    buildPanel();
  }
};

function syncColors(s) {
  if (s.type !== "pen") document.getElementById("fc").value = s.fill;
  document.getElementById("sc").value = s.stroke;
}

function mkRect(x1, y1, x2, y2) {
  return {
    type: "rect",
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
    fill: fc,
    stroke: sc,
  };
}
function mkCircle(x1, y1, x2, y2) {
  return {
    type: "circle",
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
    fill: fc,
    stroke: sc,
  };
}
function mkPoly(pts) {
  return {
    type: "poly",
    pts: pts.map((p) => ({ ...p })),
    fill: fc,
    stroke: sc,
  };
}
function mkPen(pts) {
  return {
    type: "pen",
    pts: pts.map((p) => ({ ...p })),
    stroke: sc,
    lw: brushSize,
    fill: "none",
  };
}

function getBounds(s) {
  if (s.type !== "poly" && s.type !== "pen")
    return { x: s.x, y: s.y, w: s.w, h: s.h };
  const xs = s.pts.map((p) => p.x),
    ys = s.pts.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// TL=0, TR=1, BR=2, BL=3 — opposite handle is (i+2)%4
function getHandles(s) {
  const { x, y, w, h } = getBounds(s);
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

function handleAt(s, mx, my) {
  const hs = getHandles(s);
  for (let i = 0; i < 4; i++) {
    const dx = mx - hs[i].x,
      dy = my - hs[i].y;
    if (dx * dx + dy * dy <= (HR + 3) ** 2) return i;
  }
  return -1;
}

function hitTest(s, mx, my) {
  if (s.type === "rect") {
    return mx >= s.x && mx <= s.x + s.w && my >= s.y && my <= s.y + s.h;
  }
  if (s.type === "circle") {
    const cx = s.x + s.w / 2,
      cy = s.y + s.h / 2,
      rx = s.w / 2,
      ry = s.h / 2;
    if (!rx || !ry) return false;
    return (mx - cx) ** 2 / rx ** 2 + (my - cy) ** 2 / ry ** 2 <= 1;
  }
  if (s.type === "poly") {
    // ray casting
    let inside = false,
      n = s.pts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const { x: xi, y: yi } = s.pts[i],
        { x: xj, y: yj } = s.pts[j];
      if (yi > my !== yj > my && mx < ((xj - xi) * (my - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
    return inside;
  }
  if (s.type === "pen") {
    // check distance from point to each segment
    const r = s.lw / 2 + 5;
    for (let i = 0; i < s.pts.length - 1; i++) {
      const { x: ax, y: ay } = s.pts[i],
        { x: bx, y: by } = s.pts[i + 1];
      const dx = bx - ax,
        dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2
        ? Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / len2))
        : 0;
      const px = ax + t * dx,
        py = ay + t * dy;
      if ((mx - px) ** 2 + (my - py) ** 2 <= r * r) return true;
    }
    return false;
  }
}

function topAt(mx, my) {
  for (let i = shapes.length - 1; i >= 0; i--)
    if (hitTest(shapes[i], mx, my)) return i;
  return -1;
}

function moveTo(s, nx, ny) {
  if (s.type !== "poly" && s.type !== "pen") {
    s.x = nx;
    s.y = ny;
    return;
  }
  const b = getBounds(s),
    ox = nx - b.x,
    oy = ny - b.y;
  s.pts = s.pts.map((p) => ({ x: p.x + ox, y: p.y + oy }));
}

function applyBounds(s, x, y, w, h) {
  w = Math.max(2, w);
  h = Math.max(2, h);
  if (s.type !== "poly" && s.type !== "pen") {
    s.x = x;
    s.y = y;
    s.w = w;
    s.h = h;
    return;
  }
  const b = getBounds(s);
  if (!b.w || !b.h) return;
  s.pts = s.pts.map((p) => ({
    x: x + ((p.x - b.x) / b.w) * w,
    y: y + ((p.y - b.y) / b.h) * h,
  }));
}

function drawShape(s, alpha) {
  ctx.save();
  if (alpha != null) ctx.globalAlpha = alpha;
  ctx.fillStyle = s.fill || "transparent";
  ctx.strokeStyle = s.stroke;
  ctx.lineWidth = 2;

  if (s.type === "rect") {
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.strokeRect(s.x, s.y, s.w, s.h);
  } else if (s.type === "circle") {
    const cx = s.x + s.w / 2,
      cy = s.y + s.h / 2,
      rx = s.w / 2,
      ry = s.h / 2;
    if (rx > 0 && ry > 0) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (s.type === "poly" && s.pts.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (s.type === "pen" && s.pts.length >= 2) {
    ctx.lineWidth = s.lw;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

const HCURS = ["nw-resize", "ne-resize", "se-resize", "sw-resize"];

function drawSelBox(s) {
  const { x, y, w, h } = getBounds(s);
  ctx.save();
  ctx.strokeStyle = "#3a9ff0";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x - 4, y - 4, w + 8, h + 8);
  ctx.setLineDash([]);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#3a9ff0";
  ctx.lineWidth = 1.5;
  for (const h of getHandles(s)) {
    ctx.beginPath();
    ctx.arc(h.x, h.y, HR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function redraw() {
  ctx.clearRect(0, 0, cv.width, cv.height);

  for (let i = 0; i < shapes.length; i++) {
    drawShape(shapes[i]);
    if (i === sel) drawSelBox(shapes[i]);
  }

  if (prev) drawShape(prev, 0.7);

  if (tool === "poly" && pp.length > 0) {
    ctx.save();
    ctx.strokeStyle = sc;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(pp[0].x, pp[0].y);
    for (let i = 1; i < pp.length; i++) ctx.lineTo(pp[i].x, pp[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#3a9ff0";
    for (const p of pp) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (tool === "pen" && pp.length >= 2) {
    ctx.save();
    ctx.strokeStyle = sc;
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pp[0].x, pp[0].y);
    for (let i = 1; i < pp.length; i++) ctx.lineTo(pp[i].x, pp[i].y);
    ctx.stroke();
    ctx.restore();
  }

  if (tool === "eraser" && cursorPos) {
    ctx.save();
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.arc(cursorPos.x, cursorPos.y, brushSize, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function mpos(e) {
  const r = cv.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

cv.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  const { x, y } = mpos(e);

  if (tool === "poly") return; // handled by click/dblclick

  if (tool === "pen") {
    pp = [{ x, y }];
    isDown = true;
    dmode = "pen";
    return;
  }
  if (tool === "eraser") {
    isDown = true;
    dmode = "erase";
    return;
  }

  if (tool === "select") {
    if (sel >= 0) {
      const h = handleAt(shapes[sel], x, y);
      if (h >= 0) {
        rh = h;
        ranch = { ...getHandles(shapes[sel])[(h + 2) % 4] };
        rcur = HCURS[h];
        cv.style.cursor = rcur;
        dmode = "resize";
        isDown = true;
        return;
      }
    }
    const hit = topAt(x, y);
    if (hit >= 0) {
      sel = hit;
      dmode = "move";
      isDown = true;
      const b = getBounds(shapes[sel]);
      moff = { x: x - b.x, y: y - b.y };
      cv.style.cursor = "grabbing";
      syncColors(shapes[sel]);
    } else {
      sel = -1;
    }
    buildPanel();
    redraw();
    return;
  }

  isDown = true;
  dmode = "draw";
  dstart = { x, y };
});

cv.addEventListener("mousemove", (e) => {
  const { x, y } = mpos(e);

  if (tool === "eraser") {
    cursorPos = { x, y };
    if (isDown && dmode === "erase") {
      for (let i = shapes.length - 1; i >= 0; i--) {
        if (hitTest(shapes[i], x, y)) {
          shapes.splice(i, 1);
          if (sel >= i) sel = sel > 0 ? sel - 1 : -1;
          buildPanel();
          break;
        }
      }
    }
    redraw();
    return;
  }

  if (tool === "poly" && pp.length > 0) {
    redraw();
    ctx.save();
    ctx.strokeStyle = sc;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(pp[pp.length - 1].x, pp[pp.length - 1].y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  if (tool === "pen" && isDown && dmode === "pen") {
    const last = pp[pp.length - 1];
    pp.push({ x, y });
    // draw only the new segment directly — faster than full redraw per point
    ctx.save();
    ctx.strokeStyle = sc;
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (!isDown) {
    if (tool === "select") {
      if (sel >= 0) {
        const h = handleAt(shapes[sel], x, y);
        if (h >= 0) {
          cv.style.cursor = HCURS[h];
          return;
        }
      }
      cv.style.cursor = topAt(x, y) >= 0 ? "grab" : "default";
    }
    return;
  }

  if (dmode === "resize" && sel >= 0) {
    const nx = Math.min(ranch.x, x),
      ny = Math.min(ranch.y, y);
    applyBounds(
      shapes[sel],
      nx,
      ny,
      Math.abs(x - ranch.x),
      Math.abs(y - ranch.y),
    );
    cv.style.cursor = rcur;
    redraw();
    return;
  }
  if (dmode === "move" && sel >= 0) {
    moveTo(shapes[sel], x - moff.x, y - moff.y);
    redraw();
    return;
  }
  if (dmode === "draw") {
    if (tool === "rect") prev = mkRect(dstart.x, dstart.y, x, y);
    if (tool === "circle") prev = mkCircle(dstart.x, dstart.y, x, y);
    redraw();
  }
});

cv.addEventListener("mouseup", () => {
  if (!isDown) return;

  if (dmode === "pen" && pp.length >= 2) {
    shapes.push(mkPen(pp));
    sel = shapes.length - 1;
    syncColors(shapes[sel]);
    buildPanel();
    pp = [];
  }
  if (dmode === "draw" && prev) {
    if (prev.w >= 5 && prev.h >= 5) {
      shapes.push(prev);
      sel = shapes.length - 1;
      syncColors(prev);
      buildPanel();
    }
    prev = null;
  }
  if (dmode === "move") cv.style.cursor = "grab";
  if (dmode === "resize") cv.style.cursor = rcur;

  isDown = false;
  dmode = null;
  rh = -1;
  ranch = null;
  redraw();
});

// polygon uses click/dblclick so a double-click doesn't add 2 points
cv.addEventListener("click", (e) => {
  if (tool !== "poly") return;
  if (e.detail > 1) return; // skip the 2nd click of a dblclick
  pp.push(mpos(e));
  redraw();
});

cv.addEventListener("dblclick", (e) => {
  if (tool !== "poly") return;
  if (pp.length >= 3) {
    shapes.push(mkPoly(pp));
    sel = shapes.length - 1;
    syncColors(shapes[sel]);
    buildPanel();
  }
  pp = [];
  redraw();
});

cv.addEventListener("mouseleave", () => {
  cursorPos = null;
  redraw();
});

document.addEventListener("keydown", (e) => {
  if (document.activeElement.tagName === "INPUT") return;
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    delSel();
  }
  if (e.key === "Escape" && tool === "poly") {
    pp = [];
    redraw();
  }
});

function delSel() {
  if (sel < 0) return;
  shapes.splice(sel, 1);
  sel = -1;
  buildPanel();
  redraw();
}
function clearAll() {
  shapes = [];
  sel = -1;
  pp = [];
  prev = null;
  buildPanel();
  redraw();
}

const ICONS = { rect: "▭", circle: "◯", poly: "⬠", pen: "✏" };
const NAMES = {
  rect: "Rectangle",
  circle: "Circle",
  poly: "Polygon",
  pen: "Stroke",
};

function buildPanel() {
  const list = document.getElementById("slist");
  if (!shapes.length) {
    list.innerHTML = '<div class="empty">No shapes yet</div>';
    return;
  }
  list.innerHTML = "";
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    const row = document.createElement("div");
    row.className = "srow" + (i === sel ? " on" : "");

    const dot = document.createElement("div");
    if (s.type === "pen") {
      dot.className = "sdot stroke-only";
      dot.style.background = s.stroke;
    } else {
      dot.className = "sdot";
      dot.style.background = s.fill;
      dot.style.outline = "2px solid " + s.stroke;
    }

    const lbl = document.createElement("span");
    lbl.textContent = ICONS[s.type] + " " + NAMES[s.type] + " " + (i + 1);

    row.append(dot, lbl);
    row.onclick = () => {
      sel = i;
      setTool("select");
      syncColors(s);
      buildPanel();
      redraw();
    };
    list.appendChild(row);
  }
}

buildPanel();
