const SVG_NS = "http://www.w3.org/2000/svg";

export type RuneVariant = "hud" | "campaign" | "result";

export interface RunicTabletController {
  root: HTMLElement;
  update: (ms50: boolean, msCore: boolean, msFull: boolean) => void;
}

interface RuneMeta {
  id: "valor" | "crystal" | "ascension";
  roman: string;
  name: string;
  requirement: string;
}

const RUNE_DEFS: RuneMeta[] = [
  { id: "valor", roman: "I", name: "Valor", requirement: "50% Damage" },
  { id: "crystal", roman: "II", name: "Core Shatter", requirement: "Core Down" },
  { id: "ascension", roman: "III", name: "Ascension", requirement: "Full Clear" },
];

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

function buildRuneSvg(kind: RuneMeta["id"], sizePx: number): SVGSVGElement {
  const svg = svgEl("svg", {
    viewBox: "0 0 40 48",
    width: String(sizePx),
    height: String(Math.round((sizePx * 48) / 40)),
    fill: "none",
    "aria-hidden": "true",
    class: "rune-svg",
  });

  svg.append(
    svgEl("path", {
      d: "M7 6 L20 2 L33 6 L35 42 L20 46 L5 42 Z",
      class: "rune-stone-recess",
    })
  );

  if (kind === "valor") {
    svg.append(
      svgEl("path", {
        d: "M20 8 L20 39 M12 18 L20 9 L28 18 M14 25 L20 20 L26 25 M16 34 L20 39 L24 34",
        class: "rune-glyph",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      })
    );
    svg.append(
      svgEl("path", {
        d: "M20 13 L23 17 L20 21 L17 17 Z",
        class: "rune-core-fill",
      })
    );
  } else if (kind === "crystal") {
    svg.append(
      svgEl("path", {
        d: "M20 8 L30 19 L27 33 L20 40 L13 33 L10 19 Z",
        class: "rune-glyph",
        "stroke-linejoin": "round",
      })
    );
    svg.append(
      svgEl("path", {
        d: "M20 9 L17 21 L23 25 L19 39 M11 20 L17 21 M29 20 L23 25",
        class: "rune-glyph-accent",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      })
    );
    svg.append(
      svgEl("circle", {
        cx: "20",
        cy: "23",
        r: "2.3",
        class: "rune-core-fill",
      })
    );
  } else {
    svg.append(
      svgEl("path", {
        d: "M20 7 L23.5 18.5 L34 23 L23.5 27.5 L20 40 L16.5 27.5 L6 23 L16.5 18.5 Z",
        class: "rune-glyph",
        "stroke-linejoin": "round",
      })
    );
    svg.append(
      svgEl("path", {
        d: "M12 12 L16 15 M28 12 L24 15 M12 34 L16 31 M28 34 L24 31",
        class: "rune-glyph-accent",
        "stroke-linecap": "round",
      })
    );
    svg.append(
      svgEl("path", {
        d: "M20 18 L24 23 L20 28 L16 23 Z",
        class: "rune-core-fill",
      })
    );
  }

  return svg;
}

export function createMiniRuneIcon(lit = true): SVGSVGElement {
  const svg = svgEl("svg", {
    viewBox: "0 0 20 24",
    width: "15",
    height: "18",
    fill: "none",
    "aria-hidden": "true",
    class: lit ? "mini-rune-icon lit" : "mini-rune-icon",
  });
  svg.append(
    svgEl("path", {
      d: "M10 2 L17 7 L15 21 L10 23 L5 21 L3 7 Z",
      stroke: "currentColor",
      "stroke-width": "1.5",
      fill: "rgba(247, 214, 107, 0.14)",
    })
  );
  svg.append(
    svgEl("path", {
      d: "M10 5 L10 19 M6.5 10.5 L10 6.5 L13.5 10.5 M7.5 15 L10 12.5 L12.5 15",
      stroke: "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );
  return svg;
}

export function createRunicTablet(variant: RuneVariant): RunicTabletController {
  const root = document.createElement("div");
  root.className = `runic-tablet runic-tablet-${variant}`;
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "0 of 3 Runes Lit");

  const sizePx = variant === "result" ? 44 : variant === "hud" ? 30 : 22;
  const cells: HTMLElement[] = [];
  const stateEls: HTMLElement[] = [];
  let prevFlags = [false, false, false];

  for (const def of RUNE_DEFS) {
    const cell = document.createElement("div");
    cell.className = `rune-slot rune-${def.id}`;
    cell.title = `Rune ${def.roman} (${def.name}): ${def.requirement}`;

    const glyphWrap = document.createElement("div");
    glyphWrap.className = "rune-glyph-wrap";
    glyphWrap.append(buildRuneSvg(def.id, sizePx));
    cell.append(glyphWrap);

    if (variant === "hud") {
      const cap = document.createElement("span");
      cap.className = "rune-hud-caption font-num";
      cap.textContent = def.id === "valor" ? "50%" : def.id === "crystal" ? "Core" : "100%";
      cell.append(cap);
    } else if (variant === "result") {
      const title = document.createElement("span");
      title.className = "font-crest text-xs font-bold tracking-wide rune-result-name";
      title.textContent = `Rune ${def.roman}: ${def.name}`;
      const req = document.createElement("span");
      req.className = "font-num text-[11px] font-semibold rune-result-req";
      req.textContent = def.requirement;
      const st = document.createElement("span");
      st.className = "font-num text-[10px] font-bold uppercase tracking-wider rune-result-state";
      st.textContent = "Dormant";
      cell.append(title, req, st);
      stateEls.push(st);
    }

    cells.push(cell);
    root.append(cell);
  }

  const update = (ms50: boolean, msCore: boolean, msFull: boolean): void => {
    const nextFlags = [ms50 || msFull, msCore || msFull, msFull];
    const litCount = nextFlags.reduce((acc, ok) => acc + (ok ? 1 : 0), 0);
    root.classList.toggle("ascended", msFull);
    root.setAttribute(
      "aria-label",
      msFull ? "All 3 Runes Ascended (100% Full Clear)" : `${litCount} of 3 Runes Lit`
    );

    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      if (!cell) {
        continue;
      }
      const nowLit = nextFlags[i] ?? false;
      const wasLit = prevFlags[i] ?? false;
      cell.classList.toggle("lit", nowLit);
      if (nowLit && !wasLit) {
        cell.classList.remove("igniting");
        void cell.offsetWidth;
        cell.classList.add("igniting");
      } else if (!nowLit) {
        cell.classList.remove("igniting");
      }
      const st = stateEls[i];
      if (st) {
        st.textContent = msFull ? "Ascended" : nowLit ? "Ignited" : "Dormant";
      }
    }
    prevFlags = nextFlags;
  };

  return { root, update };
}

export function createCampaignRuneTablet(earnedCount: number): HTMLElement {
  const clamped = Math.max(0, Math.min(3, Math.floor(earnedCount)));
  const tablet = createRunicTablet("campaign");
  tablet.update(clamped >= 1, clamped >= 2, clamped >= 3);
  return tablet.root;
}
