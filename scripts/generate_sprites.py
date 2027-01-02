import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "web" / "assets" / "sprites"
MANIFEST_PATH = ROOT / "web" / "assets" / "manifest.json"

PALETTE = {
    ".": (0, 0, 0, 0),
    "k": (22, 19, 17, 255),
    "h": (14, 12, 10, 118),
    "g": (79, 109, 58, 255),
    "G": (96, 130, 70, 255),
    "d": (61, 88, 43, 255),
    "l": (124, 160, 88, 255),
    "p": (140, 126, 104, 255),
    "s": (118, 112, 102, 255),
    "S": (152, 144, 132, 255),
    "D": (80, 75, 68, 255),
    "L": (186, 178, 164, 255),
    "m": (54, 50, 45, 255),
    "w": (118, 76, 44, 255),
    "W": (154, 102, 60, 255),
    "u": (74, 46, 26, 255),
    "U": (188, 132, 82, 255),
    "i": (94, 108, 120, 255),
    "I": (140, 156, 170, 255),
    "j": (52, 60, 70, 255),
    "J": (200, 214, 226, 255),
    "y": (206, 154, 44, 255),
    "Y": (242, 198, 82, 255),
    "o": (134, 92, 20, 255),
    "O": (254, 236, 156, 255),
    "c": (44, 176, 204, 255),
    "C": (134, 242, 252, 255),
    "q": (22, 112, 142, 255),
    "Q": (14, 72, 98, 255),
    "r": (152, 42, 40, 255),
    "R": (206, 68, 60, 255),
    "v": (94, 24, 26, 255),
    "e": (44, 102, 62, 255),
    "E": (72, 142, 90, 255),
    "f": (26, 64, 38, 255),
    "b": (196, 154, 82, 255),
    "t": (226, 184, 142, 255),
    "T": (188, 142, 104, 255),
    "a": (138, 64, 184, 255),
    "A": (198, 128, 244, 255),
    "z": (74, 28, 108, 255),
    "n": (226, 108, 38, 255),
    "N": (252, 174, 68, 255),
    "x": (244, 248, 254, 255),
    "X": (194, 208, 224, 255),
    "P": (116, 214, 82, 255),
    "M": (172, 178, 186, 255),
    "V": (126, 132, 142, 255),
    "K": (82, 88, 98, 255),
    "B": (214, 148, 82, 255),
    "H": (166, 102, 48, 255),
    "F": (112, 64, 28, 255),
    "1": (156, 142, 124, 255),
    "2": (114, 102, 88, 255),
    "3": (74, 66, 56, 255),
    "4": (214, 208, 194, 255),
    "5": (166, 158, 142, 255),
    "6": (108, 102, 90, 255),
    "7": (96, 104, 132, 255),
    "8": (62, 68, 92, 255),
    "9": (36, 40, 58, 255),
    "Z": (236, 184, 255, 255),
    "@": (64, 52, 58, 255),
    "%": (42, 34, 40, 255),
    "&": (24, 18, 22, 255),
    "!": (255, 220, 118, 255),
    "^": (250, 252, 255, 255),
    "*": (216, 228, 244, 255),
    "~": (162, 180, 208, 255),
    "$": (188, 252, 255, 255),
    "(": (28, 36, 56, 255),
    ")": (48, 62, 92, 255),
    "[": (74, 96, 136, 255),
    "]": (118, 146, 188, 255),
    "{": (52, 30, 14, 255),
    "}": (38, 16, 58, 255),
    "+": (10, 44, 68, 255),
    "=": (68, 18, 16, 255),
    "_": (166, 224, 240, 255),
}

TIERS = {
    1: {
        "stone": ("S", "s", "D", "m"),
        "wood": ("U", "W", "w", "u"),
        "trim": ("W", "w", "u"),
        "metal": ("I", "i", "j", "m"),
        "glow": ("C", "c", "q", "x"),
        "cloth": ("R", "r", "v"),
        "banner": ("e", "E", "b"),
        "vein": "m",
    },
    2: {
        "stone": ("M", "V", "K", "j"),
        "wood": ("W", "w", "u", "j"),
        "trim": ("J", "I", "i"),
        "metal": ("J", "I", "i", "j"),
        "glow": ("C", "c", "q", "x"),
        "cloth": ("R", "r", "I"),
        "banner": ("E", "e", "J"),
        "vein": "I",
    },
    3: {
        "stone": ("1", "2", "3", "m"),
        "wood": ("B", "H", "F", "u"),
        "trim": ("B", "H", "F"),
        "metal": ("Y", "B", "H", "F"),
        "glow": ("C", "c", "q", "x"),
        "cloth": ("R", "r", "B"),
        "banner": ("E", "e", "B"),
        "vein": "B",
    },
    4: {
        "stone": ("4", "5", "6", "3"),
        "wood": ("Y", "y", "o", "F"),
        "trim": ("O", "Y", "y"),
        "metal": ("O", "Y", "y", "o"),
        "glow": ("$", "C", "c", "x"),
        "cloth": ("R", "r", "Y"),
        "banner": ("R", "r", "O"),
        "vein": "Y",
    },
    5: {
        "stone": ("7", "8", "9", "k"),
        "wood": ("I", "7", "8", "9"),
        "trim": ("Z", "A", "a"),
        "metal": ("J", "I", "7", "9"),
        "glow": ("Z", "A", "a", "z"),
        "cloth": ("A", "z", "Z"),
        "banner": ("a", "z", "Z"),
        "vein": "A",
    },
    6: {
        "stone": ("@", "%", "&", "k"),
        "wood": ("N", "n", "r", "&"),
        "trim": ("!", "N", "n"),
        "metal": ("!", "Y", "n", "v"),
        "glow": ("!", "N", "n", "R"),
        "cloth": ("n", "v", "!"),
        "banner": ("R", "v", "!"),
        "vein": "N",
    },
    7: {
        "stone": ("^", "*", "~", "I"),
        "wood": ("O", "Y", "y", "o"),
        "trim": ("O", "Y", "y"),
        "metal": ("^", "O", "Y", "y"),
        "glow": ("$", "C", "c", "^"),
        "cloth": ("C", "q", "O"),
        "banner": ("c", "q", "O"),
        "vein": "$",
    },
}


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    body = chunk_type + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)


def write_png(path: Path, width: int, height: int, rgba_rows: list[list[tuple[int, int, int, int]]]) -> None:
    raw = bytearray()
    for row in rgba_rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    compressed = zlib.compress(bytes(raw), 9)
    png = b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", compressed) + png_chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def blank(w: int, h: int) -> list[list[str]]:
    return [["." for _ in range(w)] for _ in range(h)]


def set_px(grid: list[list[str]], x: int, y: int, ch: str) -> None:
    if 0 <= y < len(grid) and 0 <= x < len(grid[0]):
        grid[y][x] = ch


def fill_rect(grid: list[list[str]], x: int, y: int, w: int, h: int, ch: str) -> None:
    gh = len(grid)
    gw = len(grid[0])
    for yy in range(max(0, y), min(gh, y + h)):
        for xx in range(max(0, x), min(gw, x + w)):
            grid[yy][xx] = ch


def draw_line(grid: list[list[str]], x0: int, y0: int, x1: int, y1: int, ch: str, thick: int = 1) -> None:
    dx = abs(x1 - x0)
    dy = abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx - dy
    x, y = x0, y0
    while True:
        if thick <= 1:
            set_px(grid, x, y, ch)
        else:
            fill_rect(grid, x, y, thick, thick, ch)
        if x == x1 and y == y1:
            break
        e2 = 2 * err
        if e2 > -dy:
            err -= dy
            x += sx
        if e2 < dx:
            err += dx
            y += sy


def fill_poly(grid: list[list[str]], pts: list[tuple[int, int]], ch: str) -> None:
    if len(pts) < 3:
        return
    min_y = max(0, min(p[1] for p in pts))
    max_y = min(len(grid) - 1, max(p[1] for p in pts))
    n = len(pts)
    for y in range(min_y, max_y + 1):
        xs: list[float] = []
        for i in range(n):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            if (y1 <= y < y2) or (y2 <= y < y1):
                t = (y - y1) / (y2 - y1)
                xs.append(x1 + t * (x2 - x1))
        xs.sort()
        for i in range(0, len(xs) - 1, 2):
            xa = max(0, int(round(xs[i])))
            xb = min(len(grid[0]) - 1, int(round(xs[i + 1])))
            for x in range(xa, xb + 1):
                grid[y][x] = ch


def stroke_poly(grid: list[list[str]], pts: list[tuple[int, int]], ch: str) -> None:
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        draw_line(grid, x1, y1, x2, y2, ch, 1)


def fill_diamond(grid: list[list[str]], cx: int, cy: int, rx: int, ry: int, ch: str) -> None:
    if rx <= 0 or ry <= 0:
        return
    for yy in range(cy - ry, cy + ry + 1):
        for xx in range(cx - rx, cx + rx + 1):
            if abs(xx - cx) * ry + abs(yy - cy) * rx <= rx * ry:
                set_px(grid, xx, yy, ch)


def stroke_diamond(grid: list[list[str]], cx: int, cy: int, rx: int, ry: int, ch: str) -> None:
    pts = [(cx, cy - ry), (cx + rx, cy), (cx, cy + ry), (cx - rx, cy)]
    stroke_poly(grid, pts, ch)


def fill_ellipse(grid: list[list[str]], cx: int, cy: int, rx: int, ry: int, ch: str) -> None:
    if rx <= 0 or ry <= 0:
        return
    for yy in range(cy - ry, cy + ry + 1):
        for xx in range(cx - rx, cx + rx + 1):
            dx = (xx - cx) / rx
            dy = (yy - cy) / ry
            if dx * dx + dy * dy <= 1.0:
                set_px(grid, xx, yy, ch)


def add_outline(grid: list[list[str]], outline: str = "k", ignore: set[str] | None = None) -> None:
    ign = ignore if ignore is not None else {".", "h"}
    h = len(grid)
    w = len(grid[0])
    to_mark: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if grid[y][x] in ign:
                for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = x + ox, y + oy
                    if 0 <= nx < w and 0 <= ny < h and grid[ny][nx] not in ign and grid[ny][nx] != outline:
                        to_mark.append((x, y))
                        break
    for x, y in to_mark:
        grid[y][x] = outline


def iso_prism(
    grid: list[list[str]],
    cx: int,
    base_cy: int,
    rx: int,
    ry: int,
    height: int,
    top_c: str,
    left_c: str,
    right_c: str,
    outline: str = "k",
) -> None:
    top_cy = base_cy - height
    for xx in range(cx - rx, cx + rx + 1):
        dx = xx - cx
        edge_drop = int(round((1.0 - abs(dx) / max(1, rx)) * ry))
        y_top_front = top_cy + edge_drop
        y_bot_front = base_cy + edge_drop
        face_c = left_c if dx < 0 else right_c
        for yy in range(y_top_front, y_bot_front + 1):
            if yy == y_bot_front or abs(dx) == rx:
                set_px(grid, xx, yy, outline)
            elif dx == 0:
                set_px(grid, xx, yy, right_c if yy > y_top_front else outline)
            else:
                set_px(grid, xx, yy, face_c)
    for yy in range(top_cy - ry, top_cy + ry + 1):
        for xx in range(cx - rx, cx + rx + 1):
            val = abs(xx - cx) * ry + abs(yy - top_cy) * rx
            if val <= rx * ry:
                if val >= rx * ry - max(rx, ry):
                    set_px(grid, xx, yy, outline)
                else:
                    set_px(grid, xx, yy, top_c)


def iso_pyramid(
    grid: list[list[str]],
    cx: int,
    base_cy: int,
    rx: int,
    ry: int,
    height: int,
    left_c: str,
    right_c: str,
    ridge_c: str,
    outline: str = "k",
) -> None:
    for step in range(height + 1):
        t = step / max(1, height)
        cur_rx = max(1, int(round(rx * (1.0 - t))))
        cur_ry = max(1, int(round(ry * (1.0 - t))))
        cy = base_cy - step
        for xx in range(cx - cur_rx, cx + cur_rx + 1):
            dx = xx - cx
            edge_y = cy + int(round((1.0 - abs(dx) / max(1, cur_rx)) * cur_ry))
            back_y = cy - int(round((1.0 - abs(dx) / max(1, cur_rx)) * cur_ry))
            for yy in range(back_y, edge_y + 1):
                if abs(dx) == cur_rx or (step == 0 and yy == edge_y):
                    set_px(grid, xx, yy, outline)
                elif dx == 0:
                    set_px(grid, xx, yy, ridge_c)
                elif dx < 0:
                    set_px(grid, xx, yy, left_c)
                else:
                    set_px(grid, xx, yy, right_c)
    set_px(grid, cx, base_cy - height, ridge_c)


