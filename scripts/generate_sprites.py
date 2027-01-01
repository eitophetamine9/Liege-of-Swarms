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


def make_wall() -> list[list[str]]:
    g = blank(20, 26)
    fill_diamond(g, 10, 20, 9, 4, "h")
    iso_prism(g, 10, 19, 8, 4, 10, "L", "S", "D")
    add_iso_bricks(g, 10, 19, 8, 4, 10, "m")
    iso_prism(g, 7, 9, 3, 2, 3, "L", "S", "D")
    iso_prism(g, 13, 9, 3, 2, 3, "L", "S", "D")
    draw_line(g, 4, 15, 10, 18, "j", 1)
    draw_line(g, 10, 18, 16, 15, "j", 1)
    set_px(g, 7, 16, "I")
    set_px(g, 13, 16, "I")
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


def make_core_building() -> list[list[str]]:
    g = blank(64, 76)
    fill_diamond(g, 32, 60, 29, 14, "h")
    iso_prism(g, 32, 57, 26, 13, 9, "S", "D", "m")
    add_iso_bricks(g, 32, 57, 26, 13, 9, "k")
    iso_prism(g, 32, 49, 19, 10, 6, "j", "i", "j")
    fill_diamond(g, 32, 43, 14, 7, "q")
    fill_diamond(g, 32, 43, 10, 5, "c")
    fill_diamond(g, 32, 43, 6, 3, "C")

    for px, py, ph in [(13, 45, 16), (51, 45, 16), (32, 35, 14)]:
        iso_prism(g, px, py, 4, 2, ph, "Y", "S", "D")
        draw_crystal(g, px, py - ph - 3, 3, 5, 3, "C", "c", "q", "x")
        draw_line(g, px, py - ph - 2, 32, 26, "C", 1)

    draw_crystal(g, 32, 24, 12, 21, 16, "C", "c", "q", "x")
    draw_line(g, 24, 27, 32, 32, "Y", 2)
    draw_line(g, 32, 32, 40, 27, "y", 2)
    draw_line(g, 26, 17, 32, 20, "O", 1)
    draw_line(g, 32, 20, 38, 17, "Y", 1)

    draw_crystal(g, 16, 20, 3, 6, 4, "C", "c", "q", "x")
    draw_crystal(g, 48, 22, 3, 5, 4, "C", "c", "q", "x")

    iso_prism(g, 32, 56, 5, 3, 10, "Y", "S", "D")
    draw_crystal(g, 32, 44, 3, 4, 3, "O", "Y", "o", "x")
    set_px(g, 32, 12, "x")
    set_px(g, 31, 15, "x")
    return g


def make_ballista() -> list[list[str]]:
    g = blank(48, 56)
    fill_diamond(g, 24, 44, 20, 10, "h")
    iso_prism(g, 24, 42, 17, 9, 9, "S", "D", "m")
    add_iso_bricks(g, 24, 42, 17, 9, 9, "k")
    iso_prism(g, 24, 33, 14, 7, 5, "W", "w", "u")
    draw_line(g, 10, 26, 36, 17, "k", 4)
    draw_line(g, 11, 26, 35, 18, "W", 2)
    draw_line(g, 11, 25, 35, 17, "U", 1)
    draw_line(g, 15, 33, 35, 14, "k", 4)
    draw_line(g, 16, 32, 34, 15, "w", 2)
    draw_line(g, 10, 26, 21, 30, "x", 1)
    draw_line(g, 36, 17, 21, 30, "x", 1)
    draw_line(g, 18, 29, 36, 12, "J", 2)
    fill_poly(g, [(38, 10), (33, 12), (36, 15)], "J")
    stroke_poly(g, [(38, 10), (33, 12), (36, 15)], "k")
    fill_ellipse(g, 23, 25, 4, 4, "k")
    fill_ellipse(g, 23, 25, 3, 3, "I")
    set_px(g, 23, 25, "Y")
    fill_ellipse(g, 16, 33, 3, 3, "Y")
    return g