def draw_crystal(
    grid: list[list[str]],
    cx: int,
    cy: int,
    w_half: int,
    h_top: int,
    h_bot: int,
    bright: str,
    mid: str,
    dark: str,
    spec: str,
) -> None:
    pts_left = [(cx, cy - h_top), (cx - w_half, cy), (cx, cy + h_bot)]
    pts_right = [(cx, cy - h_top), (cx + w_half, cy), (cx, cy + h_bot)]
    fill_poly(grid, pts_left, bright)
    fill_poly(grid, pts_right, dark)
    inner_left = [(cx, cy - h_top + 2), (cx - max(1, w_half // 2), cy), (cx, cy + max(1, h_bot - 2))]
    inner_right = [(cx, cy - h_top + 2), (cx + max(1, w_half // 2), cy), (cx, cy + max(1, h_bot - 2))]
    fill_poly(grid, inner_left, spec)
    fill_poly(grid, inner_right, mid)
    stroke_poly(grid, [(cx, cy - h_top), (cx + w_half, cy), (cx, cy + h_bot), (cx - w_half, cy)], "k")
    draw_line(grid, cx, cy - h_top + 1, cx, cy + h_bot - 1, mid, 1)


def add_iso_bricks(grid: list[list[str]], cx: int, base_cy: int, rx: int, ry: int, height: int, ch: str) -> None:
    for row in range(3, height - 1, 4):
        y_off = base_cy - row
        for xx in range(cx - rx + 2, cx + rx - 1, 4):
            dx = xx - cx
            edge_drop = int(round((1.0 - abs(dx) / max(1, rx)) * ry))
            set_px(grid, xx, y_off + edge_drop, ch)


def add_iso_band(grid: list[list[str]], cx: int, y_mid: int, rx: int, ry: int, ch_left: str, ch_right: str) -> None:
    for xx in range(cx - rx + 1, cx + rx):
        dx = xx - cx
        edge_drop = int(round((1.0 - abs(dx) / max(1, rx)) * ry))
        set_px(grid, xx, y_mid + edge_drop, ch_left if dx <= 0 else ch_right)


def add_corner_brackets(grid: list[list[str]], cx: int, base_cy: int, rx: int, ry: int, height: int, ch_bright: str, ch_mid: str) -> None:
    top_cy = base_cy - height
    draw_line(grid, cx - rx + 1, top_cy + 1, cx - rx + 1, base_cy - 1, ch_bright, 1)
    draw_line(grid, cx + rx - 1, top_cy + 1, cx + rx - 1, base_cy - 1, ch_mid, 1)
    draw_line(grid, cx, top_cy + ry + 1, cx, base_cy + ry - 1, ch_bright, 1)
    for dy in (2, max(2, height - 2)):
        set_px(grid, cx - rx + 2, base_cy - dy, ch_bright)
        set_px(grid, cx + rx - 2, base_cy - dy, ch_mid)


def add_iso_veins(grid: list[list[str]], cx: int, base_cy: int, rx: int, ry: int, height: int, ch_glow: str, ch_spec: str) -> None:
    for step_x in (-rx // 2, 0, rx // 2):
        xx = cx + step_x
        edge_drop = int(round((1.0 - abs(step_x) / max(1, rx)) * ry))
        y0 = base_cy - height + edge_drop + 1
        y1 = base_cy + edge_drop - 1
        draw_line(grid, xx, y0, xx + (1 if step_x < 0 else -1), y1, ch_glow, 1)
        set_px(grid, xx, (y0 + y1) // 2, ch_spec)


def draw_crown_ornament(grid: list[list[str]], cx: int, cy: int) -> None:
    draw_line(grid, cx - 4, cy + 1, cx + 4, cy + 1, "Y", 1)
    draw_line(grid, cx - 4, cy + 2, cx + 4, cy + 2, "y", 1)
    set_px(grid, cx - 4, cy, "O")
    set_px(grid, cx - 4, cy - 1, "^")
    set_px(grid, cx, cy, "O")
    set_px(grid, cx, cy - 1, "O")
    set_px(grid, cx, cy - 2, "$")
    set_px(grid, cx + 4, cy, "O")
    set_px(grid, cx + 4, cy - 1, "^")
    set_px(grid, cx - 2, cy + 1, "$")
    set_px(grid, cx + 2, cy + 1, "$")
    set_px(grid, cx, cy + 1, "^")


def draw_mote(grid: list[list[str]], x: int, y: int, bright: str = "$", core: str = "^") -> None:
    set_px(grid, x, y, core)
    set_px(grid, x - 1, y, bright)
    set_px(grid, x + 1, y, bright)
    set_px(grid, x, y - 1, bright)
    set_px(grid, x, y + 1, bright)


def draw_ember_sparks(grid: list[list[str]], pts: list[tuple[int, int]]) -> None:
    for idx, (x, y) in enumerate(pts):
        set_px(grid, x, y, "!" if idx % 2 == 0 else "N")
        if idx % 3 == 0:
            set_px(grid, x, y + 1, "n")


def draw_ember_cluster(grid: list[list[str]], x: int, y: int, hot: str = "!", mid: str = "N", base: str = "n") -> None:
    set_px(grid, x, y, hot)
    set_px(grid, x, y + 1, mid)
    set_px(grid, x - 1, y + 1, base)
    set_px(grid, x + 1, y + 1, base)


def draw_rune_spark(grid: list[list[str]], x: int, y: int, core: str = "^", glow: str = "$", edge: str = "c") -> None:
    set_px(grid, x, y, core)
    set_px(grid, x - 1, y, glow)
    set_px(grid, x + 1, y, glow)
    set_px(grid, x, y - 1, glow)
    set_px(grid, x, y + 1, glow)
    set_px(grid, x, y - 2, edge)
    set_px(grid, x, y + 2, edge)


def decorate_base_platform(grid: list[list[str]], lv: int, cx: int, base_cy: int, rx: int, ry: int, height: int) -> None:
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    if lv == 1:
        add_iso_bricks(grid, cx, base_cy, rx, ry, height, st_mortar)
        draw_line(grid, cx - rx + 2, base_cy - 1, cx - rx + 2, base_cy - height + 1, "w", 1)
        draw_line(grid, cx + rx - 2, base_cy - 1, cx + rx - 2, base_cy - height + 1, "u", 1)
    elif lv == 2:
        add_iso_bricks(grid, cx, base_cy, rx, ry, height, st_mortar)
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, "J", "I")
    elif lv == 3:
        add_iso_bricks(grid, cx, base_cy, rx, ry, height, st_mortar)
        add_iso_band(grid, cx, base_cy - height // 2, rx, ry, tr_hi, tr_mid)
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, tr_hi, tr_lo)
    elif lv == 4:
        add_iso_bricks(grid, cx, base_cy, rx, ry, height, st_mortar)
        add_iso_band(grid, cx, base_cy - height + 2, rx, ry, "O", "Y")
        add_iso_band(grid, cx, base_cy - 2, rx, ry, "Y", "y")
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, "O", "Y")
    elif lv == 5:
        add_iso_veins(grid, cx, base_cy, rx, ry, height, "A", "Z")
        add_iso_band(grid, cx, base_cy - height + 2, rx, ry, "A", "a")
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, "J", "I")
    elif lv == 6:
        add_iso_veins(grid, cx, base_cy, rx, ry, height, "n", "!")
        add_iso_band(grid, cx, base_cy - height + 2, rx, ry, "!", "N")
        add_iso_band(grid, cx, base_cy - 2, rx, ry, "N", "n")
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, "!", "N")
    elif lv == 7:
        stroke_diamond(grid, cx, base_cy + 2, rx + 2, ry + 1, "$")
        add_iso_band(grid, cx, base_cy - height + 2, rx, ry, "O", "Y")
        add_iso_band(grid, cx, base_cy - height // 2, rx, ry, "$", "C")
        add_corner_brackets(grid, cx, base_cy, rx, ry, height, "O", "Y")


def render_grid(grid: list[list[str]]) -> list[list[tuple[int, int, int, int]]]:
    return [[PALETTE[ch] for ch in row] for row in grid]


def make_grass_tile() -> list[list[str]]:
    rows = [
        "gGgGggdgGGggdgGg",
        "GgGggdGGgGgddgGG",
        "ggdgGGlGgggGggdg",
        "dgggGggGgddggGgg",
        "gGGgggGgggGglGgg",
        "gGlgdgGggGGgggGg",
        "ggggdgggGGggdggg",
        "gGgGgggGggdggGgg",
        "ggGggpdgGggGGgdg",
        "dgggGgGgglGgggGg",
        "gGGggdggGGggdggg",
        "gGlgGggGgggGggGg",
        "ggggdGgGggdggGlg",
        "gdgGggGggGGggggg",
        "gGGggdggGggdgGgg",
        "ggdgGggGGgGgggdg",
    ]
    return [list(r) for r in rows]


def make_stone_tile() -> list[list[str]]:
    rows = [
        "mmmmmmmmmmmmmmmm",
        "mLLSSSmLLSSSSSSm",
        "mLSSSDmLSSSSSSDm",
        "mSSSDDmSSSDDDDDm",
        "mDDDDDmDDDDDDDDm",
        "mmmmmmmmmmmmmmmm",
        "mLSSSSSSSmLLSSSm",
        "mSSSSSSSDmLSSSDm",
        "mSSSDDDDDmSSSDDm",
        "mDDDDDDDDmDDDDDm",
        "mmmmmmmmmmmmmmmm",
        "mLLSSmLLSSSSSSSm",
        "mLSSDmLSSSSSSSDm",
        "mSSDDmSSSDDDDDDm",
        "mDDDDmDDDDDDDDDm",
        "mmmmmmmmmmmmmmmm",
    ]
    return [list(r) for r in rows]


def make_wall(lv: int = 1) -> list[list[str]]:
    g = blank(20, 26)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]
    fill_diamond(g, 10, 21, 9, 4, "h")
    if lv == 7:
        stroke_diamond(g, 10, 20, 9, 4, "$")
    wall_h = [0, 8, 10, 11, 12, 12, 13, 13][lv]
    iso_prism(g, 10, 20, 8, 4, wall_h, st_top, st_left, st_right)
    add_iso_bricks(g, 10, 20, 8, 4, wall_h, st_mortar)
    top_y = 20 - wall_h
    if lv == 1:
        draw_line(g, 4, 17, 10, 20, "w", 1)
        draw_line(g, 10, 20, 16, 17, "u", 1)
        iso_prism(g, 7, top_y + 1, 3, 2, 2, "W", "w", "u")
        iso_prism(g, 13, top_y + 1, 3, 2, 2, "W", "w", "u")
    elif lv == 2:
        add_corner_brackets(g, 10, 20, 8, 4, wall_h, "J", "I")
        add_iso_band(g, 10, 15, 8, 4, "I", "j")
        iso_prism(g, 7, top_y, 3, 2, 3, st_top, st_left, st_right)
        iso_prism(g, 13, top_y, 3, 2, 3, st_top, st_left, st_right)
        set_px(g, 7, top_y - 2, "J")
        set_px(g, 13, top_y - 2, "I")
    elif lv == 3:
        add_iso_band(g, 10, 15, 8, 4, "B", "H")
        add_corner_brackets(g, 10, 20, 8, 4, wall_h, "B", "F")
        iso_pyramid(g, 7, top_y + 1, 3, 2, 4, "B", "H", "Y")
        iso_pyramid(g, 13, top_y + 1, 3, 2, 4, "B", "H", "Y")
        fill_rect(g, 9, 14, 2, 3, "B")
    elif lv == 4:
        add_iso_band(g, 10, top_y + 2, 8, 4, "O", "Y")
        add_iso_band(g, 10, 17, 8, 4, "Y", "y")
        add_corner_brackets(g, 10, 20, 8, 4, wall_h, "O", "Y")
        iso_prism(g, 6, top_y, 3, 2, 3, "O", "Y", "y")
        iso_prism(g, 14, top_y, 3, 2, 3, "O", "Y", "y")
        iso_prism(g, 10, top_y + 2, 3, 2, 4, "4", "5", "6")
        fill_rect(g, 9, 14, 2, 4, "O")
    elif lv == 5:
        add_iso_veins(g, 10, 20, 8, 4, wall_h, "A", "Z")
        add_iso_band(g, 10, top_y + 2, 8, 4, "A", "a")
        draw_crystal(g, 6, top_y - 1, 2, 4, 2, "A", "a", "z", "Z")
        draw_crystal(g, 14, top_y - 1, 2, 4, 2, "A", "a", "z", "Z")
        draw_crystal(g, 10, top_y + 1, 2, 3, 2, "Z", "A", "a", "x")
    elif lv == 6:
        add_iso_veins(g, 10, 20, 8, 4, wall_h, "n", "!")
        add_iso_band(g, 10, 17, 8, 4, "!", "N")
        iso_pyramid(g, 6, top_y + 1, 3, 2, 5, "@", "&", "!")
        iso_pyramid(g, 14, top_y + 1, 3, 2, 5, "@", "&", "!")
        set_px(g, 10, 14, "!")
        set_px(g, 10, 15, "N")
        set_px(g, 10, 16, "n")
        draw_ember_sparks(g, [(4, 5), (15, 4), (10, 6)])
    elif lv == 7:
        add_iso_band(g, 10, top_y + 2, 8, 4, "O", "Y")
        add_iso_band(g, 10, 16, 8, 4, "$", "C")
        iso_prism(g, 6, top_y, 3, 2, 3, "O", "Y", "y")
        iso_prism(g, 14, top_y, 3, 2, 3, "O", "Y", "y")
        draw_crystal(g, 10, top_y - 1, 3, 5, 3, "$", "C", "c", "^")
        set_px(g, 10, 14, "$")
        set_px(g, 10, 15, "^")
        set_px(g, 3, 5, "$")
        set_px(g, 16, 5, "$")
        set_px(g, 10, 1, "^")
    return g


def make_rubble() -> list[list[str]]:
    g = blank(20, 20)
    fill_diamond(g, 10, 14, 8, 4, "h")
    iso_prism(g, 6, 14, 4, 2, 3, "S", "D", "m")
    iso_prism(g, 13, 15, 4, 2, 2, "L", "S", "D")
    iso_prism(g, 10, 11, 3, 2, 2, "S", "D", "m")
    draw_line(g, 7, 13, 12, 11, "w", 1)
    set_px(g, 9, 14, "u")
    set_px(g, 11, 13, "C")
    return g


def make_core_building(lv: int = 1) -> list[list[str]]:
    g = blank(64, 76)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]

    fill_diamond(g, 32, 61, 29, 14, "h")
    base_h = 8 + (lv // 2)
    iso_prism(g, 32, 58, 26, 13, base_h, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 58, 26, 13, base_h)

    inner_base = 58 - base_h + 1
    iso_prism(g, 32, inner_base, 19, 10, 5 + (lv >= 4), tr_mid if lv >= 4 else mt_mid, mt_hi, mt_lo)
    pool_y = inner_base - (5 + (lv >= 4))
    fill_diamond(g, 32, pool_y, 14, 7, gl_lo)
    fill_diamond(g, 32, pool_y, 10, 5, gl_mid)
    fill_diamond(g, 32, pool_y, 6, 3, gl_hi)
    if lv >= 4:
        stroke_diamond(g, 32, pool_y, 14, 7, tr_hi)

    pylon_h = 13 + lv
    pylons = [(13, 46, pylon_h), (51, 46, pylon_h), (32, 36, pylon_h - 2)]
    for px, py, ph in pylons:
        iso_prism(g, px, py, 4, 2, ph, tr_hi, st_left, st_right)
        if lv >= 2:
            add_iso_band(g, px, py - ph // 2, 4, 2, tr_hi, tr_mid)
        if lv == 3:
            iso_pyramid(g, px, py - ph, 4, 2, 5, "B", "H", "Y")
        elif lv == 4:
            iso_prism(g, px, py - ph, 5, 3, 2, "O", "Y", "y")
        elif lv == 6:
            iso_pyramid(g, px, py - ph, 4, 2, 6, "@", "&", "!")
        elif lv == 7:
            iso_pyramid(g, px, py - ph, 4, 2, 5, "O", "Y", "^")
        draw_crystal(g, px, py - ph - 4, 3, 4 + (lv >= 5), 3, gl_hi, gl_mid, gl_lo, gl_sp)
        draw_line(g, px, py - ph - 3, 32, 26, gl_hi, 1)

    c_w = 10 + (lv >= 3) + (lv >= 5) + (lv >= 7)
    c_top = 18 + (lv >= 2) + (lv >= 4) + (lv >= 6)
    c_bot = 14 + (lv >= 4)
    c_cy = 26 - (lv >= 6)
    draw_crystal(g, 32, c_cy, c_w, c_top, c_bot, gl_hi, gl_mid, gl_lo, gl_sp)

    if lv == 1:
        draw_line(g, 25, 29, 32, 33, "W", 2)
        draw_line(g, 32, 33, 39, 29, "u", 2)
    elif lv == 2:
        draw_line(g, 24, 29, 32, 33, "J", 2)
        draw_line(g, 32, 33, 40, 29, "I", 2)
    elif lv >= 3:
        draw_line(g, 23, 28, 32, 33, tr_hi, 2)
        draw_line(g, 32, 33, 41, 28, tr_mid, 2)
        draw_line(g, 25, 19, 32, 22, tr_hi, 1)
        draw_line(g, 32, 22, 39, 19, tr_mid, 1)

    if lv >= 4:
        draw_crystal(g, 16, 20, 3, 6, 4, gl_hi, gl_mid, gl_lo, gl_sp)
        draw_crystal(g, 48, 20, 3, 6, 4, gl_hi, gl_mid, gl_lo, gl_sp)
    if lv >= 5:
        draw_crystal(g, 20, 48, 3, 5, 3, gl_hi, gl_mid, gl_lo, gl_sp)
        draw_crystal(g, 44, 48, 3, 5, 3, gl_hi, gl_mid, gl_lo, gl_sp)
    if lv == 6:
        draw_ember_sparks(g, [(10, 18), (54, 17), (22, 10), (42, 11), (18, 34), (46, 34), (32, 4)])
    if lv == 7:
        draw_crown_ornament(g, 32, 5)
        for mx, my in [(10, 16), (54, 16), (19, 9), (45, 9), (12, 34), (52, 34)]:
            draw_mote(g, mx, my)

    front_h = 8 + lv // 2
    iso_prism(g, 32, 58, 5 + (lv >= 4), 3, front_h, tr_hi, st_left, st_right)
    draw_crystal(g, 32, 58 - front_h - 3, 3, 4, 3, tr_hi, gl_hi, gl_mid, gl_sp)
    return g


def make_ballista(lv: int = 1) -> list[list[str]]:
    g = blank(48, 56)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 24, 45, 20, 10, "h")
    base_h = 8 + (lv >= 4) + (lv >= 6)
    iso_prism(g, 24, 43, 17, 9, base_h, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 24, 43, 17, 9, base_h)

    if lv >= 4:
        for ox, oy in [(-13, 34), (13, 34)]:
            iso_prism(g, 24 + ox, oy, 3, 2, 3 + (lv >= 6), tr_hi, st_left, st_right)
    if lv == 5:
        draw_crystal(g, 11, 29, 2, 4, 2, "A", "a", "z", "Z")
        draw_crystal(g, 37, 29, 2, 4, 2, "A", "a", "z", "Z")

    turret_y = 43 - base_h
    iso_prism(g, 24, turret_y, 13 + (lv >= 3), 7, 5, wd_hi, wd_mid, wd_lo)
    if lv >= 2:
        add_iso_band(g, 24, turret_y - 2, 13 + (lv >= 3), 7, tr_hi, tr_mid)

    arm_col = wd_mid if lv <= 2 else (tr_hi if lv in (3, 4) else (mt_hi if lv == 5 else (tr_hi if lv == 6 else "O")))
    arm_hi = wd_hi if lv <= 2 else (mt_sp if lv >= 5 else "O")
    draw_line(g, 9, 26, 37, 16, "k", 4)
    draw_line(g, 10, 26, 36, 17, arm_col, 2)
    draw_line(g, 10, 25, 36, 16, arm_hi, 1)

    if lv >= 3:
        draw_line(g, 11, 29, 38, 19, "k", 3)
        draw_line(g, 12, 29, 37, 19, tr_mid, 1)

    draw_line(g, 14, 33, 35, 13, "k", 4)
    draw_line(g, 15, 32, 34, 14, wd_lo if lv <= 2 else tr_mid, 2)

    string_c = "x" if lv <= 3 else (gl_hi if lv >= 4 else "x")
    draw_line(g, 9, 26, 21, 30, string_c, 1)
    draw_line(g, 37, 16, 21, 30, string_c, 1)
    if lv >= 5:
        draw_line(g, 10, 27, 21, 31, gl_mid, 1)
        draw_line(g, 37, 17, 21, 31, gl_mid, 1)

    bolt_c = mt_sp if lv <= 3 else gl_hi
    draw_line(g, 17, 29, 37, 11, bolt_c, 2)
    fill_poly(g, [(40, 8), (33, 11), (37, 15)], bolt_c)
    stroke_poly(g, [(40, 8), (33, 11), (37, 15)], "k")
    if lv >= 4:
        set_px(g, 38, 10, gl_sp)

    fill_ellipse(g, 23, 25, 4, 4, "k")
    fill_ellipse(g, 23, 25, 3, 3, mt_hi)
    set_px(g, 23, 25, tr_hi)
    fill_ellipse(g, 16, 33, 3, 3, tr_hi)
    set_px(g, 16, 33, mt_sp)

    if lv == 6:
        draw_ember_sparks(g, [(39, 6), (42, 11), (10, 21), (30, 10), (14, 38)])
    if lv == 7:
        draw_crown_ornament(g, 23, 10)
        for mx, my in [(7, 18), (41, 18), (16, 11), (38, 28)]:
            draw_mote(g, mx, my)
    return g


def make_sharpshooter_tower(lv: int = 1) -> list[list[str]]:
    g = blank(48, 62)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]
    bn_hi, bn_lo, bn_emb = t["banner"]

    fill_diamond(g, 24, 51, 19, 9, "h")
    iso_prism(g, 24, 49, 16, 8, 9, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 24, 49, 16, 8, 9)

    shaft_h = 15 + (lv >= 4)
    iso_prism(g, 24, 40, 12 + (lv >= 4), 7, shaft_h, st_top, st_left, st_right)
    add_iso_bricks(g, 24, 40, 12 + (lv >= 4), 7, shaft_h, st_mortar)

    if lv <= 2:
        draw_line(g, 14, 39, 22, 27, wd_lo, 2)
        draw_line(g, 26, 27, 34, 39, wd_dk, 2)
        if lv == 2:
            add_corner_brackets(g, 24, 40, 12, 7, shaft_h, "J", "I")
    elif lv == 3:
        add_iso_band(g, 24, 33, 12, 7, "B", "H")
        fill_rect(g, 22, 31, 4, 5, "B")
        set_px(g, 24, 33, "Y")
    elif lv == 4:
        add_iso_band(g, 24, 34, 13, 7, "O", "Y")
        fill_rect(g, 15, 29, 3, 9, bn_hi)
        fill_rect(g, 30, 29, 3, 9, bn_lo)
        set_px(g, 16, 32, "O")
        set_px(g, 31, 32, "O")
    elif lv == 5:
        add_iso_veins(g, 24, 40, 13, 7, shaft_h, "A", "Z")
        fill_rect(g, 22, 30, 4, 7, "k")
        fill_rect(g, 23, 31, 2, 5, "A")
    elif lv == 6:
        add_iso_veins(g, 24, 40, 13, 7, shaft_h, "n", "!")
        fill_rect(g, 22, 30, 4, 7, "k")
        fill_rect(g, 23, 31, 2, 5, "N")
        set_px(g, 23, 32, "!")
    elif lv == 7:
        add_iso_band(g, 24, 34, 13, 7, "O", "Y")
        fill_rect(g, 22, 29, 4, 8, "k")
        fill_rect(g, 23, 30, 2, 6, "$")
        fill_rect(g, 15, 28, 3, 9, "C")
        fill_rect(g, 30, 28, 3, 9, "c")
        set_px(g, 16, 31, "O")
        set_px(g, 31, 31, "O")

    deck_y = 40 - shaft_h
    iso_prism(g, 24, deck_y, 16, 8, 5, wd_hi if lv <= 2 else tr_hi, wd_mid if lv <= 2 else st_left, wd_lo if lv <= 2 else st_right)
    if lv >= 3:
        add_iso_band(g, 24, deck_y - 2, 16, 8, tr_hi, tr_mid)

    posts = [(-12, deck_y - 4), (12, deck_y - 4), (0, deck_y + 2), (0, deck_y - 10)]
    for ox, oy in posts:
        if lv <= 2:
            iso_prism(g, 24 + ox, oy, 3, 2, 4, wd_hi, wd_mid, wd_lo)
            if lv == 2:
                set_px(g, 24 + ox, oy - 4, "J")
        elif lv == 3:
            iso_pyramid(g, 24 + ox, oy, 3, 2, 5, "B", "H", "Y")
        elif lv == 4:
            iso_prism(g, 24 + ox, oy, 3, 2, 5, "O", "Y", "y")
        elif lv == 5:
            draw_crystal(g, 24 + ox, oy - 2, 2, 5, 2, "A", "a", "z", "Z")
        elif lv == 6:
            iso_pyramid(g, 24 + ox, oy, 3, 2, 6, "@", "&", "!")
        elif lv == 7:
            iso_prism(g, 24 + ox, oy, 3, 2, 4, "O", "Y", "y")
            draw_crystal(g, 24 + ox, oy - 5, 2, 4, 2, "$", "C", "c", "^")

    ay = deck_y - 12
    hood_c = "e" if lv <= 3 else ("R" if lv == 4 else ("z" if lv == 5 else ("v" if lv == 6 else "C")))
    tunic_c = "E" if lv <= 3 else ("Y" if lv == 4 else ("A" if lv == 5 else ("N" if lv == 6 else "^")))
    fill_rect(g, 21, ay, 6, 9, "k")
    fill_rect(g, 22, ay + 3, 4, 5, tunic_c)
    fill_rect(g, 22, ay, 4, 3, "t")
    fill_rect(g, 21, ay - 1, 6, 2, hood_c)
    draw_line(g, 27, ay, 31, ay + 6, tr_hi if lv >= 3 else "Y", 1)
    draw_line(g, 26, ay + 3, 33, ay + 1, gl_hi if lv >= 4 else "J", 1)

    if lv == 6:
        draw_ember_sparks(g, [(9, 14), (39, 13), (12, 28), (36, 26), (24, 4)])
    if lv == 7:
        draw_crown_ornament(g, 24, 4)
        for mx, my in [(8, 13), (40, 13), (10, 32), (38, 32)]:
            draw_mote(g, mx, my)
    return g


def make_rocketeer_experiment(lv: int = 1) -> list[list[str]]:
    g = blank(64, 68)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 55, 26, 13, "h")
    iso_prism(g, 32, 52, 23, 12, 8 + (lv >= 5), st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 52, 23, 12, 8 + (lv >= 5))

    bag_c = "b" if lv == 1 else ("I" if lv == 2 else ("B" if lv == 3 else ("Y" if lv == 4 else ("7" if lv == 5 else ("@" if lv == 6 else "*")))))
    for ox, oy in [(-14, 45), (-6, 49), (6, 49), (14, 45)]:
        fill_ellipse(g, 32 + ox, oy, 5, 3, "k")
        fill_ellipse(g, 32 + ox, oy, 4, 2, bag_c)
        if lv >= 4:
            set_px(g, 32 + ox, oy - 1, tr_hi)

    iso_prism(g, 32, 43, 16, 8, 6, wd_hi, wd_mid, wd_lo)
    if lv >= 2:
        add_iso_band(g, 32, 40, 16, 8, tr_hi, tr_mid)

    barrel_dk = "j" if lv <= 2 else ("F" if lv == 3 else ("o" if lv == 4 else ("9" if lv == 5 else ("&" if lv == 6 else "~"))))
    barrel_hi = "i" if lv <= 2 else ("H" if lv == 3 else ("Y" if lv == 4 else ("7" if lv == 5 else ("@" if lv == 6 else "^"))))
    fill_ellipse(g, 30, 30, 12 + (lv >= 4), 11 + (lv >= 5), "k")
    fill_ellipse(g, 30, 30, 10 + (lv >= 4), 9 + (lv >= 5), barrel_dk)
    fill_ellipse(g, 27, 27, 6, 6, barrel_hi)
    draw_line(g, 20, 32, 40, 25, tr_hi, 2)
    if lv >= 3:
        draw_line(g, 22, 36, 41, 29, tr_mid, 2)

    fill_ellipse(g, 38, 19, 8 + (lv >= 4), 6 + (lv >= 5), "k")
    fill_ellipse(g, 38, 19, 6 + (lv >= 4), 4 + (lv >= 5), tr_hi if lv >= 3 else mt_hi)
    fill_ellipse(g, 38, 19, 4, 3, "m" if lv <= 4 else gl_lo)

    if lv <= 3:
        fill_ellipse(g, 40, 15, 3, 3, "n")
        fill_ellipse(g, 41, 13, 2, 2, "O")
    elif lv == 4:
        fill_ellipse(g, 40, 15, 4, 3, "N")
        fill_ellipse(g, 41, 13, 2, 2, "O")
    elif lv == 5:
        fill_ellipse(g, 40, 15, 4, 4, "A")
        fill_ellipse(g, 41, 13, 2, 2, "Z")
    elif lv == 6:
        fill_ellipse(g, 40, 14, 5, 4, "R")
        fill_ellipse(g, 40, 13, 3, 3, "N")
        fill_ellipse(g, 41, 12, 2, 2, "!")
    elif lv == 7:
        fill_ellipse(g, 40, 14, 5, 4, "C")
        fill_ellipse(g, 40, 13, 3, 3, "$")
        fill_ellipse(g, 41, 12, 2, 2, "^")

    can_top = "R" if lv <= 4 else gl_hi
    can_l = "r" if lv <= 4 else gl_mid
    can_r = "v" if lv <= 4 else gl_lo
    iso_prism(g, 16, 42, 4, 2, 6 + (lv >= 4), can_top, can_l, can_r)
    if lv >= 3:
        add_iso_band(g, 16, 39, 4, 2, tr_hi, tr_mid)

    shell_c = "j" if lv <= 2 else (tr_mid if lv <= 4 else gl_mid)
    for sx, sy in [(48, 43), (44, 45), (50, 46)]:
        if lv == 1 and sx == 50:
            continue
        fill_ellipse(g, sx, sy, 3, 3, "k")
        fill_ellipse(g, sx, sy, 2, 2, shell_c)
        set_px(g, sx - 1, sy - 1, tr_hi if lv >= 3 else "I")

    if lv == 5:
        draw_crystal(g, 14, 30, 3, 6, 3, "A", "a", "z", "Z")
    if lv == 6:
        draw_ember_sparks(g, [(44, 8), (34, 10), (49, 16), (14, 26), (52, 34)])
    if lv == 7:
        draw_crown_ornament(g, 30, 6)
        for mx, my in [(11, 20), (53, 18), (15, 34), (50, 32)]:
            draw_mote(g, mx, my)
    return g


def make_anti_air_artillery(lv: int = 1) -> list[list[str]]:
    g = blank(64, 68)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 55, 26, 13, "h")
    iso_prism(g, 32, 52, 22, 11, 8 + (lv >= 5), wd_hi if lv == 1 else st_top, wd_mid if lv == 1 else st_left, wd_lo if lv == 1 else st_right)
    decorate_base_platform(g, lv, 32, 52, 22, 11, 8 + (lv >= 5))

    iso_prism(g, 32, 43, 16, 8, 5, mt_hi, mt_mid, mt_lo)
    if lv >= 3:
        add_iso_band(g, 32, 40, 16, 8, tr_hi, tr_mid)

    if lv == 1:
        rockets = [(-8, 4), (0, -2), (8, 3)]
    elif lv <= 3:
        rockets = [(-10, 4), (-3, -1), (4, -4), (11, 2)]
    else:
        rockets = [(-12, 5), (-6, 0), (0, -5), (6, -1), (12, 4)]

    body_l = "R" if lv <= 4 else ("7" if lv == 5 else ("@" if lv == 6 else "^"))
    body_r = "r" if lv <= 4 else ("9" if lv == 5 else ("&" if lv == 6 else "*"))
    cone_c = "N" if lv <= 2 else ("Y" if lv == 3 else ("O" if lv == 4 else ("A" if lv == 5 else ("!" if lv == 6 else "$"))))
    tip_c = "O" if lv <= 4 else ("Z" if lv == 5 else ("!" if lv == 6 else "^"))

    for ox, oy in rockets:
        rx = 29 + ox
        ry = 17 + oy
        fill_rect(g, rx - 1, ry - 1, 8, 21, "k")
        fill_rect(g, rx, ry, 6, 19, body_r)
        fill_rect(g, rx, ry, 3, 19, body_l)
        fill_rect(g, rx, ry + 5, 6, 2, tr_hi)
        fill_rect(g, rx, ry + 13, 6, 2, tr_mid)
        tip_h = 6 + (lv >= 3) + (lv >= 5)
        fill_poly(g, [(rx + 3, ry - tip_h), (rx - 1, ry), (rx + 7, ry)], cone_c)
        stroke_poly(g, [(rx + 3, ry - tip_h), (rx - 1, ry), (rx + 7, ry)], "k")
        set_px(g, rx + 3, ry - tip_h + 2, tip_c)

    iso_prism(g, 47, 47, 5, 3, 5, tr_hi if lv >= 3 else wd_hi, wd_mid, wd_lo)
    if lv >= 4:
        iso_prism(g, 17, 47, 5, 3, 5, tr_hi, st_left, st_right)
    if lv == 6:
        draw_ember_sparks(g, [(18, 12), (32, 4), (46, 10), (12, 34), (52, 34)])
    if lv == 7:
        draw_crown_ornament(g, 32, 3)
        for mx, my in [(10, 18), (54, 18), (15, 34), (49, 34)]:
            draw_mote(g, mx, my)
    return g


def make_mythical_thorns(lv: int = 1) -> list[list[str]]:
    g = blank(48, 56)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 24, 45, 20, 10, "h")
    base_h = 6 + (lv >= 4) + (lv >= 6)
    iso_prism(g, 24, 43, 17, 9, base_h, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 24, 43, 17, 9, base_h)

    bed_y = 43 - base_h
    bed_c = "f" if lv <= 4 else ("z" if lv == 5 else ("v" if lv == 6 else "q"))
    fill_diamond(g, 24, bed_y, 13, 6, bed_c)
    draw_line(g, 14, bed_y, 34, bed_y, gl_hi, 1)
    draw_line(g, 24, bed_y - 5, 24, bed_y + 5, tr_hi if lv >= 4 else gl_mid, 1)

    if lv <= 3:
        main_cols = ("A", "a", "z", "C")
        flank_cols = ("E", "e", "f", "P")
        sub_cols = ("C", "c", "q", "x")
    elif lv == 4:
        main_cols = ("A", "a", "z", "O")
        flank_cols = ("P", "E", "e", "O")
        sub_cols = ("$", "C", "c", "x")
    elif lv == 5:
        main_cols = ("Z", "A", "a", "x")
        flank_cols = ("A", "a", "z", "Z")
        sub_cols = ("C", "c", "z", "Z")
    elif lv == 6:
        main_cols = ("!", "N", "r", "x")
        flank_cols = ("N", "n", "v", "!")
        sub_cols = ("@", "n", "&", "!")
    else:
        main_cols = ("$", "C", "c", "^")
        flank_cols = ("O", "Y", "y", "^")
        sub_cols = ("$", "C", "q", "^")

    h_boost = lv
    draw_crystal(g, 24, 24 - lv // 2, 6 + (lv >= 4), 14 + h_boost, 9, *main_cols)
    draw_crystal(g, 14, 29, 4 + (lv >= 5), 9 + h_boost // 2, 6, *flank_cols)
    draw_crystal(g, 34, 29, 4 + (lv >= 5), 9 + h_boost // 2, 6, *flank_cols)
    if lv >= 2:
        draw_crystal(g, 19, 32, 3, 7 + h_boost // 2, 5, *sub_cols)
        draw_crystal(g, 29, 32, 3, 7 + h_boost // 2, 5, *sub_cols)
    if lv >= 3:
        draw_line(g, 18, 28, 30, 22, tr_hi, 1)
        draw_line(g, 18, 22, 30, 28, tr_mid, 1)
    if lv == 6:
        draw_ember_sparks(g, [(10, 14), (38, 14), (24, 3), (12, 24), (36, 24)])
    if lv == 7:
        draw_crown_ornament(g, 24, 4)
        for mx, my in [(8, 16), (40, 16), (16, 10), (32, 10)]:
            draw_mote(g, mx, my)
    return g


def make_mystical_watchtower(lv: int = 1) -> list[list[str]]:
    g = blank(64, 74)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]
    bn_hi, bn_lo, bn_emb = t["banner"]

    fill_diamond(g, 32, 61, 26, 13, "h")
    iso_prism(g, 32, 58, 21, 11, 10, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 58, 21, 11, 10)

    spire_top = "L" if lv == 1 else ("M" if lv == 2 else ("1" if lv == 3 else ("4" if lv == 4 else ("7" if lv == 5 else ("@" if lv == 6 else "^")))))
    spire_l = "S" if lv == 1 else ("V" if lv == 2 else ("2" if lv == 3 else ("5" if lv == 4 else ("8" if lv == 5 else ("%" if lv == 6 else "*")))))
    spire_r = "D" if lv == 1 else ("K" if lv == 2 else ("3" if lv == 3 else ("6" if lv == 4 else ("9" if lv == 5 else ("&" if lv == 6 else "~")))))
    iso_prism(g, 32, 48, 13 + (lv >= 4), 7, 20, spire_top, spire_l, spire_r)
    draw_line(g, 24, 32, 24, 49, tr_hi, 2)
    draw_line(g, 40, 32, 40, 49, tr_mid, 2)
    if lv >= 5:
        add_iso_veins(g, 32, 48, 14, 7, 20, gl_hi, gl_sp)

    fill_rect(g, 30, 35, 4, 10, "k")
    fill_rect(g, 31, 36, 2, 8, gl_hi)
    if lv >= 4:
        fill_rect(g, 19, 36, 3, 9, bn_hi)
        fill_rect(g, 42, 36, 3, 9, bn_lo)

    iso_prism(g, 32, 28, 17, 9, 5, tr_hi, tr_mid, tr_lo)
    if lv >= 4:
        for ox in (-14, 14):
            iso_prism(g, 32 + ox, 25, 3, 2, 4, tr_hi, tr_mid, tr_lo)

    span = 16 + lv
    draw_line(g, 32 - span, 22, 32 + span, 22, "k", 3)
    draw_line(g, 33 - span, 22, 31 + span, 22, tr_hi, 1)
    if lv >= 3:
        draw_line(g, 32 - span, 22, 32 - span - 2, 16, tr_hi, 2)
        draw_line(g, 32 + span, 22, 32 + span + 2, 16, tr_mid, 2)
    draw_line(g, 33 - span, 21, 32, 14, gl_hi, 1)
    draw_line(g, 31 + span, 21, 32, 14, gl_hi, 1)
    if lv >= 4:
        draw_line(g, 33 - span, 23, 32, 17, tr_hi, 1)
        draw_line(g, 31 + span, 23, 32, 17, tr_mid, 1)

    draw_crystal(g, 32, 14, 4 + (lv >= 3) + (lv >= 6), 8 + lv // 2, 5 + (lv >= 4), gl_hi, gl_mid, gl_lo, gl_sp)
    if lv == 5:
        draw_crystal(g, 16, 17, 2, 4, 2, "A", "a", "z", "Z")
        draw_crystal(g, 48, 17, 2, 4, 2, "A", "a", "z", "Z")
    if lv == 6:
        draw_ember_sparks(g, [(12, 12), (52, 12), (22, 7), (42, 7), (16, 36), (48, 36)])
    if lv == 7:
        draw_crown_ornament(g, 32, 3)
        for mx, my in [(10, 14), (54, 14), (14, 34), (50, 34), (21, 7), (43, 7)]:
            draw_mote(g, mx, my)
    return g


def make_wrathful_orb(lv: int = 1) -> list[list[str]]:
    g = blank(48, 62)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 24, 51, 19, 10, "h")
    iso_prism(g, 24, 49, 16, 8, 8, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 24, 49, 16, 8, 8)

    iso_prism(g, 24, 41, 8 + (lv >= 4), 4, 15, st_top, st_left, st_right)
    if lv >= 2:
        add_iso_band(g, 24, 34, 8 + (lv >= 4), 4, tr_hi, tr_mid)
    if lv >= 5:
        add_iso_veins(g, 24, 41, 9, 4, 15, gl_hi, gl_sp)

    claw_c = mt_hi if lv <= 2 else (tr_hi if lv in (3, 4, 6, 7) else "J")
    draw_line(g, 14, 37, 11, 16, "k", 3)
    draw_line(g, 15, 36, 12, 17, claw_c, 1)
    draw_line(g, 34, 37, 37, 16, "k", 3)
    draw_line(g, 33, 36, 36, 17, claw_c, 1)
    if lv >= 3:
        draw_line(g, 11, 16, 14, 11, tr_hi, 2)
        draw_line(g, 37, 16, 34, 11, tr_mid, 2)
    if lv >= 4:
        draw_line(g, 15, 29, 33, 29, tr_hi, 2)
    draw_line(g, 24, 36, 24, 22, gl_hi if lv >= 5 else "a", 2)

    orb_r = 7 + (lv >= 2) + (lv >= 4) + (lv >= 6)
    if lv <= 4:
        o_ring, o_mid, o_in, o_core = ("z", "R", "N", "O")
    elif lv == 5:
        o_ring, o_mid, o_in, o_core = ("z", "a", "A", "Z")
    elif lv == 6:
        o_ring, o_mid, o_in, o_core = ("v", "R", "N", "!")
    else:
        o_ring, o_mid, o_in, o_core = ("q", "c", "$", "^")

    fill_ellipse(g, 24, 15, orb_r + 1, orb_r + 1, "k")
    fill_ellipse(g, 24, 15, orb_r - 1, orb_r - 1, o_ring)
    fill_ellipse(g, 24, 15, max(3, orb_r - 3), max(3, orb_r - 3), o_mid)
    fill_ellipse(g, 24, 15, max(2, orb_r - 5), max(2, orb_r - 5), o_in)
    fill_ellipse(g, 23, 14, 2, 2, o_core)

    if lv >= 4:
        set_px(g, 13, 12, gl_hi)
        set_px(g, 35, 12, gl_hi)
    if lv == 5:
        draw_crystal(g, 11, 14, 2, 4, 2, "A", "a", "z", "Z")
        draw_crystal(g, 37, 14, 2, 4, 2, "A", "a", "z", "Z")
    if lv == 6:
        draw_ember_sparks(g, [(10, 9), (38, 9), (24, 2), (14, 26), (34, 26)])
    if lv == 7:
        draw_crown_ornament(g, 24, 3)
        for mx, my in [(8, 13), (40, 13), (12, 27), (36, 27)]:
            draw_mote(g, mx, my)
    return g


def make_training_center(lv: int = 1) -> list[list[str]]:
    g = blank(64, 68)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    rf_l, rf_r, rf_ridge = t["cloth"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 55, 26, 13, "h")
    iso_prism(g, 32, 52, 24, 12, 6 + (lv >= 5), st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 52, 24, 12, 6 + (lv >= 5))

    body_top = wd_hi if lv == 1 else st_top
    body_l = wd_mid if lv == 1 else st_left
    body_r = wd_lo if lv == 1 else st_right
    iso_prism(g, 26, 46, 14, 7, 13, body_top, body_l, body_r)
    if lv >= 2:
        add_corner_brackets(g, 26, 46, 14, 7, 13, tr_hi, tr_mid)
    if lv >= 3:
        add_iso_band(g, 26, 41, 14, 7, tr_hi, tr_mid)
    if lv >= 5:
        add_iso_veins(g, 26, 46, 14, 7, 13, gl_hi, gl_sp)

    roof_h = 12 + (lv >= 3) + (lv >= 5) + (lv >= 7)
    iso_pyramid(g, 26, 33, 16 + (lv >= 4), 8, roof_h, rf_l, rf_r, rf_ridge)
    stripe_c = "O" if lv in (1, 4, 7) else (tr_hi if lv >= 2 else "O")
    for s in range(-10, 11, 5):
        draw_line(g, 26 + s, 33, 26 + s // 2, 33 - roof_h + 3, stripe_c, 1)

    door_c = "u" if lv <= 2 else ("F" if lv == 3 else ("o" if lv == 4 else gl_hi))
    fill_rect(g, 17, 39, 6, 10, "k")
    fill_rect(g, 18, 40, 4, 9, door_c)
    if lv >= 3:
        draw_line(g, 17, 39, 22, 39, tr_hi, 1)

    draw_line(g, 43, 48, 43, 36, wd_dk if lv <= 2 else tr_lo, 2)
    draw_line(g, 49, 46, 49, 34, wd_dk if lv <= 2 else tr_lo, 2)
    draw_line(g, 42, 38, 50, 36, tr_hi, 2)
    wep_c = "J" if lv <= 4 else gl_hi
    draw_line(g, 44, 45, 44, 34, wep_c, 1)
    draw_line(g, 47, 44, 47, 33, wep_c, 1)
    fill_ellipse(g, 45, 50, 3, 4, "b" if lv <= 3 else tr_mid)
    set_px(g, 45, 49, rf_l)

    pole_top = 33 - roof_h - 8
    draw_line(g, 26, 33 - roof_h, 26, max(5, pole_top), tr_mid if lv >= 3 else "u", 2)
    flag_y = max(6, pole_top + 1)
    fill_poly(g, [(27, flag_y), (38 + (lv >= 4) * 2, flag_y + 3), (27, flag_y + 7)], rf_l)
    stroke_poly(g, [(27, flag_y), (38 + (lv >= 4) * 2, flag_y + 3), (27, flag_y + 7)], "k")
    if lv >= 3:
        set_px(g, 31, flag_y + 3, tr_hi)

    if lv == 6:
        draw_ember_sparks(g, [(12, 22), (44, 24), (20, 10), (50, 36)])
    if lv == 7:
        draw_crown_ornament(g, 26, 4)
        for mx, my in [(10, 20), (48, 22), (14, 38), (52, 38)]:
            draw_mote(g, mx, my)
    return g


def make_hub(lv: int = 1) -> list[list[str]]:
    g = blank(64, 68)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    bn_hi, bn_lo, bn_emb = t["banner"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 54, 28, 14, "h")
    iso_prism(g, 32, 51, 26, 13, 6 + (lv >= 5), st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 51, 26, 13, 6 + (lv >= 5))

    court_y = 51 - (6 + (lv >= 5))
    court_c = "p" if lv == 1 else ("V" if lv == 2 else ("1" if lv == 3 else ("4" if lv == 4 else ("8" if lv == 5 else ("%" if lv == 6 else "*")))))
    fill_diamond(g, 32, court_y, 20, 10, court_c)
    if lv >= 3:
        stroke_diamond(g, 32, court_y, 18, 9, tr_hi)
    if lv >= 5:
        stroke_diamond(g, 32, court_y, 13, 6, gl_hi)
    fill_diamond(g, 32, court_y, 10, 5, st_right)

    f_out = "r" if lv <= 4 else ("z" if lv == 5 else ("v" if lv == 6 else "q"))
    f_mid = "n" if lv <= 4 else ("a" if lv == 5 else ("R" if lv == 6 else "c"))
    f_hi = "N" if lv <= 4 else ("A" if lv == 5 else ("N" if lv == 6 else "$"))
    f_sp = "O" if lv <= 4 else ("Z" if lv == 5 else ("!" if lv == 6 else "^"))
    fire_boost = lv // 2
    fill_ellipse(g, 32, court_y - 2, 7 + (lv >= 4), 5, "k")
    fill_ellipse(g, 32, court_y - 2, 5 + (lv >= 4), 4, f_out)
    fill_ellipse(g, 32, court_y - 4 - fire_boost // 2, 4, 4 + fire_boost // 2, f_mid)
    fill_ellipse(g, 32, court_y - 6 - fire_boost // 2, 3, 3 + fire_boost // 2, f_hi)
    fill_ellipse(g, 32, court_y - 7 - fire_boost // 2, 1, 2, f_sp)

    for px, py in [(14, court_y - 2), (50, court_y - 2), (32, court_y - 12), (32, court_y + 8)]:
        pole_h = 14 + lv
        draw_line(g, px, py, px, py - pole_h, "k", 2)
        draw_line(g, px, py - 1, px, py - pole_h + 1, tr_hi if lv >= 2 else "W", 1)
        fill_poly(g, [(px + 1, py - pole_h), (px + 10, py - pole_h + 3), (px + 1, py - pole_h + 6)], bn_hi)
        stroke_poly(g, [(px + 1, py - pole_h), (px + 10, py - pole_h + 3), (px + 1, py - pole_h + 6)], "k")
        set_px(g, px + 4, py - pole_h + 3, bn_emb)
        if lv >= 3:
            set_px(g, px, py - pole_h - 1, tr_hi)

    crate_top = wd_hi if lv <= 2 else tr_hi
    iso_prism(g, 20, court_y + 2, 4, 2, 4 + (lv >= 4), crate_top, wd_mid, wd_lo)
    iso_prism(g, 44, court_y + 2, 4, 2, 4 + (lv >= 4), crate_top, wd_mid, wd_lo)

    if lv == 6:
        draw_ember_sparks(g, [(22, 24), (42, 24), (32, 14), (16, 36), (48, 36)])
    if lv == 7:
        draw_crown_ornament(g, 32, 10)
        for mx, my in [(10, 22), (54, 22), (24, 15), (40, 15)]:
            draw_mote(g, mx, my)
    return g


def make_transcendent_shrine(lv: int = 1) -> list[list[str]]:
    g = blank(64, 70)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 57, 26, 13, "h")
    iso_prism(g, 32, 54, 24, 12, 6 + (lv >= 5), st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 54, 24, 12, 6 + (lv >= 5))

    step2_y = 54 - (6 + (lv >= 5))
    iso_prism(g, 32, step2_y, 18, 9, 5, st_top if lv >= 5 else "x", st_left if lv >= 5 else "L", st_right if lv >= 5 else "I")
    top_y = step2_y - 5
    fill_diamond(g, 32, top_y, 11, 5, tr_mid if lv <= 4 else gl_mid)
    fill_diamond(g, 32, top_y, 7, 3, tr_hi if lv <= 4 else gl_hi)

    col_h = 15 + lv // 2
    for ox, oy in [(-13, top_y - 1), (13, top_y - 1), (0, top_y - 8), (0, top_y + 6)]:
        iso_prism(g, 32 + ox, oy, 3, 2, col_h, tr_hi, st_top, st_left)
        fill_rect(g, 30 + ox, oy - col_h - 2, 5, 2, tr_hi)
        if lv == 3:
            iso_pyramid(g, 32 + ox, oy - col_h - 2, 3, 1, 4, "B", "H", "Y")
        elif lv == 4:
            fill_ellipse(g, 32 + ox, oy - col_h - 4, 2, 2, "O")
        elif lv == 5:
            draw_crystal(g, 32 + ox, oy - col_h - 4, 2, 4, 2, "A", "a", "z", "Z")
        elif lv == 6:
            iso_pyramid(g, 32 + ox, oy - col_h - 2, 3, 1, 5, "@", "&", "!")
        elif lv == 7:
            draw_crystal(g, 32 + ox, oy - col_h - 4, 2, 4, 2, "$", "C", "c", "^")

    orb_r = 6 + (lv >= 3) + (lv >= 5)
    o_out = "A" if lv <= 5 else ("R" if lv == 6 else "C")
    o_in = "O" if lv <= 4 else ("Z" if lv == 5 else ("!" if lv == 6 else "^"))
    fill_ellipse(g, 32, 21, orb_r + 2, orb_r + 2, "k")
    fill_ellipse(g, 32, 21, orb_r, orb_r, o_out)
    fill_ellipse(g, 32, 21, max(3, orb_r - 2), max(3, orb_r - 2), o_in)
    draw_line(g, 24, 21, 40, 21, gl_hi, 1)
    draw_line(g, 32, 12, 32, 30, gl_hi, 1)
    if lv >= 4:
        stroke_diamond(g, 32, 21, orb_r + 3, orb_r + 1, tr_hi)
    if lv == 6:
        draw_ember_sparks(g, [(14, 14), (50, 14), (22, 8), (42, 8), (32, 4)])
    if lv == 7:
        draw_crown_ornament(g, 32, 4)
        for mx, my in [(10, 18), (54, 18), (18, 9), (46, 9)]:
            draw_mote(g, mx, my)
    return g


def make_totem_forge(lv: int = 1) -> list[list[str]]:
    g = blank(64, 68)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 55, 26, 13, "h")
    iso_prism(g, 32, 52, 23, 12, 9, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 52, 23, 12, 9)

    chim_h = 16 + lv
    iso_prism(g, 21, 42, 8, 4, chim_h, st_top, st_left, st_right)
    if lv >= 2:
        add_iso_band(g, 21, 42 - chim_h + 4, 8, 4, tr_hi, tr_mid)
    if lv >= 3:
        add_iso_band(g, 21, 42 - chim_h // 2, 8, 4, tr_hi, tr_mid)
    if lv == 3:
        iso_pyramid(g, 21, 42 - chim_h, 8, 4, 5, "B", "H", "Y")
    elif lv == 6:
        iso_pyramid(g, 17, 42 - chim_h, 3, 2, 5, "@", "&", "!")
        iso_pyramid(g, 25, 42 - chim_h, 3, 2, 5, "@", "&", "!")

    sm_1 = "X" if lv <= 4 else ("A" if lv == 5 else ("N" if lv == 6 else "$"))
    sm_2 = "I" if lv <= 4 else ("Z" if lv == 5 else ("!" if lv == 6 else "^"))
    sy_top = max(8, 42 - chim_h - 4)
    fill_ellipse(g, 21, sy_top, 4, 3, sm_1)
    fill_ellipse(g, 25, max(5, sy_top - 4), 5, 3, sm_2)
    fill_ellipse(g, 29, max(3, sy_top - 7), 4, 2, sm_1)

    iso_prism(g, 38, 44, 9, 5, 8, mt_lo, st_right, "k")
    if lv >= 3:
        add_iso_band(g, 38, 40, 9, 5, tr_hi, tr_mid)
    h1 = "r" if lv <= 4 else ("z" if lv == 5 else ("R" if lv == 6 else "q"))
    h2 = "N" if lv <= 4 else ("A" if lv == 5 else ("N" if lv == 6 else "C"))
    h3 = "O" if lv <= 4 else ("Z" if lv == 5 else ("!" if lv == 6 else "^"))
    fill_ellipse(g, 38, 38, 6, 4, h1)
    fill_ellipse(g, 38, 37, 4, 3, h2)
    fill_ellipse(g, 38, 36, 2, 2, h3)

    iso_prism(g, 31, 49, 6, 3, 5, tr_hi if lv >= 3 else mt_hi, mt_mid, "k")
    draw_line(g, 29, 42, 35, 38, wd_mid if lv <= 2 else tr_hi, 2)
    fill_rect(g, 33, 35, 5, 4, mt_sp if lv <= 4 else gl_hi)

    totem_cols = ["N", "P", "C"] if lv <= 4 else (["Z", "A", "C"] if lv == 5 else (["!", "N", "R"] if lv == 6 else ["$", "^", "O"]))
    for idx, col in enumerate(totem_cols):
        fill_rect(g, 46 + idx * 3, 41 - (lv >= 4), 2, 4 + (lv >= 4), col)

    if lv == 6:
        draw_ember_sparks(g, [(16, 12), (38, 28), (46, 30), (12, 36)])
    if lv == 7:
        draw_crown_ornament(g, 38, 18)
        for mx, my in [(11, 22), (52, 26), (34, 14), (48, 36)]:
            draw_mote(g, mx, my)
    return g


def make_awakening_chamber(lv: int = 1) -> list[list[str]]:
    g = blank(64, 72)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 59, 26, 13, "h")
    iso_prism(g, 32, 56, 23, 12, 12, st_top, st_left, st_right)
    decorate_base_platform(g, lv, 32, 56, 23, 12, 12)

    fill_rect(g, 20, 48, 5, 8, "k")
    fill_rect(g, 21, 49, 3, 6, gl_hi)
    fill_rect(g, 39, 48, 5, 8, "k")
    fill_rect(g, 40, 49, 3, 6, gl_hi)
    if lv >= 2:
        draw_line(g, 20, 48, 24, 48, tr_hi, 1)
        draw_line(g, 39, 48, 43, 48, tr_hi, 1)

    if lv <= 3:
        d_out, d_mid, d_hi = ("z", "a", "A")
    elif lv == 4:
        d_out, d_mid, d_hi = ("z", "a", "Z")
    elif lv == 5:
        d_out, d_mid, d_hi = ("9", "z", "A")
    elif lv == 6:
        d_out, d_mid, d_hi = ("&", "v", "n")
    else:
        d_out, d_mid, d_hi = ("q", "c", "$")

    dome_rx = 15 + (lv >= 4)
    dome_ry = 12 + (lv >= 5)
    fill_ellipse(g, 32, 34, dome_rx + 1, dome_ry + 1, "k")
    fill_ellipse(g, 32, 34, dome_rx - 1, dome_ry - 1, d_out)
    fill_ellipse(g, 30, 31, 10, 8, d_mid)
    fill_ellipse(g, 28, 29, 6, 5, d_hi)

    rib1 = "I" if lv <= 2 else tr_hi
    rib2 = "j" if lv <= 2 else tr_mid
    draw_line(g, 16, 37, 48, 29, rib1, 2)
    draw_line(g, 18, 27, 46, 39, rib2, 2)
    if lv >= 4:
        draw_line(g, 32, 21, 32, 46, tr_hi, 1)
    if lv >= 3:
        for ox in (-17, 17):
            if lv == 5:
                draw_crystal(g, 32 + ox, 36, 3, 6, 3, "A", "a", "z", "Z")
            elif lv == 6:
                iso_pyramid(g, 32 + ox, 40, 3, 2, 7, "@", "&", "!")
            elif lv == 7:
                draw_crystal(g, 32 + ox, 35, 3, 7, 3, "$", "C", "c", "^")
            else:
                iso_pyramid(g, 32 + ox, 41, 3, 2, 5 + (lv >= 4), tr_hi, tr_mid, tr_hi)

    draw_crystal(g, 32, 14, 5 + (lv >= 4), 10 + lv // 2, 5, gl_hi, gl_mid, gl_lo, gl_sp)
    if lv == 6:
        draw_ember_sparks(g, [(12, 18), (52, 18), (22, 8), (42, 8), (15, 32), (49, 32)])
    if lv == 7:
        draw_crown_ornament(g, 32, 2)
        for mx, my in [(10, 18), (54, 18), (18, 10), (46, 10), (12, 34), (52, 34)]:
            draw_mote(g, mx, my)
    return g


def make_trap(base_c: str, core_c: str, accent_c: str) -> list[list[str]]:
    g = blank(20, 20)
    fill_diamond(g, 10, 13, 8, 4, "h")
    iso_prism(g, 10, 12, 7, 4, 3, base_c, "D", "m")
    fill_diamond(g, 10, 9, 4, 2, core_c)
    set_px(g, 10, 8, accent_c)
    set_px(g, 6, 10, "k")
    set_px(g, 14, 10, "k")
    return g


def make_totem(body_c: str, glow_c: str) -> list[list[str]]:
    g = blank(20, 26)
    fill_diamond(g, 10, 21, 7, 3, "h")
    iso_prism(g, 10, 20, 5, 3, 12, glow_c, body_c, "m")
    draw_crystal(g, 10, 7, 4, 6, 4, glow_c, body_c, "k", "O")
    fill_rect(g, 9, 12, 2, 5, glow_c)
    return g


def make_heretic() -> list[list[str]]:
    g = blank(24, 28)
    fill_ellipse(g, 12, 24, 6, 3, "h")
    fill_rect(g, 8, 19, 3, 5, "u")
    fill_rect(g, 13, 19, 3, 5, "u")
    fill_rect(g, 7, 11, 10, 9, "w")
    fill_rect(g, 7, 11, 5, 9, "W")
    fill_rect(g, 7, 16, 10, 2, "Y")
    fill_rect(g, 8, 5, 8, 7, "t")
    fill_rect(g, 7, 3, 10, 3, "Y")
    set_px(g, 6, 2, "O")
    set_px(g, 17, 2, "O")
    set_px(g, 10, 8, "k")
    set_px(g, 14, 8, "k")
    fill_ellipse(g, 5, 15, 3, 4, "U")
    set_px(g, 5, 15, "Y")
    draw_line(g, 17, 15, 22, 6, "J", 2)
    set_px(g, 17, 16, "Y")
    add_outline(g)
    return g


def make_sharpshooter() -> list[list[str]]:
    g = blank(24, 28)
    fill_ellipse(g, 12, 24, 6, 3, "h")
    fill_rect(g, 8, 19, 3, 5, "u")
    fill_rect(g, 13, 19, 3, 5, "u")
    fill_rect(g, 7, 11, 10, 9, "e")
    fill_rect(g, 7, 11, 5, 9, "E")
    fill_rect(g, 8, 5, 8, 6, "t")
    fill_poly(g, [(12, 2), (6, 7), (18, 7)], "E")
    set_px(g, 10, 8, "k")
    set_px(g, 14, 8, "k")
    draw_line(g, 18, 7, 21, 14, "U", 2)
    draw_line(g, 21, 14, 18, 20, "U", 2)
    draw_line(g, 18, 8, 18, 19, "x", 1)
    draw_line(g, 15, 13, 22, 11, "J", 1)
    set_px(g, 22, 11, "C")
    add_outline(g)
    return g


def make_crusader() -> list[list[str]]:
    g = blank(26, 30)
    fill_ellipse(g, 13, 26, 8, 3, "h")
    fill_rect(g, 8, 20, 4, 6, "i")
    fill_rect(g, 14, 20, 4, 6, "j")
    fill_rect(g, 7, 10, 12, 11, "I")
    fill_rect(g, 7, 10, 6, 11, "J")
    fill_rect(g, 12, 10, 2, 11, "Y")
    fill_rect(g, 8, 3, 10, 7, "J")
    fill_rect(g, 10, 5, 6, 2, "k")
    fill_rect(g, 11, 1, 4, 3, "R")
    fill_rect(g, 3, 10, 6, 13, "Y")
    fill_rect(g, 4, 11, 4, 11, "O")
    fill_rect(g, 5, 12, 2, 9, "R")
    fill_rect(g, 4, 15, 4, 2, "R")
    draw_line(g, 19, 14, 23, 5, "J", 2)
    fill_rect(g, 18, 14, 4, 2, "Y")
    add_outline(g)
    return g


def make_cavalry() -> list[list[str]]:
    g = blank(30, 32)
    fill_ellipse(g, 15, 28, 10, 3, "h")
    fill_rect(g, 6, 21, 3, 7, "u")
    fill_rect(g, 11, 22, 3, 6, "u")
    fill_rect(g, 19, 21, 3, 7, "u")
    fill_rect(g, 5, 13, 17, 9, "w")
    fill_rect(g, 5, 13, 9, 9, "W")
    fill_rect(g, 8, 14, 11, 6, "R")
    fill_rect(g, 8, 19, 11, 2, "Y")
    fill_rect(g, 20, 9, 6, 8, "W")
    fill_rect(g, 22, 10, 4, 3, "J")
    fill_rect(g, 10, 4, 8, 10, "I")
    fill_rect(g, 11, 4, 6, 5, "J")
    fill_rect(g, 12, 2, 4, 3, "Y")
    draw_line(g, 15, 11, 27, 3, "J", 2)
    fill_poly(g, [(22, 7), (26, 9), (21, 10)], "R")
    add_outline(g)
    return g


def make_brute() -> list[list[str]]:
    g = blank(32, 34)
    fill_ellipse(g, 16, 30, 11, 4, "h")
    fill_rect(g, 8, 23, 6, 7, "j")
    fill_rect(g, 18, 23, 6, 7, "j")
    fill_rect(g, 5, 8, 22, 16, "j")
    fill_rect(g, 6, 8, 10, 15, "i")
    fill_rect(g, 4, 7, 7, 6, "I")
    fill_rect(g, 21, 7, 7, 6, "i")
    draw_line(g, 11, 12, 16, 17, "A", 2)
    draw_line(g, 20, 12, 16, 17, "A", 2)
    fill_rect(g, 10, 3, 12, 7, "z")
    fill_rect(g, 11, 4, 10, 5, "a")
    fill_rect(g, 13, 6, 2, 2, "C")
    fill_rect(g, 18, 6, 2, 2, "C")
    fill_rect(g, 2, 12, 5, 12, "I")
    fill_rect(g, 25, 12, 5, 12, "i")
    set_px(g, 1, 15, "J")
    set_px(g, 30, 15, "J")
    add_outline(g)
    return g


def make_gryphon() -> list[list[str]]:
    g = blank(30, 28)
    fill_ellipse(g, 15, 24, 7, 3, "h")
    fill_poly(g, [(14, 13), (2, 4), (4, 14), (12, 16)], "O")
    fill_poly(g, [(16, 13), (28, 4), (26, 14), (18, 16)], "Y")
    fill_rect(g, 10, 9, 10, 11, "U")
    fill_rect(g, 10, 9, 5, 11, "b")
    fill_rect(g, 11, 4, 8, 6, "x")
    fill_poly(g, [(15, 7), (18, 9), (15, 10)], "N")
    set_px(g, 13, 6, "k")
    set_px(g, 16, 6, "k")
    add_outline(g)
    return g


def make_wyrm() -> list[list[str]]:
    g = blank(32, 30)
    fill_ellipse(g, 16, 26, 7, 3, "h")
    fill_poly(g, [(15, 14), (2, 4), (5, 17), (13, 18)], "R")
    fill_poly(g, [(17, 14), (30, 4), (27, 17), (19, 18)], "r")
    draw_line(g, 15, 14, 4, 6, "v", 1)
    draw_line(g, 17, 14, 28, 6, "v", 1)
    fill_rect(g, 11, 7, 10, 15, "R")
    fill_rect(g, 13, 10, 6, 11, "N")
    fill_rect(g, 12, 3, 8, 6, "r")
    set_px(g, 11, 2, "O")
    set_px(g, 20, 2, "O")
    set_px(g, 14, 5, "O")
    set_px(g, 17, 5, "O")
    add_outline(g)
    return g


def make_krypton() -> list[list[str]]:
    g = blank(36, 40)
    fill_ellipse(g, 18, 35, 9, 3, "h")
    fill_poly(g, [(18, 12), (8, 32), (28, 32)], "z")
    fill_poly(g, [(18, 13), (11, 30), (25, 30)], "v")
    fill_rect(g, 15, 15, 6, 12, "a")
    fill_rect(g, 13, 6, 10, 9, "C")
    fill_rect(g, 15, 9, 2, 2, "k")
    fill_rect(g, 19, 9, 2, 2, "k")
    fill_poly(g, [(12, 6), (18, 1), (24, 6)], "z")
    draw_line(g, 25, 25, 33, 6, "A", 3)
    draw_line(g, 26, 24, 33, 7, "C", 1)
    fill_rect(g, 23, 24, 5, 2, "Y")
    add_outline(g)
    return g


def make_euphenia() -> list[list[str]]:
    g = blank(36, 40)
    fill_ellipse(g, 18, 35, 9, 3, "h")
    fill_poly(g, [(16, 17), (2, 7), (4, 24), (14, 24)], "x")
    fill_poly(g, [(20, 17), (34, 7), (32, 24), (22, 24)], "X")
    draw_line(g, 5, 12, 14, 18, "O", 1)
    draw_line(g, 31, 12, 22, 18, "Y", 1)
    fill_rect(g, 13, 13, 10, 17, "x")
    fill_rect(g, 15, 14, 6, 15, "Y")
    fill_rect(g, 14, 7, 8, 6, "t")
    fill_ellipse(g, 18, 3, 6, 2, "O")
    fill_rect(g, 15, 2, 6, 2, ".")
    draw_line(g, 26, 30, 30, 5, "Y", 2)
    fill_poly(g, [(30, 2), (28, 8), (32, 8)], "O")
    add_outline(g)
    return g


def make_midas() -> list[list[str]]:
    g = blank(36, 40)
    fill_ellipse(g, 18, 35, 10, 3, "h")
    fill_poly(g, [(12, 13), (7, 32), (29, 32), (24, 13)], "R")
    fill_rect(g, 13, 26, 4, 8, "y")
    fill_rect(g, 19, 26, 4, 8, "o")
    fill_rect(g, 11, 13, 14, 14, "Y")
    fill_rect(g, 11, 13, 7, 14, "O")
    fill_rect(g, 14, 6, 8, 7, "t")
    fill_rect(g, 13, 3, 10, 4, "Y")
    set_px(g, 13, 2, "O")
    set_px(g, 18, 2, "O")
    set_px(g, 22, 2, "O")
    draw_line(g, 26, 28, 31, 9, "y", 2)
    fill_ellipse(g, 31, 8, 4, 4, "O")
    set_px(g, 31, 8, "C")
    add_outline(g)
    return g


def make_count_raatid() -> list[list[str]]:
    g = blank(36, 40)
    fill_ellipse(g, 18, 35, 9, 3, "h")
    fill_poly(g, [(16, 17), (2, 8), (5, 25), (14, 23)], "v")
    fill_poly(g, [(20, 17), (34, 8), (31, 25), (22, 23)], "r")
    fill_rect(g, 13, 13, 10, 18, "j")
    fill_rect(g, 15, 14, 6, 14, "R")
    fill_poly(g, [(11, 8), (14, 14), (22, 14), (25, 8)], "v")
    fill_rect(g, 14, 6, 8, 7, "X")
    fill_rect(g, 15, 9, 2, 1, "R")
    fill_rect(g, 19, 9, 2, 1, "R")
    draw_line(g, 8, 24, 3, 14, "A", 2)
    draw_line(g, 28, 24, 33, 14, "R", 2)
    add_outline(g)
    return g


def make_pine_tree() -> list[list[str]]:
    g = blank(30, 42)
    fill_ellipse(g, 15, 36, 9, 4, "h")
    fill_rect(g, 12, 27, 6, 10, "k")
    fill_rect(g, 13, 28, 4, 8, "u")
    fill_rect(g, 13, 28, 2, 8, "w")
    iso_pyramid(g, 15, 28, 12, 5, 10, "e", "f", "E")
    iso_pyramid(g, 15, 20, 9, 4, 9, "E", "e", "l")
    iso_pyramid(g, 15, 12, 6, 3, 9, "l", "E", "l")
    return g


def make_meadow_rock() -> list[list[str]]:
    g = blank(20, 20)
    fill_diamond(g, 10, 14, 8, 4, "h")
    iso_prism(g, 10, 14, 7, 4, 5, "L", "S", "D")
    iso_pyramid(g, 10, 9, 5, 3, 4, "L", "S", "x")
    set_px(g, 7, 14, "g")
    set_px(g, 13, 14, "d")
    set_px(g, 11, 10, "C")
    return g


def make_token_vault(lv: int = 1) -> list[list[str]]:
    g = blank(64, 64)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]
    gl_hi, gl_mid, gl_lo, gl_sp = t["glow"]

    fill_diamond(g, 32, 52, 24, 11, "h")
    if lv == 7:
        stroke_diamond(g, 32, 51, 23, 11, "$")

    base_h = 7 + (lv >= 4) + (lv >= 6)
    iso_prism(g, 32, 49, 21, 10, base_h, st_top, st_left, st_right, "k")
    decorate_base_platform(g, lv, 32, 49, 21, 10, base_h)

    body_base = 49 - base_h + 1
    body_h = 13 + (lv >= 3) + (lv >= 5) + (lv >= 7)
    body_rx = 16 + (lv >= 4)
    body_ry = 8
    wall_top = wd_hi if lv == 1 else st_top
    wall_l = wd_mid if lv == 1 else st_left
    wall_r = wd_lo if lv == 1 else st_right
    iso_prism(g, 32, body_base, body_rx, body_ry, body_h, wall_top, wall_l, wall_r, "k")

    if lv <= 2:
        add_iso_bricks(g, 32, body_base, body_rx, body_ry, body_h, wd_dk if lv == 1 else st_mortar)
    elif lv in (3, 4):
        add_iso_bricks(g, 32, body_base, body_rx, body_ry, body_h, st_mortar)
    elif lv == 5:
        add_iso_veins(g, 32, body_base, body_rx, body_ry, body_h, "A", "Z")
    elif lv == 6:
        add_iso_veins(g, 32, body_base, body_rx, body_ry, body_h, "n", "!")
    elif lv == 7:
        add_iso_veins(g, 32, body_base, body_rx, body_ry, body_h, "C", "$")

    strap_hi = "I" if lv == 1 else ("J" if lv == 2 else ("B" if lv == 3 else ("O" if lv in (4, 7) else ("J" if lv == 5 else "!"))))
    strap_mid = "i" if lv == 1 else ("I" if lv == 2 else ("H" if lv == 3 else ("Y" if lv in (4, 7) else ("A" if lv == 5 else "N"))))
    strap_lo = "j" if lv <= 2 else ("F" if lv == 3 else ("y" if lv in (4, 7) else ("a" if lv == 5 else "n")))

    add_corner_brackets(g, 32, body_base, body_rx, body_ry, body_h, strap_hi, strap_mid)
    add_iso_band(g, 32, body_base - body_h + 2, body_rx, body_ry, strap_hi, strap_mid)
    add_iso_band(g, 32, body_base - body_h // 2, body_rx, body_ry, strap_mid, strap_lo)
    if lv >= 4:
        add_iso_band(g, 32, body_base - 2, body_rx, body_ry, strap_hi, strap_mid)

    for ox in (-8, 8):
        edge_drop = int(round((1.0 - abs(ox) / max(1, body_rx)) * body_ry))
        y_top = body_base - body_h + edge_drop + 1
        y_bot = body_base + edge_drop - 1
        draw_line(g, 32 + ox, y_top, 32 + ox, y_bot, strap_hi if ox < 0 else strap_mid, 1)
        draw_line(g, 32 + ox + (1 if ox < 0 else -1), y_top, 32 + ox + (1 if ox < 0 else -1), y_bot, "{", 1)

    top_cy = body_base - body_h
    fill_diamond(g, 32, top_cy, body_rx - 2, body_ry - 1, "{")
    fill_diamond(g, 32, top_cy, body_rx - 3, body_ry - 2, "o")

    mound_h = 5 + lv
    mound_rx = body_rx - 4
    mound_pts_l = [(32, top_cy - mound_h), (32 - mound_rx, top_cy), (32, top_cy + body_ry - 3)]
    mound_pts_r = [(32, top_cy - mound_h), (32 + mound_rx, top_cy), (32, top_cy + body_ry - 3)]
    fill_poly(g, mound_pts_l, "Y")
    fill_poly(g, mound_pts_r, "y")
    fill_poly(g, [(32, top_cy - mound_h + 1), (32 - mound_rx + 3, top_cy - 1), (32, top_cy + 1)], "O")
    fill_poly(g, [(32, top_cy - mound_h + 2), (32 + mound_rx - 3, top_cy), (32, top_cy + body_ry - 4)], "o")
    stroke_poly(g, [(32, top_cy - mound_h), (32 + mound_rx, top_cy), (32, top_cy + body_ry - 3), (32 - mound_rx, top_cy)], "{")

    coin_steps = [
        (-7, 1, "O", "Y"),
        (-4, -1, "O", "Y"),
        (-2, 2, "Y", "y"),
        (3, 1, "Y", "o"),
        (6, 0, "y", "o"),
        (0, -2, "O", "Y"),
    ]
    for idx, (ox, oy, c_hi, c_lo) in enumerate(coin_steps):
        if lv == 1 and idx >= 4:
            continue
        cx_c = 32 + ox
        cy_c = top_cy + oy - (lv // 3)
        fill_rect(g, cx_c - 1, cy_c, 3, 2, c_lo)
        fill_rect(g, cx_c - 1, cy_c, 2, 1, c_hi)

    if lv >= 2:
        iso_prism(g, 25, top_cy + 1, 3, 2, 3, "O", "Y", "y", "{")
        iso_prism(g, 39, top_cy + 1, 3, 2, 3, "Y", "y", "o", "{")
    if lv >= 4:
        iso_prism(g, 32, top_cy - 2, 4, 2, 4, "O", "Y", "y", "{")
        set_px(g, 30, top_cy - 5, "^")
        set_px(g, 31, top_cy - 5, "O")

    if lv >= 3:
        arch_top = top_cy - mound_h - 2
        draw_line(g, 32 - body_rx + 2, top_cy, 32 - 6, arch_top, "k", 2)
        draw_line(g, 32 - 6, arch_top, 32 + 6, arch_top, "k", 2)
        draw_line(g, 32 + 6, arch_top, 32 + body_rx - 2, top_cy, "k", 2)
        draw_line(g, 32 - body_rx + 3, top_cy, 32 - 6, arch_top + 1, strap_hi, 1)
        draw_line(g, 32 - 6, arch_top + 1, 32 + 6, arch_top + 1, strap_hi, 1)
        draw_line(g, 32 + 6, arch_top + 1, 32 + body_rx - 3, top_cy, strap_mid, 1)

    if lv >= 4:
        for ox in (-body_rx, body_rx):
            px = 32 + ox
            py = body_base - 1
            iso_prism(g, px, py, 3, 2, body_h + 2, strap_hi, wall_l, wall_r, "k")
            cap_y = py - body_h - 2
            if lv == 4:
                fill_rect(g, px - 1, cap_y - 2, 3, 3, "R")
                set_px(g, px - 1, cap_y - 2, "O")
            elif lv == 5:
                draw_crystal(g, px, cap_y - 3, 2, 4, 2, "A", "a", "z", "Z")
            elif lv == 6:
                fill_rect(g, px - 2, cap_y - 1, 4, 2, "&")
                draw_ember_cluster(g, px, cap_y - 4, "!", "N", "n")
            elif lv == 7:
                draw_crystal(g, px, cap_y - 3, 2, 4, 2, "$", "C", "c", "^")

    lock_y = body_base + body_ry - (body_h // 2) - 3
    fill_rect(g, 29, lock_y - 1, 7, 7, "k")
    fill_rect(g, 30, lock_y, 5, 5, strap_mid)
    fill_rect(g, 30, lock_y, 3, 4, strap_hi)
    if lv <= 2:
        fill_rect(g, 32, lock_y + 1, 1, 3, "k")
    elif lv == 3:
        fill_rect(g, 31, lock_y + 1, 3, 3, "Y")
        set_px(g, 32, lock_y + 2, "{")
    elif lv == 4:
        fill_rect(g, 31, lock_y + 1, 3, 3, "R")
        set_px(g, 31, lock_y + 1, "O")
    elif lv == 5:
        fill_rect(g, 31, lock_y + 1, 3, 3, "A")
        set_px(g, 31, lock_y + 1, "Z")
    elif lv == 6:
        fill_rect(g, 31, lock_y + 1, 3, 3, "N")
        set_px(g, 32, lock_y + 2, "!")
    elif lv == 7:
        fill_rect(g, 31, lock_y + 1, 3, 3, "$")
        set_px(g, 32, lock_y + 2, "^")

    if lv == 6:
        draw_ember_cluster(g, 22, 10, "!", "N", "n")
        draw_ember_cluster(g, 42, 10, "!", "N", "n")
    if lv == 7:
        lid_y = max(10, top_cy - mound_h - 4)
        fill_diamond(g, 32, lid_y, 12, 4, "y")
        fill_diamond(g, 32, lid_y, 9, 3, "Y")
        fill_diamond(g, 32, lid_y, 5, 2, "$")
        stroke_diamond(g, 32, lid_y, 12, 4, "{")
        draw_crown_ornament(g, 32, max(4, lid_y - 6))
        for mx, my in [(9, 13), (55, 13), (8, 30), (56, 30)]:
            draw_mote(g, mx, my, "$", "^")
    return g


def make_essence_vessel(lv: int = 1) -> list[list[str]]:
    g = blank(64, 64)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]

    fill_diamond(g, 32, 52, 24, 11, "h")
    if lv == 7:
        stroke_diamond(g, 32, 51, 23, 11, "$")

    base_h = 7 + (lv >= 4) + (lv >= 6)
    iso_prism(g, 32, 49, 21, 10, base_h, st_top, st_left, st_right, "k")
    decorate_base_platform(g, lv, 32, 49, 21, 10, base_h)

    ped_y = 49 - base_h + 1
    ped_rx = 14 + (lv >= 4)
    iso_prism(g, 32, ped_y, ped_rx, 7, 5, tr_hi if lv >= 4 else st_top, st_left, st_right, "k")
    if lv >= 2:
        add_iso_band(g, 32, ped_y - 2, ped_rx, 7, tr_hi, tr_mid)

    basin_y = ped_y - 5
    fill_diamond(g, 32, basin_y, 11, 5, "}")
    fill_diamond(g, 32, basin_y, 9, 4, "z")
    fill_diamond(g, 32, basin_y, 6, 3, "a")

    vc_y = basin_y - 10 - (lv >= 4) - (lv >= 6)
    rx = 9 + (lv >= 2) + (lv >= 4) + (lv >= 6)
    ry = 8 + (lv >= 3) + (lv >= 5) + (lv >= 7)

    outer_pts = [
        (32 - rx // 2, vc_y - ry),
        (32 + rx // 2, vc_y - ry),
        (32 + rx, vc_y - ry // 3),
        (32 + rx, vc_y + ry // 3),
        (32 + rx // 2, vc_y + ry),
        (32 - rx // 2, vc_y + ry),
        (32 - rx, vc_y + ry // 3),
        (32 - rx, vc_y - ry // 3),
    ]
    fill_poly(g, outer_pts, "}")

    irx = rx - 1
    iry = ry - 1
    glass_l = [
        (32 - irx // 2, vc_y - iry),
        (32, vc_y - iry),
        (32, vc_y + iry),
        (32 - irx // 2, vc_y + iry),
        (32 - irx, vc_y + iry // 3),
        (32 - irx, vc_y - iry // 3),
    ]
    glass_r = [
        (32, vc_y - iry),
        (32 + irx // 2, vc_y - iry),
        (32 + irx, vc_y - iry // 3),
        (32 + irx, vc_y + iry // 3),
        (32 + irx // 2, vc_y + iry),
        (32, vc_y + iry),
    ]
    fill_poly(g, glass_l, "_")
    fill_poly(g, glass_r, "I")

    fill_top = vc_y - iry + max(2, 6 - lv)
    liq_l = [
        (32 - irx, max(fill_top, vc_y - iry // 3)),
        (32, fill_top),
        (32, vc_y + iry),
        (32 - irx // 2, vc_y + iry),
        (32 - irx, vc_y + iry // 3),
    ]
    liq_r = [
        (32, fill_top),
        (32 + irx, max(fill_top, vc_y - iry // 3)),
        (32 + irx, vc_y + iry // 3),
        (32 + irx // 2, vc_y + iry),
        (32, vc_y + iry),
    ]
    fill_poly(g, liq_l, "A")
    fill_poly(g, liq_r, "z")
    fill_poly(g, [(32 - irx // 2, fill_top + 2), (32 + irx // 3, fill_top + 2), (32 + irx // 3, vc_y + iry - 2), (32 - irx // 2, vc_y + iry - 2)], "a")
    fill_poly(g, [(32 - irx + 2, fill_top + 2), (32 - 1, fill_top + 2), (32 - 1, vc_y + iry - 3), (32 - irx + 2, vc_y + iry - 3)], "A")

    men_rx = max(4, irx - 2)
    fill_diamond(g, 32, fill_top, men_rx, 2, "Z")
    fill_diamond(g, 32 - 2, fill_top, max(2, men_rx // 2), 1, "^")

    draw_line(g, 32 - irx + 2, vc_y - iry // 2, 32 - irx + 2, vc_y + iry // 3, "^", 1)
    draw_line(g, 32 - irx + 3, vc_y - iry // 2 + 1, 32 - irx + 3, vc_y + iry // 4, "_", 1)
    if lv >= 3:
        fill_rect(g, 34, vc_y + 1, 2, 2, "Z")
    if lv >= 5:
        fill_rect(g, 29, vc_y + 3, 2, 2, "Z")
        fill_rect(g, 35, vc_y - 2, 2, 2, "^")

    stroke_poly(g, outer_pts, "}")

    ring_hi = "W" if lv == 1 else ("J" if lv == 2 else ("B" if lv == 3 else ("O" if lv in (4, 7) else ("J" if lv == 5 else "!"))))
    ring_mid = "w" if lv == 1 else ("I" if lv == 2 else ("H" if lv == 3 else ("Y" if lv in (4, 7) else ("I" if lv == 5 else "N"))))
    ring_lo = "u" if lv == 1 else ("i" if lv == 2 else ("F" if lv == 3 else ("y" if lv in (4, 7) else ("7" if lv == 5 else "&"))))

    draw_line(g, 32 - rx - 1, basin_y - 1, 32 - rx - 1, vc_y - 2, "k", 2)
    draw_line(g, 32 - rx - 1, basin_y - 2, 32 - rx - 1, vc_y - 2, ring_hi, 1)
    draw_line(g, 32 + rx + 1, basin_y - 1, 32 + rx + 1, vc_y - 2, "k", 2)
    draw_line(g, 32 + rx + 1, basin_y - 2, 32 + rx + 1, vc_y - 2, ring_mid, 1)

    if lv >= 2:
        draw_line(g, 32 - rx, vc_y + 1, 32, vc_y + 4, ring_hi, 1)
        draw_line(g, 32, vc_y + 4, 32 + rx, vc_y + 1, ring_mid, 1)
        draw_line(g, 32 - rx, vc_y + 2, 32, vc_y + 5, "}", 1)
        draw_line(g, 32, vc_y + 5, 32 + rx, vc_y + 2, "}", 1)
    if lv >= 3:
        draw_line(g, 32 - rx, vc_y - 3, 32, vc_y, ring_hi, 1)
        draw_line(g, 32, vc_y, 32 + rx, vc_y - 3, ring_mid, 1)
    if lv >= 4:
        draw_line(g, 32, vc_y - ry, 32, vc_y + ry, ring_hi, 1)
        draw_line(g, 33, vc_y - ry + 1, 33, vc_y + ry - 1, ring_lo, 1)

    cap_y = vc_y - ry
    cap_rx = 5 + (lv >= 4)
    iso_prism(g, 32, cap_y + 1, cap_rx, 3, 3 + (lv >= 3), ring_hi, ring_mid, ring_lo, "k")
    if lv == 1:
        fill_rect(g, 30, cap_y - 4, 5, 2, "W")
    elif lv == 2:
        iso_prism(g, 32, cap_y - 2, 3, 2, 3, "J", "I", "i", "k")
    elif lv == 3:
        iso_pyramid(g, 32, cap_y - 2, 4, 2, 5, "B", "H", "Y", "k")
    elif lv == 4:
        iso_pyramid(g, 32, cap_y - 2, 5, 2, 6, "O", "Y", "^", "{")
        fill_rect(g, 31, cap_y - 9, 3, 2, "Z")
    elif lv == 5:
        draw_crystal(g, 32, cap_y - 5, 3, 5, 3, "Z", "A", "a", "^")
    elif lv == 6:
        iso_pyramid(g, 32, cap_y - 2, 5, 2, 6, "@", "&", "!", "k")
        draw_crystal(g, 32, cap_y - 8, 3, 4, 2, "Z", "A", "z", "!")
    elif lv == 7:
        draw_crystal(g, 32, max(8, cap_y - 5), 4, 6, 3, "$", "C", "c", "^")
        draw_crown_ornament(g, 32, max(3, cap_y - 11))

    if lv >= 4:
        for ox in (-16, 16):
            px = 32 + ox
            py = ped_y + 2
            iso_prism(g, px, py, 3, 2, 6 + (lv >= 6), ring_hi, st_left, st_right, "k")
            if lv == 4:
                fill_rect(g, px - 1, py - 8, 3, 3, "A")
                set_px(g, px - 1, py - 8, "Z")
            elif lv == 5:
                draw_crystal(g, px, py - 9, 2, 4, 2, "Z", "A", "a", "^")
            elif lv == 6:
                iso_pyramid(g, px, py - 7, 3, 2, 5, "@", "&", "!", "k")
            elif lv == 7:
                draw_crystal(g, px, py - 10, 2, 5, 2, "$", "C", "c", "^")

    if lv == 6:
        draw_ember_cluster(g, 14, 14, "!", "N", "n")
        draw_ember_cluster(g, 50, 14, "!", "N", "n")
    if lv == 7:
        for mx, my in [(10, 14), (54, 14), (12, 30), (52, 30)]:
            draw_mote(g, mx, my, "Z" if my > 20 else "$", "^")
    return g


def make_brimstone_brazier(lv: int = 1) -> list[list[str]]:
    g = blank(64, 64)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]
    mt_sp, mt_hi, mt_mid, mt_lo = t["metal"]

    fill_diamond(g, 32, 52, 24, 11, "h")
    if lv == 6:
        stroke_diamond(g, 32, 51, 22, 10, "n")
    elif lv == 7:
        stroke_diamond(g, 32, 51, 23, 11, "!")

    base_h = 6 + (lv >= 3) + (lv >= 5)
    iso_prism(g, 32, 49, 21, 10, base_h, st_top, st_left, st_right, "k")
    decorate_base_platform(g, lv, 32, 49, 21, 10, base_h)

    plinth_y = 49 - base_h
    fill_diamond(g, 32, plinth_y, 13, 6, "v")
    fill_diamond(g, 32, plinth_y, 9, 4, "n")
    fill_diamond(g, 32, plinth_y, 5, 2, "N" if lv < 4 else "!")

    leg_hi = "I" if lv <= 2 else ("B" if lv == 3 else ("O" if lv in (4, 7) else ("7" if lv == 5 else "@")))
    leg_mid = "i" if lv <= 2 else ("H" if lv == 3 else ("Y" if lv in (4, 7) else ("8" if lv == 5 else "%")))
    leg_lo = "j" if lv <= 2 else ("F" if lv == 3 else ("y" if lv in (4, 7) else ("9" if lv == 5 else "&")))
    for lx, ly in [(17, plinth_y + 1), (47, plinth_y + 1), (32, plinth_y + 7)]:
        iso_prism(g, lx, ly, 4, 2, 6, leg_hi, leg_mid, leg_lo, "k")

    bowl_base = plinth_y - 1
    bowl_h = 9 + (lv >= 3) + (lv >= 5)
    bowl_rx = 16 + (lv >= 4)
    bowl_ry = 8
    belly_top = "i" if lv <= 2 else ("H" if lv == 3 else ("5" if lv == 4 else ("8" if lv == 5 else ("%" if lv == 6 else "*"))))
    belly_l = "i" if lv <= 2 else ("H" if lv == 3 else ("5" if lv == 4 else ("7" if lv == 5 else ("@" if lv == 6 else "*"))))
    belly_r = "j" if lv <= 2 else ("F" if lv == 3 else ("6" if lv == 4 else ("9" if lv == 5 else ("&" if lv == 6 else "~"))))

    iso_prism(g, 32, bowl_base + 2, bowl_rx - 3, bowl_ry - 2, 4, belly_top, belly_l, belly_r, "k")
    iso_prism(g, 32, bowl_base - 1, bowl_rx, bowl_ry, bowl_h - 3, leg_hi, belly_l, belly_r, "k")

    rim_y = bowl_base - bowl_h + 2
    iso_prism(g, 32, rim_y + 2, bowl_rx + 1, bowl_ry + 1, 2, leg_hi, leg_mid, leg_lo, "k")

    for vx in (-10, -5, 5, 10):
        edge_drop = int(round((1.0 - abs(vx) / max(1, bowl_rx)) * bowl_ry))
        vy = bowl_base - 2 + edge_drop
        fill_rect(g, 32 + vx - 1, vy - 3, 3, 4, "=")
        fill_rect(g, 32 + vx, vy - 2, 1, 3, "N" if lv < 4 else "!")
        set_px(g, 32 + vx, vy, "n")

    if lv >= 4:
        draw_line(g, 32, bowl_base + bowl_ry - 4, 32, plinth_y + 7, "n", 2)
        draw_line(g, 32, bowl_base + bowl_ry - 3, 32, plinth_y + 6, "!" if lv >= 6 else "N", 1)
    if lv >= 5:
        for rx_o in (-13, 13):
            draw_line(g, 32 + rx_o, rim_y + 1, 32 + rx_o, bowl_base + 1, "k", 3)
            draw_line(g, 32 + rx_o, rim_y + 1, 32 + rx_o, bowl_base + 1, leg_hi if rx_o < 0 else leg_mid, 1)
    if lv >= 4:
        for hx in (-bowl_rx, bowl_rx):
            iso_pyramid(g, 32 + hx, rim_y + 1, 3, 2, 5 + (lv >= 6), leg_hi, leg_lo, "!" if lv >= 6 else "O", "k")

    fill_diamond(g, 32, rim_y, bowl_rx - 2, bowl_ry - 1, "=")
    fill_diamond(g, 32, rim_y, bowl_rx - 3, bowl_ry - 2, "r")
    fill_diamond(g, 32, rim_y, bowl_rx - 5, bowl_ry - 3, "n")
    fill_diamond(g, 32, rim_y, bowl_rx - 8, bowl_ry - 4, "N")

    flame_h = 10 + lv * 2 - (lv == 7)
    fw = 9 + (lv >= 3) + (lv >= 5) + (lv >= 7)
    tip_y = max(7, rim_y - flame_h)

    outer_flame = [
        (32 - fw, rim_y),
        (32 - fw + 2, rim_y - flame_h // 2),
        (32 - fw // 2, rim_y - flame_h + 4),
        (32 - 3, rim_y - flame_h // 2 - 2),
        (32 + 1, tip_y),
        (32 + 5, rim_y - flame_h // 2 - 1),
        (32 + fw - 2, rim_y - flame_h + 5),
        (32 + fw, rim_y),
        (32, rim_y + 4),
    ]
    fill_poly(g, outer_flame, "R")
    stroke_poly(g, outer_flame, "=")

    mid_flame = [
        (32 - fw + 2, rim_y),
        (32 - fw // 2 + 1, rim_y - flame_h + 6),
        (32 - 2, rim_y - flame_h // 2),
        (32 + 1, tip_y + 3),
        (32 + 4, rim_y - flame_h // 2 + 1),
        (32 + fw - 3, rim_y - flame_h + 7),
        (32 + fw - 2, rim_y),
        (32, rim_y + 3),
    ]
    fill_poly(g, mid_flame, "n")

    hot_flame = [
        (32 - fw + 4, rim_y),
        (32 - 3, rim_y - flame_h // 2 - 1),
        (32 + 1, tip_y + 6),
        (32 + 5, rim_y - flame_h // 2 + 2),
        (32 + fw - 4, rim_y),
        (32, rim_y + 2),
    ]
    fill_poly(g, hot_flame, "N")

    core_flame = [
        (32 - 4, rim_y),
        (32, max(tip_y + 9, rim_y - flame_h // 2)),
        (32 + 4, rim_y),
        (32, rim_y + 2),
    ]
    fill_poly(g, core_flame, "!")
    if lv >= 5:
        solar_core = [
            (32, rim_y - 6 - (lv == 7)),
            (30, rim_y - 2),
            (32, rim_y + 1),
            (34, rim_y - 2),
        ]
        fill_poly(g, solar_core, "^" if lv == 7 else "!")
    if lv == 5:
        fill_rect(g, 21, plinth_y + 4, 2, 2, "A")
        fill_rect(g, 41, plinth_y + 4, 2, 2, "A")

    if lv >= 3:
        draw_ember_cluster(g, 19, max(6, tip_y + 3), "!", "N", "n")
        draw_ember_cluster(g, 45, max(5, tip_y + 2), "!", "N", "n")
    if lv >= 6:
        draw_ember_cluster(g, 13, 18, "!", "N", "R")
        draw_ember_cluster(g, 51, 18, "!", "N", "R")
    if lv == 7:
        draw_crown_ornament(g, 32, max(2, tip_y - 4))
        for mx, my in [(10, 13), (54, 13), (12, 27), (52, 27)]:
            draw_mote(g, mx, my, "!", "^")
    return g


def make_frost_obelisk(lv: int = 1) -> list[list[str]]:
    g = blank(64, 64)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    tr_hi, tr_mid, tr_lo = t["trim"]

    fill_diamond(g, 32, 52, 24, 11, "h")
    if lv == 6:
        stroke_diamond(g, 32, 51, 22, 10, "c")
    elif lv == 7:
        stroke_diamond(g, 32, 51, 23, 11, "$")

    base_h = 7 + (lv >= 4) + (lv >= 6)
    iso_prism(g, 32, 49, 20, 10, base_h, st_top, st_left, st_right, "k")
    decorate_base_platform(g, lv, 32, 49, 20, 10, base_h)

    pool_y = 49 - base_h
    fill_diamond(g, 32, pool_y, 14, 7, "Q")
    fill_diamond(g, 32, pool_y, 10, 5, "q")
    fill_diamond(g, 32, pool_y, 6, 3, "c")
    fill_diamond(g, 32, pool_y, 3, 1, "C" if lv < 5 else "$")
    if lv >= 4:
        stroke_diamond(g, 32, pool_y, 14, 7, tr_hi)

    fill_rect(g, 31, 49 + 5 - base_h // 2, 3, 4, "+")
    set_px(g, 32, 49 + 6 - base_h // 2, "$" if lv >= 5 else "C")
    set_px(g, 32, 49 + 7 - base_h // 2, "c")

    if lv >= 2:
        pyl_h = 7 + lv
        for ox in (-15, 15):
            px = 32 + ox
            py = 44
            iso_prism(g, px, py, 3, 2, pyl_h, tr_hi, st_left, st_right, "k")
            if lv >= 4:
                draw_crystal(g, px, py - pyl_h - 3, 2, 4 + (lv >= 6), 2, "$", "C", "q", "^")
                draw_line(g, px, py - pyl_h - 3, 32, 24, "C" if lv < 6 else "$", 1)

    bot_y = pool_y - 3
    top_y = max(6, 17 - lv)
    mid_y = bot_y - (bot_y - top_y) // 3
    ob_w = 6 + (lv >= 3) + (lv >= 5) + (lv >= 7)

    draw_line(g, 32, pool_y, 32, bot_y + 1, "C", 2)
    draw_line(g, 32, pool_y, 32, bot_y + 1, "^", 1)

    left_face = [
        (32, top_y),
        (32 - ob_w + 2, top_y + 7),
        (32 - ob_w, mid_y),
        (32, bot_y),
    ]
    right_face = [
        (32, top_y),
        (32 + ob_w - 2, top_y + 7),
        (32 + ob_w, mid_y),
        (32, bot_y),
    ]
    fill_poly(g, left_face, "C")
    fill_poly(g, right_face, "q")

    hi_bevel = [
        (32, top_y + 1),
        (32 - ob_w + 3, top_y + 8),
        (32 - ob_w + 2, mid_y - 1),
        (32 - 1, bot_y - 2),
        (32 - 1, top_y + 2),
    ]
    mid_bevel = [
        (32 + 1, top_y + 2),
        (32 + ob_w - 3, top_y + 8),
        (32 + ob_w - 2, mid_y - 1),
        (32 + 1, bot_y - 2),
    ]
    fill_poly(g, hi_bevel, "$")
    fill_poly(g, mid_bevel, "c")
    draw_line(g, 32 - ob_w + 3, top_y + 9, 32 - ob_w + 2, mid_y - 2, "^", 1)

    outline_pts = [
        (32, top_y),
        (32 + ob_w - 2, top_y + 7),
        (32 + ob_w, mid_y),
        (32, bot_y),
        (32 - ob_w, mid_y),
        (32 - ob_w + 2, top_y + 7),
    ]
    stroke_poly(g, outline_pts, "+")
    draw_line(g, 32, top_y + 1, 32, bot_y - 1, "^", 1)

    if lv == 1:
        draw_line(g, 32 - ob_w + 2, mid_y - 2, 32, mid_y + 1, "Q", 1)
        draw_line(g, 32, mid_y + 1, 32 + ob_w - 2, mid_y - 2, "Q", 1)
    elif lv == 2:
        draw_line(g, 32 - ob_w + 1, mid_y - 1, 32, mid_y + 2, "J", 2)
        draw_line(g, 32, mid_y + 2, 32 + ob_w - 1, mid_y - 1, "I", 2)
    elif lv >= 3:
        band_l = "B" if lv == 3 else ("O" if lv in (4, 7) else ("Z" if lv == 5 else "!"))
        band_r = "H" if lv == 3 else ("Y" if lv in (4, 7) else ("A" if lv == 5 else "N"))
        draw_line(g, 32 - ob_w + 1, mid_y - 2, 32, mid_y + 2, band_l, 2)
        draw_line(g, 32, mid_y + 2, 32 + ob_w - 1, mid_y - 2, band_r, 2)
    if lv >= 4:
        draw_line(g, 32 - ob_w + 3, top_y + 10, 32, top_y + 12, "O" if lv != 5 else "Z", 1)
        draw_line(g, 32, top_y + 12, 32 + ob_w - 3, top_y + 10, "Y" if lv != 5 else "A", 1)

    if lv >= 5:
        wing_c = "$" if lv != 6 else "@"
        wing_r = "c" if lv != 6 else "&"
        fill_poly(g, [(32 - ob_w, mid_y - 6), (32 - ob_w - 5, mid_y - 2), (32 - ob_w, mid_y + 2)], wing_c)
        stroke_poly(g, [(32 - ob_w, mid_y - 6), (32 - ob_w - 5, mid_y - 2), (32 - ob_w, mid_y + 2)], "+")
        fill_poly(g, [(32 + ob_w, mid_y - 6), (32 + ob_w + 5, mid_y - 2), (32 + ob_w, mid_y + 2)], wing_r)
        stroke_poly(g, [(32 + ob_w, mid_y - 6), (32 + ob_w + 5, mid_y - 2), (32 + ob_w, mid_y + 2)], "+")

    if lv >= 3:
        draw_crystal(g, 10, 22, 2, 5, 3, "$", "C", "q", "^")
        draw_crystal(g, 54, 22, 2, 5, 3, "$", "C", "q", "^")
    if lv >= 5:
        draw_crystal(g, 18, 12, 2, 4, 2, "$", "C", "q", "^")
        draw_crystal(g, 46, 12, 2, 4, 2, "$", "C", "q", "^")
    if lv == 7:
        draw_crown_ornament(g, 32, max(2, top_y - 4))
        for mx, my in [(8, 12), (56, 12), (9, 34), (55, 34), (24, 5), (40, 5)]:
            draw_mote(g, mx, my, "$", "^")
    return g


def make_herald_portrait(expr: str = "idle") -> list[list[str]]:
    g = blank(48, 48)

    cloak_pts = [
        (8, 45),
        (6, 39),
        (10, 32),
        (14, 30),
        (34, 30),
        (38, 32),
        (42, 39),
        (40, 45),
    ]
    fill_poly(g, cloak_pts, ")")
    fill_poly(g, [(8, 45), (6, 39), (10, 32), (16, 31), (17, 45)], "[")
    fill_poly(g, [(32, 31), (38, 32), (42, 39), (40, 45), (31, 45)], "(")
    stroke_poly(g, cloak_pts, "(")
    draw_line(g, 7, 39, 10, 32, "]", 1)
    draw_line(g, 10, 32, 14, 30, "]", 1)

    hood_pts = [
        (24, 4),
        (16, 8),
        (11, 15),
        (10, 25),
        (13, 33),
        (35, 33),
        (38, 25),
        (37, 15),
        (32, 8),
    ]
    fill_poly(g, hood_pts, ")")
    fill_poly(g, [(24, 4), (16, 8), (11, 15), (10, 25), (13, 33), (22, 33), (22, 6)], "[")
    fill_poly(g, [(28, 7), (32, 8), (37, 15), (38, 25), (35, 33), (30, 33)], "(")
    stroke_poly(g, hood_pts, "(")
    draw_line(g, 23, 4, 16, 8, "]", 1)
    draw_line(g, 16, 8, 11, 15, "]", 1)
    draw_line(g, 11, 15, 10, 24, "]", 1)
    draw_line(g, 25, 4, 32, 8, "[", 1)
    draw_line(g, 32, 8, 37, 15, "[", 1)

    trim_pts = [
        (24, 9),
        (16, 13),
        (14, 21),
        (15, 30),
        (24, 33),
        (33, 30),
        (34, 21),
        (32, 13),
    ]
    stroke_poly(g, trim_pts, "y")
    draw_line(g, 24, 9, 16, 13, "O", 1)
    draw_line(g, 16, 13, 14, 21, "Y", 1)
    draw_line(g, 14, 21, 15, 30, "Y", 1)
    draw_line(g, 24, 9, 32, 13, "Y", 1)
    draw_line(g, 32, 13, 34, 21, "y", 1)
    draw_line(g, 34, 21, 33, 30, "o", 1)

    face_pts = [
        (24, 11),
        (17, 14),
        (15, 21),
        (17, 29),
        (24, 32),
        (31, 29),
        (33, 21),
        (31, 14),
    ]
    fill_poly(g, face_pts, "k")
    fill_poly(g, [(24, 13), (18, 16), (17, 22), (19, 28), (24, 30), (29, 28), (31, 22), (30, 16)], "&")

    collar_pts = [
        (12, 33),
        (16, 31),
        (24, 34),
        (32, 31),
        (36, 33),
        (34, 40),
        (24, 43),
        (14, 40),
    ]
    fill_poly(g, collar_pts, "y")
    fill_poly(g, [(12, 33), (16, 31), (24, 34), (24, 43), (14, 40)], "Y")
    fill_poly(g, [(26, 34), (32, 31), (36, 33), (34, 40), (26, 42)], "o")
    stroke_poly(g, collar_pts, "{")
    draw_line(g, 13, 33, 16, 32, "O", 1)
    draw_line(g, 16, 32, 23, 35, "O", 1)
    fill_rect(g, 15, 40, 3, 5, "Y")
    draw_line(g, 15, 45, 17, 45, "{", 1)
    fill_rect(g, 30, 40, 3, 5, "o")
    draw_line(g, 30, 45, 32, 45, "{", 1)

    gem_bright = "^" if expr == "excited" else ("$" if expr == "talk" else "C")
    gem_mid = "$" if expr != "idle" else "c"
    draw_crystal(g, 24, 38, 3, 4, 4, gem_bright, gem_mid, "q", "^")

    fill_rect(g, 22, 8, 5, 5, "{")
    fill_rect(g, 23, 9, 3, 3, "Y")
    set_px(g, 24, 10, gem_bright)
    if expr == "excited":
        set_px(g, 24, 7, "$")
        set_px(g, 24, 6, "^")
        set_px(g, 21, 10, "$")
        set_px(g, 27, 10, "$")

    draw_line(g, 17, 18, 22, 17, "Q", 1)
    draw_line(g, 26, 17, 31, 18, "Q", 1)

    if expr == "idle":
        fill_rect(g, 17, 20, 5, 3, "q")
        fill_rect(g, 18, 20, 4, 2, "c")
        fill_rect(g, 19, 20, 2, 2, "C")
        set_px(g, 19, 20, "$")
        fill_rect(g, 26, 20, 5, 3, "q")
        fill_rect(g, 26, 20, 4, 2, "c")
        fill_rect(g, 27, 20, 2, 2, "C")
        set_px(g, 27, 20, "$")
        draw_line(g, 21, 27, 27, 27, "q", 1)
        draw_line(g, 22, 27, 26, 27, "c", 1)
    elif expr == "talk":
        fill_rect(g, 17, 19, 5, 4, "q")
        fill_rect(g, 18, 20, 4, 3, "C")
        fill_rect(g, 19, 20, 2, 2, "$")
        set_px(g, 19, 20, "^")
        fill_rect(g, 26, 19, 5, 4, "q")
        fill_rect(g, 26, 20, 4, 3, "C")
        fill_rect(g, 27, 20, 2, 2, "$")
        set_px(g, 27, 20, "^")
        fill_rect(g, 21, 26, 6, 4, "c")
        fill_rect(g, 22, 27, 4, 2, "&")
        draw_line(g, 21, 26, 26, 26, "C", 1)
        draw_line(g, 22, 29, 25, 29, "$", 1)
    elif expr == "excited":
        draw_line(g, 17, 22, 19, 19, "C", 1)
        draw_line(g, 19, 19, 21, 22, "C", 1)
        draw_line(g, 18, 21, 19, 20, "$", 1)
        set_px(g, 19, 19, "^")
        set_px(g, 20, 20, "$")
        draw_line(g, 26, 22, 28, 19, "C", 1)
        draw_line(g, 28, 19, 30, 22, "C", 1)
        draw_line(g, 27, 21, 28, 20, "$", 1)
        set_px(g, 28, 19, "^")
        set_px(g, 29, 20, "$")
        fill_poly(g, [(19, 25), (29, 25), (27, 29), (21, 29)], "C")
        draw_line(g, 19, 25, 29, 25, "$", 1)
        fill_rect(g, 21, 26, 6, 2, "$")
        draw_line(g, 22, 26, 26, 26, "^", 1)
        set_px(g, 19, 24, "C")
        set_px(g, 29, 24, "C")
        draw_rune_spark(g, 6, 9, "^", "$", "c")
        draw_rune_spark(g, 41, 9, "^", "$", "c")
        draw_mote(g, 7, 21, "C", "$")
        draw_mote(g, 40, 21, "C", "$")
    return g


def draw_gear_wheel(grid: list[list[str]], cx: int, cy: int, hi: str, mid: str, lo: str, out: str) -> None:
    fill_rect(grid, cx - 3, cy - 2, 7, 5, out)
    fill_rect(grid, cx - 2, cy - 3, 5, 7, out)
    fill_rect(grid, cx - 2, cy - 2, 5, 5, mid)
    fill_rect(grid, cx - 2, cy - 2, 3, 3, hi)
    set_px(grid, cx + 2, cy + 1, lo)
    set_px(grid, cx + 1, cy + 2, lo)
    set_px(grid, cx + 2, cy + 2, lo)
    set_px(grid, cx, cy, out)
    set_px(grid, cx, cy - 4, hi)
    set_px(grid, cx, cy + 4, lo)
    set_px(grid, cx - 4, cy, hi)
    set_px(grid, cx + 4, cy, lo)


def make_builders_workshop(lv: int = 1) -> list[list[str]]:
    g = blank(64, 64)
    t = TIERS[lv]
    st_top, st_left, st_right, st_mortar = t["stone"]
    wd_hi, wd_mid, wd_lo, wd_dk = t["wood"]
    tr_hi, tr_mid, tr_lo = t["trim"]

    base_h = 6 + (lv >= 3) + (lv >= 5)
    iso_prism(g, 32, 49, 22, 10, base_h, st_top, st_left, st_right, "k")
    decorate_base_platform(g, lv, 32, 49, 22, 10, base_h)

    pad_y = 49 - base_h
    if lv >= 5:
        stroke_diamond(g, 32, pad_y, 19, 8, "O" if lv >= 7 else tr_hi)
    elif lv >= 2:
        stroke_diamond(g, 32, pad_y, 19, 8, st_mortar)

    shed_cx = 24
    shed_base = pad_y + 2
    shed_rx = 12 + (lv >= 4)
    shed_ry = 6
    shed_h = 11 + (lv >= 2) + (lv >= 4) + (lv >= 6)

    if lv == 1:
        iso_prism(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, wd_hi, wd_mid, wd_lo, "{")
        for row in range(3, shed_h - 1, 3):
            add_iso_band(g, shed_cx, shed_base - row, shed_rx, shed_ry, wd_dk, "{")
        for px in (shed_cx - shed_rx + 1, shed_cx, shed_cx + shed_rx - 1):
            draw_line(g, px, shed_base - shed_h + 2, px, shed_base + (shed_ry if px == shed_cx else 0), "U" if px <= shed_cx else "u", 1)
        fill_rect(g, shed_cx + 3, shed_base - 5, 5, 6, "{")
        fill_rect(g, shed_cx + 4, shed_base - 4, 3, 5, "u")
    elif lv <= 4:
        wall_top = st_top
        wall_l = st_left
        wall_r = st_right
        iso_prism(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, wall_top, wall_l, wall_r, "k")
        add_iso_bricks(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, st_mortar)
        add_corner_brackets(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, tr_hi, tr_mid)
        if lv >= 3:
            add_iso_band(g, shed_cx, shed_base - shed_h + 3, shed_rx, shed_ry, tr_hi, tr_mid)
        hearth_x = shed_cx + 4
        hearth_y = shed_base - 2
        fill_rect(g, hearth_x - 1, hearth_y - 5, 6, 7, "k")
        fill_rect(g, hearth_x, hearth_y - 4, 4, 5, "r")
        fill_rect(g, hearth_x, hearth_y - 3, 3, 4, "n")
        fill_rect(g, hearth_x + 1, hearth_y - 2, 2, 2, "N" if lv < 4 else "!")
        draw_line(g, hearth_x - 1, hearth_y - 5, hearth_x + 4, hearth_y - 5, tr_hi, 1)
    else:
        m_top = "4" if lv == 5 else ("*" if lv == 6 else "^")
        m_l = "5" if lv == 5 else ("4" if lv == 6 else "*")
        m_r = "6" if lv == 5 else ("5" if lv == 6 else "~")
        iso_prism(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, m_top, m_l, m_r, "k")
        add_iso_band(g, shed_cx, shed_base - shed_h + 2, shed_rx, shed_ry, "O", "Y")
        add_iso_band(g, shed_cx, shed_base - 2, shed_rx, shed_ry, "Y", "y")
        add_corner_brackets(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, "O", "Y")
        if lv == 5:
            add_iso_veins(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, "A", "Z")
        elif lv == 6:
            add_iso_veins(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, "n", "!")
        elif lv == 7:
            add_iso_veins(g, shed_cx, shed_base, shed_rx, shed_ry, shed_h, "C", "$")

        for arch_ox, is_hearth in [(-6, False), (5, True)]:
            ax = shed_cx + arch_ox
            ay = shed_base - 1
            fill_rect(g, ax - 3, ay - 7, 7, 9, "{")
            fill_rect(g, ax - 2, ay - 6, 5, 7, "Y" if not is_hearth else "O")
            fill_rect(g, ax - 1, ay - 5, 3, 6, "k")
            if is_hearth:
                fill_rect(g, ax - 1, ay - 4, 3, 5, "R")
                fill_rect(g, ax - 1, ay - 3, 3, 3, "n")
                fill_rect(g, ax, ay - 2, 2, 2, "!")
                if lv == 7:
                    set_px(g, ax, ay - 2, "^")
            else:
                fill_rect(g, ax - 1, ay - 4, 3, 5, "q" if lv != 6 else "r")
                fill_rect(g, ax, ay - 3, 2, 3, "$" if lv != 6 else "N")
            draw_line(g, ax - 2, ay - 7, ax + 2, ay - 7, "O", 1)

    roof_base = shed_base - shed_h
    roof_h = 8 + (lv >= 3) + (lv >= 5) + (lv >= 7)
    if lv == 1:
        iso_pyramid(g, shed_cx, roof_base + 1, shed_rx + 2, shed_ry + 1, roof_h, "W", "w", "U", "{")
        for s in (-6, -2, 2, 6):
            draw_line(g, shed_cx + s, roof_base, shed_cx + s // 2, roof_base - roof_h + 2, "u" if s > 0 else "U", 1)
    elif lv <= 4:
        iso_pyramid(g, shed_cx, roof_base + 1, shed_rx + 2, shed_ry + 1, roof_h, "[", ")", "]", "(")
        for ry_step in (2, 5):
            if ry_step < roof_h:
                t_r = ry_step / max(1, roof_h)
                rrx = max(2, int(round((shed_rx + 1) * (1.0 - t_r))))
                rry = max(1, int(round((shed_ry + 1) * (1.0 - t_r))))
                add_iso_band(g, shed_cx, roof_base + 1 - ry_step, rrx, rry, "]", "(")
        if lv >= 3:
            draw_line(g, shed_cx, roof_base - roof_h + 1, shed_cx, roof_base + 2, "B" if lv == 3 else "O", 1)
    else:
        r_l = "[" if lv == 5 else ("@" if lv == 6 else "]")
        r_r = "(" if lv == 5 else ("&" if lv == 6 else ")")
        r_ridge = "O"
        iso_pyramid(g, shed_cx, roof_base + 1, shed_rx + 2, shed_ry + 1, roof_h, r_l, r_r, r_ridge, "{" if lv == 7 else "(")
        for ry_step in (2, 5, 8):
            if ry_step < roof_h:
                t_r = ry_step / max(1, roof_h)
                rrx = max(2, int(round((shed_rx + 1) * (1.0 - t_r))))
                rry = max(1, int(round((shed_ry + 1) * (1.0 - t_r))))
                add_iso_band(g, shed_cx, roof_base + 1 - ry_step, rrx, rry, "O", "y")
        if lv == 7:
            draw_crown_ornament(g, shed_cx, max(2, roof_base - roof_h - 3))

    if lv >= 2:
        ch_x = shed_cx - 7
        ch_y = roof_base - 1
        ch_h = 7 + (lv >= 4) + (lv >= 6)
        iso_prism(g, ch_x, ch_y, 3, 2, ch_h, tr_hi if lv >= 4 else st_top, st_left, st_right, "k")
        if lv >= 4:
            add_iso_band(g, ch_x, ch_y - ch_h + 2, 3, 2, "O", "Y")
        sm_y = ch_y - ch_h - 2
        if lv <= 4:
            fill_ellipse(g, ch_x, sm_y, 3, 2, "X")
            fill_ellipse(g, ch_x + 2, max(3, sm_y - 3), 2, 2, "I")
        elif lv == 5:
            fill_ellipse(g, ch_x, sm_y, 3, 2, "Z")
            fill_ellipse(g, ch_x + 2, max(3, sm_y - 3), 2, 2, "A")
        else:
            draw_ember_cluster(g, ch_x, max(4, sm_y - 1), "!", "N", "n")
            draw_ember_cluster(g, max(8, ch_x - 4), max(4, sm_y - 3), "!", "N", "R")

    crane_x = 42
    crane_base = pad_y + 1
    crane_top = 15 - (lv >= 4) - (lv >= 6)
    jib_tip_x = 54 + (lv >= 5)
    jib_tip_y = crane_top + 2

    if lv == 1:
        fill_rect(g, crane_x - 1, crane_top, 4, crane_base - crane_top + 1, "{")
        fill_rect(g, crane_x, crane_top + 1, 1, crane_base - crane_top - 1, "U")
        fill_rect(g, crane_x + 1, crane_top + 1, 1, crane_base - crane_top - 1, "w")
        fill_rect(g, crane_x - 1, jib_tip_y - 1, jib_tip_x - crane_x + 2, 4, "{")
        fill_rect(g, crane_x, jib_tip_y, jib_tip_x - crane_x, 1, "U")
        fill_rect(g, crane_x, jib_tip_y + 1, jib_tip_x - crane_x, 1, "w")
        draw_line(g, crane_x + 2, jib_tip_y + 6, crane_x + 8, jib_tip_y + 2, "{", 2)
        draw_line(g, crane_x + 2, jib_tip_y + 6, crane_x + 8, jib_tip_y + 2, "W", 1)
        draw_line(g, jib_tip_x - 2, jib_tip_y + 3, jib_tip_x - 2, jib_tip_y + 11, "b", 1)
        fill_rect(g, jib_tip_x - 3, jib_tip_y + 11, 3, 2, "I")
        fill_rect(g, jib_tip_x - 5, jib_tip_y + 13, 7, 4, "{")
        fill_rect(g, jib_tip_x - 4, jib_tip_y + 14, 5, 1, "U")
        fill_rect(g, jib_tip_x - 4, jib_tip_y + 15, 5, 1, "w")
    elif lv <= 4:
        mast_hi = "I" if lv == 2 else ("B" if lv == 3 else "O")
        mast_mid = "i" if lv == 2 else ("H" if lv == 3 else "Y")
        mast_lo = "j" if lv == 2 else ("F" if lv == 3 else "y")
        iso_prism(g, crane_x + 1, crane_base + 1, 3, 2, 4, mast_hi, mast_mid, mast_lo, "k")
        fill_rect(g, crane_x - 1, crane_top, 5, crane_base - crane_top - 2, "k")
        fill_rect(g, crane_x, crane_top + 1, 1, crane_base - crane_top - 3, mast_hi)
        fill_rect(g, crane_x + 1, crane_top + 1, 1, crane_base - crane_top - 3, mast_mid)
        fill_rect(g, crane_x + 2, crane_top + 1, 1, crane_base - crane_top - 3, mast_lo)
        fill_rect(g, crane_x - 1, jib_tip_y - 2, jib_tip_x - crane_x + 2, 4, "k")
        fill_rect(g, crane_x, jib_tip_y - 1, jib_tip_x - crane_x, 1, mast_hi)
        fill_rect(g, crane_x, jib_tip_y, jib_tip_x - crane_x, 1, mast_mid)
        draw_line(g, crane_x + 2, jib_tip_y + 6, crane_x + 9, jib_tip_y + 1, "k", 2)
        draw_line(g, crane_x + 2, jib_tip_y + 6, crane_x + 9, jib_tip_y + 1, mast_hi, 1)
        draw_gear_wheel(g, crane_x + 1, crane_top + 7, "O", "Y", "o", "{")
        draw_line(g, jib_tip_x - 2, jib_tip_y + 2, jib_tip_x - 2, jib_tip_y + 11, "J", 1)
        blk_top = "L" if lv <= 3 else "4"
        blk_l = "S" if lv <= 3 else "5"
        blk_r = "D" if lv <= 3 else "6"
        iso_prism(g, jib_tip_x - 2, jib_tip_y + 16, 4, 2, 4, blk_top, blk_l, blk_r, "k")
        if lv == 4:
            add_iso_band(g, jib_tip_x - 2, jib_tip_y + 14, 4, 2, "O", "Y")
    else:
        iso_prism(g, crane_x + 1, crane_base + 1, 4, 2, 5, "O", "Y", "y", "{")
        fill_rect(g, crane_x - 1, crane_top, 5, crane_base - crane_top - 3, "{")
        fill_rect(g, crane_x, crane_top + 1, 1, crane_base - crane_top - 4, "O")
        fill_rect(g, crane_x + 1, crane_top + 1, 1, crane_base - crane_top - 4, "Y")
        fill_rect(g, crane_x + 2, crane_top + 1, 1, crane_base - crane_top - 4, "y")
        fill_rect(g, crane_x - 1, jib_tip_y - 2, jib_tip_x - crane_x + 2, 4, "{")
        fill_rect(g, crane_x, jib_tip_y - 1, jib_tip_x - crane_x, 1, "O")
        fill_rect(g, crane_x, jib_tip_y, jib_tip_x - crane_x, 1, "Y")
        draw_line(g, crane_x + 2, jib_tip_y + 7, crane_x + 9, jib_tip_y + 1, "{", 2)
        draw_line(g, crane_x + 2, jib_tip_y + 7, crane_x + 9, jib_tip_y + 1, "O", 1)
        draw_gear_wheel(g, crane_x + 1, crane_top + 8, "O", "Y", "o", "{")
        set_px(g, crane_x + 1, crane_top + 8, "$" if lv >= 7 else "C")
        draw_line(g, jib_tip_x - 2, jib_tip_y + 2, jib_tip_x - 2, jib_tip_y + 10, "O", 1)
        if lv == 5:
            draw_crystal(g, jib_tip_x - 2, jib_tip_y + 14, 4, 5, 4, "Z", "A", "a", "^")
        elif lv == 6:
            draw_crystal(g, jib_tip_x - 2, jib_tip_y + 14, 4, 5, 4, "!", "N", "r", "^")
        else:
            draw_crystal(g, jib_tip_x - 2, jib_tip_y + 14, 5, 6, 4, "$", "C", "c", "^")

    wb_x = 22
    wb_y = 48
    if lv <= 4:
        iso_prism(g, wb_x, wb_y, 6, 3, 4, "U", "W", "w", "{")
        fill_diamond(g, wb_x, wb_y - 4, 4, 2, "b")
        draw_line(g, wb_x - 2, wb_y - 4, wb_x + 2, wb_y - 4, "C", 1)
        set_px(g, wb_x, wb_y - 5, "$")
        set_px(g, wb_x - 1, wb_y - 4, "$")
        set_px(g, wb_x + 1, wb_y - 3, "c")
    else:
        iso_prism(g, wb_x, wb_y, 6, 3, 5, "O", "5" if lv < 7 else "*", "6" if lv < 7 else "~", "{")
        fill_diamond(g, wb_x, wb_y - 5, 5, 2, "q")
        fill_diamond(g, wb_x, wb_y - 5, 3, 1, "$")
        draw_line(g, wb_x - 2, wb_y - 6, wb_x + 2, wb_y - 6, "C", 1)
        draw_line(g, wb_x, wb_y - 8, wb_x, wb_y - 5, "$", 1)
        set_px(g, wb_x, wb_y - 8, "^")
        if lv == 7:
            draw_line(g, wb_x - 3, wb_y - 7, wb_x + 3, wb_y - 7, "$", 1)
            set_px(g, wb_x, wb_y - 9, "^")

    anv_x = 34
    anv_y = 50
    fill_rect(g, anv_x - 3, anv_y - 2, 7, 3, "k")
    fill_rect(g, anv_x - 2, anv_y - 1, 5, 1, "j" if lv <= 4 else "y")
    fill_rect(g, anv_x - 4, anv_y - 5, 9, 3, "k")
    fill_rect(g, anv_x - 3, anv_y - 4, 7, 2, "i" if lv <= 4 else "Y")
    fill_rect(g, anv_x - 3, anv_y - 4, 4, 1, "J" if lv <= 4 else "O")
    set_px(g, anv_x + 4, anv_y - 4, "I" if lv <= 4 else "O")

    if lv >= 2:
        stk_x = 43
        stk_y = 47
        if lv <= 4:
            iso_prism(g, stk_x, stk_y, 4, 2, 3, "U", "W", "w", "{")
            iso_prism(g, stk_x - 2, stk_y - 3, 3, 2, 2, "L" if lv < 4 else "4", "S" if lv < 4 else "5", "D" if lv < 4 else "6", "k")
        else:
            iso_prism(g, stk_x, stk_y, 4, 2, 3, "O" if lv == 7 else "4", "Y" if lv == 7 else "5", "y" if lv == 7 else "6", "{")
            iso_prism(g, stk_x - 1, stk_y - 3, 3, 2, 3, "^" if lv == 7 else "O", "*" if lv == 7 else "Y", "~" if lv == 7 else "y", "{")

    if lv == 6:
        draw_ember_cluster(g, 11, 20, "!", "N", "n")
        draw_ember_cluster(g, 33, 18, "!", "N", "R")
    elif lv == 7:
        draw_ember_cluster(g, 10, 21, "!", "N", "n")
        draw_ember_cluster(g, 34, 21, "!", "N", "R")
        draw_mote(g, 57, 21, "$", "^")
        draw_mote(g, 9, 34, "$", "^")
    return g


def make_builder_actor(pose: str = "walk") -> list[list[str]]:
    g = blank(24, 24)
    if pose == "walk":
        fill_rect(g, 6, 19, 4, 2, "w")
        fill_rect(g, 7, 19, 2, 2, "W")
        fill_rect(g, 7, 21, 3, 1, "u")
        fill_rect(g, 13, 19, 4, 3, "u")
        fill_rect(g, 13, 19, 3, 2, "w")
        fill_rect(g, 13, 21, 4, 1, "u")

        fill_rect(g, 5, 13, 3, 4, "E")
        fill_rect(g, 5, 16, 2, 1, "t")
        fill_rect(g, 14, 12, 3, 3, "e")
        set_px(g, 16, 12, "t")

        fill_rect(g, 8, 12, 6, 7, "W")
        fill_rect(g, 8, 12, 3, 7, "U")
        fill_rect(g, 12, 12, 2, 7, "w")
        fill_rect(g, 8, 11, 2, 2, "E")
        fill_rect(g, 12, 11, 2, 2, "e")
        fill_rect(g, 9, 12, 4, 2, "U")
        fill_rect(g, 8, 15, 6, 1, "u")
        fill_rect(g, 10, 15, 2, 2, "Y")
        set_px(g, 10, 15, "O")
        set_px(g, 11, 16, "o")

        fill_rect(g, 8, 7, 6, 4, "t")
        fill_rect(g, 12, 7, 2, 4, "T")
        set_px(g, 10, 8, "k")
        set_px(g, 13, 8, "k")
        fill_rect(g, 8, 10, 6, 1, "w")
        fill_rect(g, 9, 10, 3, 1, "W")

        fill_rect(g, 7, 5, 8, 2, "Y")
        fill_rect(g, 8, 3, 6, 3, "Y")
        fill_rect(g, 8, 3, 3, 2, "O")
        fill_rect(g, 12, 4, 2, 2, "y")
        fill_rect(g, 13, 6, 2, 1, "o")
        fill_rect(g, 10, 2, 2, 2, "O")

        draw_line(g, 15, 13, 19, 8, "W", 1)
        draw_line(g, 16, 13, 19, 9, "u", 1)
        fill_rect(g, 17, 4, 5, 4, "Y")
        fill_rect(g, 17, 4, 3, 2, "O")
        fill_rect(g, 20, 6, 2, 2, "y")
        set_px(g, 21, 7, "o")

        add_outline(g, "{", {"."})
    else:
        fill_rect(g, 7, 19, 3, 3, "w")
        fill_rect(g, 7, 19, 2, 2, "W")
        fill_rect(g, 7, 21, 3, 1, "u")
        fill_rect(g, 13, 19, 3, 3, "u")
        fill_rect(g, 13, 19, 2, 2, "w")
        fill_rect(g, 13, 21, 3, 1, "u")

        fill_rect(g, 8, 12, 6, 7, "W")
        fill_rect(g, 8, 12, 3, 7, "U")
        fill_rect(g, 12, 12, 2, 7, "w")
        fill_rect(g, 8, 11, 2, 2, "E")
        fill_rect(g, 12, 11, 2, 2, "e")
        fill_rect(g, 9, 12, 4, 2, "U")
        fill_rect(g, 8, 15, 6, 1, "u")
        fill_rect(g, 10, 15, 2, 2, "Y")
        set_px(g, 10, 15, "O")
        set_px(g, 11, 16, "o")

        fill_rect(g, 13, 12, 3, 4, "E")
        fill_rect(g, 15, 13, 2, 3, "t")

        fill_rect(g, 9, 7, 6, 4, "t")
        fill_rect(g, 13, 7, 2, 4, "T")
        set_px(g, 11, 8, "k")
        set_px(g, 14, 8, "k")
        fill_rect(g, 9, 10, 6, 1, "w")
        fill_rect(g, 10, 10, 3, 1, "W")

        fill_rect(g, 8, 5, 8, 2, "Y")
        fill_rect(g, 9, 3, 6, 3, "Y")
        fill_rect(g, 9, 3, 3, 2, "O")
        fill_rect(g, 13, 4, 2, 2, "y")
        fill_rect(g, 14, 6, 2, 1, "o")
        fill_rect(g, 11, 2, 2, 2, "O")

        fill_rect(g, 14, 16, 4, 2, "w")
        draw_line(g, 15, 14, 19, 16, "W", 1)
        draw_line(g, 15, 15, 18, 17, "u", 1)
        fill_rect(g, 17, 15, 5, 4, "Y")
        fill_rect(g, 17, 15, 3, 2, "O")
        fill_rect(g, 20, 17, 2, 2, "y")
        set_px(g, 21, 18, "o")

        add_outline(g, "{", {"."})

        set_px(g, 20, 20, "^")
        set_px(g, 19, 20, "O")
        set_px(g, 21, 20, "O")
        set_px(g, 22, 20, "!")
        set_px(g, 20, 19, "O")
        set_px(g, 20, 21, "O")
        set_px(g, 20, 22, "Y")
        set_px(g, 18, 20, "!")
        set_px(g, 21, 19, "!")
        set_px(g, 22, 18, "O")
        set_px(g, 23, 17, "Y")
    return g


def main() -> None:
    static_specs = [
        ("tile.grass", "tile_grass.png", "tile", 16, 16, 1, 1, make_grass_tile()),
        ("tile.stone", "tile_stone.png", "tile", 16, 16, 1, 1, make_stone_tile()),
        ("fx.rubble", "fx_rubble.png", "fx", 20, 20, 1, 1, make_rubble()),
        ("trap.landmines", "trap_landmines.png", "trap", 20, 20, 1, 1, make_trap("j", "R", "O")),
        ("trap.poisonous_vines", "trap_poisonous_vines.png", "trap", 20, 20, 1, 1, make_trap("f", "P", "l")),
        ("trap.cloud", "trap_cloud.png", "trap", 20, 20, 1, 1, make_trap("I", "x", "C")),
        ("trap.angry_cloud", "trap_angry_cloud.png", "trap", 20, 20, 1, 1, make_trap("r", "N", "O")),
        ("unit.heretic", "unit_heretic.png", "unit", 24, 28, 1, 1, make_heretic()),
        ("unit.sharpshooter", "unit_sharpshooter.png", "unit", 24, 28, 1, 1, make_sharpshooter()),
        ("unit.crusader", "unit_crusader.png", "unit", 26, 30, 1, 1, make_crusader()),
        ("unit.cavalry_knights", "unit_cavalry_knights.png", "unit", 30, 32, 1, 1, make_cavalry()),
        ("unit.brutes", "unit_brutes.png", "unit", 32, 34, 1, 1, make_brute()),
        ("unit.gryphon", "unit_gryphon.png", "unit", 30, 28, 1, 1, make_gryphon()),
        ("unit.wyrm", "unit_wyrm.png", "unit", 32, 30, 1, 1, make_wyrm()),
        ("transcendent.krypton", "transcendent_krypton.png", "transcendent", 36, 40, 1, 1, make_krypton()),
        ("transcendent.euphenia", "transcendent_euphenia.png", "transcendent", 36, 40, 1, 1, make_euphenia()),
        ("transcendent.midas", "transcendent_midas.png", "transcendent", 36, 40, 1, 1, make_midas()),
        ("transcendent.count_raatid", "transcendent_count_raatid.png", "transcendent", 36, 40, 1, 1, make_count_raatid()),
        ("totem.power", "totem_power.png", "totem", 20, 26, 1, 1, make_totem("n", "N")),
        ("totem.endurance", "totem_endurance.png", "totem", 20, 26, 1, 1, make_totem("e", "P")),
        ("totem.immortality", "totem_immortality.png", "totem", 20, 26, 1, 1, make_totem("y", "O")),
        ("totem.focus", "totem_focus.png", "totem", 20, 26, 1, 1, make_totem("r", "R")),
        ("totem.redemption", "totem_redemption.png", "totem", 20, 26, 1, 1, make_totem("q", "C")),
        ("totem.mist", "totem_mist.png", "totem", 20, 26, 1, 1, make_totem("I", "x")),
        ("env.pine_tree", "env_pine_tree.png", "env", 30, 42, 1, 1, make_pine_tree()),
        ("env.meadow_rock", "env_meadow_rock.png", "env", 20, 20, 1, 1, make_meadow_rock()),
        ("portrait.herald.idle", "portrait_herald_idle.png", "portrait", 48, 48, 1, 1, make_herald_portrait("idle")),
        ("portrait.herald.talk", "portrait_herald_talk.png", "portrait", 48, 48, 1, 1, make_herald_portrait("talk")),
        ("portrait.herald.excited", "portrait_herald_excited.png", "portrait", 48, 48, 1, 1, make_herald_portrait("excited")),
        ("actor.builder.walk", "actor_builder_walk.png", "actor", 24, 24, 1, 1, make_builder_actor("walk")),
        ("actor.builder.hammer", "actor_builder_hammer.png", "actor", 24, 24, 1, 1, make_builder_actor("hammer")),
    ]
    building_specs = [
        ("building.core", "building_core", "building", 64, 76, 3, 3, make_core_building),
        ("building.wall", "building_wall", "building", 20, 26, 1, 1, make_wall),
        ("defense.ballista", "defense_ballista", "defense", 48, 56, 2, 2, make_ballista),
        ("defense.sharpshooter_tower", "defense_sharpshooter_tower", "defense", 48, 62, 2, 2, make_sharpshooter_tower),
        ("defense.rocketeers_experiment", "defense_rocketeers_experiment", "defense", 64, 68, 3, 3, make_rocketeer_experiment),
        ("defense.anti_air_artillery", "defense_anti_air_artillery", "defense", 64, 68, 3, 3, make_anti_air_artillery),
        ("defense.mythical_thorns", "defense_mythical_thorns", "defense", 48, 56, 2, 2, make_mythical_thorns),
        ("defense.mystical_elves_watchtower", "defense_mystical_elves_watchtower", "defense", 64, 74, 3, 3, make_mystical_watchtower),
        ("defense.wrathful_orb", "defense_wrathful_orb", "defense", 48, 62, 2, 2, make_wrathful_orb),
        ("defense.brimstone_brazier", "defense_brimstone_brazier", "defense", 64, 64, 2, 2, make_brimstone_brazier),
        ("defense.frost_obelisk", "defense_frost_obelisk", "defense", 64, 64, 2, 2, make_frost_obelisk),
        ("offense.training_center", "offense_training_center", "offense", 64, 68, 3, 3, make_training_center),
        ("offense.hub", "offense_hub", "offense", 64, 68, 4, 4, make_hub),
        ("offense.transcendent_shrine", "offense_transcendent_shrine", "offense", 64, 70, 3, 3, make_transcendent_shrine),
        ("offense.totem_forge", "offense_totem_forge", "offense", 64, 68, 3, 3, make_totem_forge),
        ("offense.awakening_chamber", "offense_awakening_chamber", "offense", 64, 72, 3, 3, make_awakening_chamber),
        ("offense.builders_workshop", "offense_builders_workshop", "offense", 64, 64, 2, 2, make_builders_workshop),
        ("storage.token_vault", "storage_token_vault", "storage", 64, 64, 2, 2, make_token_vault),
        ("storage.essence_vessel", "storage_essence_vessel", "storage", 64, 64, 2, 2, make_essence_vessel),
    ]

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    sprites_manifest = {}

    for key, filename, category, w, h, tw, th, grid in static_specs:
        out_path = SPRITES_DIR / filename
        write_png(out_path, w, h, render_grid(grid))
        sprites_manifest[key] = {
            "path": f"assets/sprites/{filename}",
            "category": category,
            "width": w,
            "height": h,
            "tilesW": tw,
            "tilesH": th,
        }

    for key, stem, category, w, h, tw, th, builder in building_specs:
        lv1_grid = builder(1)
        lv1_rgba = render_grid(lv1_grid)
        base_filename = f"{stem}.png"
        write_png(SPRITES_DIR / base_filename, w, h, lv1_rgba)
        sprites_manifest[key] = {
            "path": f"assets/sprites/{base_filename}",
            "category": category,
            "width": w,
            "height": h,
            "tilesW": tw,
            "tilesH": th,
        }
        for lv in range(1, 8):
            grid = lv1_grid if lv == 1 else builder(lv)
            rgba = lv1_rgba if lv == 1 else render_grid(grid)
            lv_filename = f"{stem}_lv{lv}.png"
            write_png(SPRITES_DIR / lv_filename, w, h, rgba)
            sprites_manifest[f"{key}.lv{lv}"] = {
                "path": f"assets/sprites/{lv_filename}",
                "category": category,
                "width": w,
                "height": h,
                "tilesW": tw,
                "tilesH": th,
            }

    manifest = {
        "version": 7,
        "perspective": "2.5d-isometric",
        "baseTilePixels": 16,
        "scaling": "nearest-neighbor",
        "paletteTheme": "earthy-fantasy-crystal",
        "sprites": sprites_manifest,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(sprites_manifest)} sprites ({len(static_specs)} static + {len(building_specs)} base + {len(building_specs) * 7} level variants) and {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