def make_sharpshooter_tower() -> list[list[str]]:
    g = blank(48, 62)
    fill_diamond(g, 24, 50, 19, 9, "h")
    iso_prism(g, 24, 48, 16, 8, 10, "S", "D", "m")
    iso_prism(g, 24, 38, 13, 7, 16, "L", "S", "D")
    add_iso_bricks(g, 24, 38, 13, 7, 16, "m")
    draw_line(g, 14, 37, 22, 26, "w", 2)
    draw_line(g, 26, 26, 34, 37, "u", 2)
    iso_prism(g, 24, 22, 16, 8, 5, "U", "W", "w")
    for ox, oy in [(-12, 17), (12, 17), (0, 23), (0, 11)]:
        iso_prism(g, 24 + ox, oy, 3, 2, 4, "U", "W", "u")
    fill_rect(g, 21, 9, 6, 9, "k")
    fill_rect(g, 22, 12, 4, 5, "E")
    fill_rect(g, 22, 9, 4, 3, "t")
    fill_rect(g, 21, 8, 6, 2, "e")
    draw_line(g, 27, 9, 31, 15, "Y", 1)
    draw_line(g, 26, 12, 32, 10, "J", 1)
    return g


def make_rocketeer_experiment() -> list[list[str]]:
    g = blank(64, 68)
    fill_diamond(g, 32, 54, 26, 13, "h")
    iso_prism(g, 32, 51, 23, 12, 8, "p", "S", "D")
    for ox, oy in [(-14, 44), (-6, 48), (6, 48), (14, 44)]:
        fill_ellipse(g, 32 + ox, oy, 5, 3, "k")
        fill_ellipse(g, 32 + ox, oy, 4, 2, "b")
    iso_prism(g, 32, 43, 16, 8, 6, "W", "w", "u")
    fill_ellipse(g, 30, 30, 12, 11, "k")
    fill_ellipse(g, 30, 30, 10, 9, "j")
    fill_ellipse(g, 27, 27, 6, 6, "i")
    draw_line(g, 21, 31, 39, 25, "Y", 2)
    fill_ellipse(g, 37, 20, 8, 6, "k")
    fill_ellipse(g, 37, 20, 6, 4, "I")
    fill_ellipse(g, 37, 20, 4, 3, "m")
    fill_ellipse(g, 39, 16, 3, 3, "n")
    fill_ellipse(g, 40, 14, 2, 2, "O")
    iso_prism(g, 16, 42, 4, 2, 6, "R", "r", "v")
    fill_ellipse(g, 48, 43, 3, 3, "j")
    fill_ellipse(g, 44, 45, 3, 3, "j")
    set_px(g, 47, 42, "I")
    set_px(g, 43, 44, "I")
    return g


def make_anti_air_artillery() -> list[list[str]]:
    g = blank(64, 68)
    fill_diamond(g, 32, 54, 26, 13, "h")
    iso_prism(g, 32, 51, 22, 11, 8, "W", "w", "u")
    iso_prism(g, 32, 43, 16, 8, 5, "I", "i", "j")
    for ox, oy in [(-10, 4), (-3, -1), (4, -4), (11, 2)]:
        fill_rect(g, 28 + ox, 16 + oy, 8, 22, "k")
        fill_rect(g, 29 + ox, 17 + oy, 6, 20, "r")
        fill_rect(g, 29 + ox, 17 + oy, 3, 20, "R")
        fill_rect(g, 29 + ox, 23 + oy, 6, 2, "Y")
        fill_rect(g, 29 + ox, 31 + oy, 6, 2, "Y")
        fill_poly(g, [(32 + ox, 10 + oy), (28 + ox, 17 + oy), (36 + ox, 17 + oy)], "N")
        stroke_poly(g, [(32 + ox, 10 + oy), (28 + ox, 17 + oy), (36 + ox, 17 + oy)], "k")
        set_px(g, 32 + ox, 12 + oy, "O")
    iso_prism(g, 47, 46, 5, 3, 5, "U", "W", "u")
    return g


def make_mythical_thorns() -> list[list[str]]:
    g = blank(48, 56)
    fill_diamond(g, 24, 44, 20, 10, "h")
    iso_prism(g, 24, 42, 17, 9, 6, "z", "m", "k")
    fill_diamond(g, 24, 36, 13, 6, "f")
    draw_line(g, 14, 36, 34, 36, "A", 1)
    draw_line(g, 24, 31, 24, 41, "C", 1)
    draw_crystal(g, 24, 22, 7, 17, 10, "A", "a", "z", "C")
    draw_crystal(g, 14, 28, 4, 12, 7, "E", "e", "f", "P")
    draw_crystal(g, 34, 28, 4, 12, 7, "E", "e", "f", "P")
    draw_crystal(g, 19, 31, 3, 9, 5, "C", "c", "q", "x")
    draw_crystal(g, 29, 31, 3, 9, 5, "A", "a", "z", "x")
    return g


def make_mystical_watchtower() -> list[list[str]]:
    g = blank(64, 74)
    fill_diamond(g, 32, 60, 26, 13, "h")
    iso_prism(g, 32, 57, 21, 11, 10, "L", "S", "D")
    iso_prism(g, 32, 47, 14, 7, 20, "x", "L", "I")
    draw_line(g, 24, 32, 24, 48, "Y", 2)
    draw_line(g, 40, 32, 40, 48, "y", 2)
    fill_rect(g, 30, 35, 4, 9, "k")
    fill_rect(g, 31, 36, 2, 7, "C")
    iso_prism(g, 32, 27, 17, 9, 5, "O", "Y", "y")
    draw_line(g, 14, 21, 50, 21, "k", 3)
    draw_line(g, 15, 21, 49, 21, "Y", 1)
    draw_line(g, 15, 21, 32, 14, "C", 1)
    draw_line(g, 49, 21, 32, 14, "C", 1)
    draw_crystal(g, 32, 14, 5, 10, 6, "C", "c", "q", "x")
    return g


def make_wrathful_orb() -> list[list[str]]:
    g = blank(48, 62)
    fill_diamond(g, 24, 50, 19, 10, "h")
    iso_prism(g, 24, 48, 16, 8, 8, "j", "m", "k")
    iso_prism(g, 24, 40, 8, 4, 15, "z", "j", "k")
    draw_line(g, 14, 36, 12, 16, "k", 3)
    draw_line(g, 15, 35, 13, 17, "i", 1)
    draw_line(g, 34, 36, 36, 16, "k", 3)
    draw_line(g, 33, 35, 35, 17, "i", 1)
    draw_line(g, 24, 34, 24, 22, "a", 2)
    fill_ellipse(g, 24, 14, 10, 10, "k")
    fill_ellipse(g, 24, 14, 8, 8, "z")
    fill_ellipse(g, 24, 14, 6, 6, "R")
    fill_ellipse(g, 24, 14, 4, 4, "N")
    fill_ellipse(g, 23, 13, 2, 2, "O")
    set_px(g, 14, 11, "A")
    set_px(g, 34, 11, "A")
    set_px(g, 24, 3, "O")
    return g


def make_training_center() -> list[list[str]]:
    g = blank(64, 68)
    fill_diamond(g, 32, 54, 26, 13, "h")
    iso_prism(g, 32, 51, 24, 12, 6, "p", "S", "D")
    iso_prism(g, 26, 45, 14, 7, 13, "U", "W", "w")
    iso_pyramid(g, 26, 32, 16, 8, 13, "R", "r", "O")
    for s in range(-10, 11, 5):
        draw_line(g, 26 + s, 32, 26 + s // 2, 22, "O", 1)
    fill_rect(g, 17, 38, 6, 10, "k")
    fill_rect(g, 18, 39, 4, 9, "u")
    draw_line(g, 43, 47, 43, 35, "u", 2)
    draw_line(g, 49, 45, 49, 33, "u", 2)
    draw_line(g, 42, 37, 50, 35, "W", 2)
    draw_line(g, 44, 44, 44, 34, "J", 1)
    draw_line(g, 47, 43, 47, 33, "J", 1)
    fill_ellipse(g, 45, 49, 3, 4, "b")
    set_px(g, 45, 48, "R")
    draw_line(g, 26, 19, 26, 9, "u", 2)
    fill_poly(g, [(27, 10), (38, 13), (27, 17)], "R")
    stroke_poly(g, [(27, 10), (38, 13), (27, 17)], "k")
    return g


def make_hub() -> list[list[str]]:
    g = blank(64, 68)
    fill_diamond(g, 32, 54, 28, 14, "h")
    iso_prism(g, 32, 51, 26, 13, 6, "L", "S", "D")
    fill_diamond(g, 32, 44, 20, 10, "p")
    fill_diamond(g, 32, 44, 10, 5, "D")
    fill_ellipse(g, 32, 41, 7, 5, "k")
    fill_ellipse(g, 32, 41, 5, 4, "r")
    fill_ellipse(g, 32, 39, 4, 4, "n")
    fill_ellipse(g, 32, 37, 3, 3, "N")
    fill_ellipse(g, 32, 36, 1, 2, "O")
    for px, py in [(14, 42), (50, 42), (32, 32), (32, 52)]:
        draw_line(g, px, py, px, py - 15, "k", 2)
        draw_line(g, px, py - 1, px, py - 14, "W", 1)
        fill_poly(g, [(px + 1, py - 15), (px + 10, py - 12), (px + 1, py - 9)], "E")
        stroke_poly(g, [(px + 1, py - 15), (px + 10, py - 12), (px + 1, py - 9)], "k")
        set_px(g, px + 4, py - 12, "Y")
    iso_prism(g, 20, 46, 4, 2, 4, "U", "W", "u")
    iso_prism(g, 44, 46, 4, 2, 4, "U", "W", "u")
    return g


def make_transcendent_shrine() -> list[list[str]]:
    g = blank(64, 70)
    fill_diamond(g, 32, 56, 26, 13, "h")
    iso_prism(g, 32, 53, 24, 12, 6, "L", "S", "D")
    iso_prism(g, 32, 47, 18, 9, 5, "x", "L", "I")
    fill_diamond(g, 32, 42, 11, 5, "Y")
    fill_diamond(g, 32, 42, 7, 3, "O")
    for ox, oy in [(-13, 41), (13, 41), (0, 34), (0, 48)]:
        iso_prism(g, 32 + ox, oy, 3, 2, 16, "O", "x", "L")
        fill_rect(g, 30 + ox, oy - 18, 5, 2, "Y")
    fill_ellipse(g, 32, 22, 8, 8, "k")
    fill_ellipse(g, 32, 22, 6, 6, "A")
    fill_ellipse(g, 32, 22, 4, 4, "O")
    draw_line(g, 25, 22, 39, 22, "C", 1)
    draw_line(g, 32, 13, 32, 31, "C", 1)
    return g


def make_totem_forge() -> list[list[str]]:
    g = blank(64, 68)
    fill_diamond(g, 32, 54, 26, 13, "h")
    iso_prism(g, 32, 51, 23, 12, 9, "S", "D", "m")
    add_iso_bricks(g, 32, 51, 23, 12, 9, "k")
    iso_prism(g, 21, 41, 8, 4, 18, "S", "D", "m")
    fill_ellipse(g, 21, 18, 4, 3, "X")
    fill_ellipse(g, 24, 13, 5, 3, "I")
    fill_ellipse(g, 28, 9, 4, 2, "X")
    iso_prism(g, 38, 43, 9, 5, 8, "j", "m", "k")
    fill_ellipse(g, 38, 37, 6, 4, "r")
    fill_ellipse(g, 38, 36, 4, 3, "N")
    fill_ellipse(g, 38, 35, 2, 2, "O")
    iso_prism(g, 31, 48, 6, 3, 5, "I", "j", "k")
    draw_line(g, 29, 41, 35, 37, "W", 2)
    fill_rect(g, 33, 34, 5, 4, "J")
    for idx, col in enumerate(["N", "P", "C"]):
        fill_rect(g, 46 + idx * 3, 41, 2, 4, col)
    return g


def make_awakening_chamber() -> list[list[str]]:
    g = blank(64, 72)
    fill_diamond(g, 32, 58, 26, 13, "h")
    iso_prism(g, 32, 55, 23, 12, 12, "I", "S", "D")
    add_iso_bricks(g, 32, 55, 23, 12, 12, "m")
    fill_rect(g, 20, 47, 5, 8, "k")
    fill_rect(g, 21, 48, 3, 6, "C")
    fill_rect(g, 39, 47, 5, 8, "k")
    fill_rect(g, 40, 48, 3, 6, "C")
    fill_ellipse(g, 32, 33, 16, 13, "k")
    fill_ellipse(g, 32, 33, 14, 11, "z")
    fill_ellipse(g, 30, 30, 10, 8, "a")
    fill_ellipse(g, 28, 28, 6, 5, "A")
    draw_line(g, 16, 36, 48, 28, "Y", 2)
    draw_line(g, 18, 26, 46, 38, "y", 2)
    draw_crystal(g, 32, 14, 5, 11, 5, "C", "c", "q", "x")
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
    draw_line(g, 15, 11, 28, 3, "J", 2)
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


def main() -> None:
    specs = [
        ("tile.grass", "tile_grass.png", "tile", 16, 16, 1, 1, make_grass_tile()),
        ("tile.stone", "tile_stone.png", "tile", 16, 16, 1, 1, make_stone_tile()),
        ("building.core", "building_core.png", "building", 64, 76, 3, 3, make_core_building()),
        ("building.wall", "building_wall.png", "building", 20, 26, 1, 1, make_wall()),
        ("fx.rubble", "fx_rubble.png", "fx", 20, 20, 1, 1, make_rubble()),
        ("defense.ballista", "defense_ballista.png", "defense", 48, 56, 2, 2, make_ballista()),
        ("defense.sharpshooter_tower", "defense_sharpshooter_tower.png", "defense", 48, 62, 2, 2, make_sharpshooter_tower()),
        ("defense.rocketeers_experiment", "defense_rocketeers_experiment.png", "defense", 64, 68, 3, 3, make_rocketeer_experiment()),
        ("defense.anti_air_artillery", "defense_anti_air_artillery.png", "defense", 64, 68, 3, 3, make_anti_air_artillery()),
        ("defense.mythical_thorns", "defense_mythical_thorns.png", "defense", 48, 56, 2, 2, make_mythical_thorns()),
        ("defense.mystical_elves_watchtower", "defense_mystical_elves_watchtower.png", "defense", 64, 74, 3, 3, make_mystical_watchtower()),
        ("defense.wrathful_orb", "defense_wrathful_orb.png", "defense", 48, 62, 2, 2, make_wrathful_orb()),
        ("offense.training_center", "offense_training_center.png", "offense", 64, 68, 3, 3, make_training_center()),
        ("offense.hub", "offense_hub.png", "offense", 64, 68, 4, 4, make_hub()),
        ("offense.transcendent_shrine", "offense_transcendent_shrine.png", "offense", 64, 70, 3, 3, make_transcendent_shrine()),
        ("offense.totem_forge", "offense_totem_forge.png", "offense", 64, 68, 3, 3, make_totem_forge()),
        ("offense.awakening_chamber", "offense_awakening_chamber.png", "offense", 64, 72, 3, 3, make_awakening_chamber()),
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
    ]
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    sprites_manifest = {}
    for key, filename, category, w, h, tw, th, grid in specs:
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
    manifest = {
        "version": 4,
        "perspective": "2.5d-isometric",
        "baseTilePixels": 16,
        "scaling": "nearest-neighbor",
        "paletteTheme": "earthy-fantasy-crystal",
        "sprites": sprites_manifest,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(specs)} detailed 2.5D sprites (Crystal Core) and {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
