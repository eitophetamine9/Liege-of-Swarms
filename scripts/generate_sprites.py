import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "web" / "assets" / "sprites"
MANIFEST_PATH = ROOT / "web" / "assets" / "manifest.json"

PALETTE = {
    ".": (0, 0, 0, 0),
    "k": (24, 21, 19, 255),
    "h": (16, 14, 12, 115),
    "g": (79, 109, 58, 255),
    "G": (94, 127, 68, 255),
    "d": (63, 90, 45, 255),
    "l": (118, 152, 84, 255),
    "p": (125, 116, 99, 255),
    "s": (116, 110, 100, 255),
    "S": (146, 138, 126, 255),
    "D": (82, 77, 70, 255),
    "L": (176, 168, 154, 255),
    "m": (58, 54, 49, 255),
    "w": (116, 76, 44, 255),
    "W": (148, 98, 58, 255),
    "u": (78, 49, 28, 255),
    "U": (178, 124, 76, 255),
    "i": (92, 104, 114, 255),
    "I": (132, 146, 158, 255),
    "j": (56, 63, 72, 255),
    "J": (188, 200, 212, 255),
    "y": (204, 154, 46, 255),
    "Y": (236, 192, 78, 255),
    "o": (138, 96, 22, 255),
    "O": (250, 228, 140, 255),
    "c": (52, 180, 196, 255),
    "C": (130, 236, 244, 255),
    "q": (28, 118, 134, 255),
    "r": (148, 44, 42, 255),
    "R": (194, 66, 60, 255),
    "v": (96, 26, 28, 255),
    "e": (46, 98, 62, 255),
    "E": (68, 134, 86, 255),
    "f": (28, 64, 40, 255),
    "b": (196, 154, 82, 255),
    "t": (222, 180, 138, 255),
    "a": (138, 68, 178, 255),
    "A": (192, 122, 236, 255),
    "z": (78, 32, 108, 255),
    "n": (220, 108, 42, 255),
    "N": (248, 168, 66, 255),
    "x": (238, 242, 248, 255),
    "X": (194, 206, 220, 255),
    "P": (112, 204, 78, 255),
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


def add_iso_bricks(grid: list[list[str]], cx: int, base_cy: int, rx: int, ry: int, height: int, ch: str) -> None:
    for row in range(3, height - 1, 4):
        y_off = base_cy - row
        for xx in range(cx - rx + 2, cx + rx - 1, 3):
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
    g = blank(16, 20)
    fill_diamond(g, 8, 15, 7, 4, "h")
    iso_prism(g, 8, 14, 6, 3, 8, "L", "S", "D")
    set_px(g, 5, 11, "m")
    set_px(g, 11, 11, "m")
    set_px(g, 6, 8, "L")
    set_px(g, 9, 8, "S")
    iso_prism(g, 6, 6, 2, 1, 2, "L", "S", "D")
    iso_prism(g, 10, 6, 2, 1, 2, "L", "S", "D")
    return g


def make_rubble() -> list[list[str]]:
    g = blank(16, 16)
    fill_diamond(g, 8, 11, 7, 4, "h")
    iso_prism(g, 5, 11, 3, 2, 3, "S", "D", "m")
    iso_prism(g, 10, 12, 3, 2, 2, "L", "S", "D")
    iso_prism(g, 8, 9, 2, 1, 2, "S", "D", "m")
    set_px(g, 7, 12, "w")
    set_px(g, 9, 10, "u")
    return g


def make_core_building() -> list[list[str]]:
    g = blank(48, 56)
    fill_diamond(g, 24, 43, 22, 11, "h")
    iso_prism(g, 24, 41, 20, 10, 16, "L", "S", "D")
    add_iso_bricks(g, 24, 41, 20, 10, 16, "m")
    for cx, cy in [(10, 26), (38, 26), (24, 33), (24, 19)]:
        iso_prism(g, cx, cy, 4, 2, 7, "L", "S", "D")
    iso_prism(g, 24, 28, 12, 6, 13, "Y", "S", "D")
    iso_pyramid(g, 24, 15, 13, 7, 11, "R", "r", "Y")
    fill_rect(g, 22, 3, 4, 4, "k")
    fill_rect(g, 23, 4, 2, 2, "O")
    fill_rect(g, 15, 34, 4, 8, "k")
    fill_rect(g, 16, 35, 2, 7, "u")
    fill_rect(g, 16, 35, 2, 2, "Y")
    fill_rect(g, 30, 34, 4, 6, "k")
    fill_rect(g, 31, 35, 2, 4, "C")
    fill_rect(g, 19, 21, 3, 4, "k")
    fill_rect(g, 20, 22, 1, 2, "C")
    fill_rect(g, 26, 21, 3, 4, "k")
    fill_rect(g, 27, 22, 1, 2, "C")
    return g


def make_ballista() -> list[list[str]]:
    g = blank(32, 38)
    fill_diamond(g, 16, 29, 14, 7, "h")
    iso_prism(g, 16, 28, 12, 6, 8, "W", "w", "u")
    iso_prism(g, 16, 20, 9, 5, 3, "S", "D", "m")
    draw_line(g, 7, 16, 25, 12, "k", 2)
    draw_line(g, 8, 16, 24, 12, "U", 1)
    draw_line(g, 11, 21, 22, 9, "k", 2)
    draw_line(g, 12, 20, 21, 10, "W", 1)
    draw_line(g, 9, 17, 22, 10, "J", 1)
    fill_rect(g, 21, 8, 3, 3, "k")
    set_px(g, 22, 9, "J")
    fill_rect(g, 14, 14, 4, 4, "I")
    set_px(g, 15, 15, "Y")
    return g


def make_sharpshooter_tower() -> list[list[str]]:
    g = blank(32, 42)
    fill_diamond(g, 16, 33, 13, 7, "h")
    iso_prism(g, 16, 32, 11, 6, 16, "S", "S", "D")
    add_iso_bricks(g, 16, 32, 11, 6, 16, "m")
    iso_prism(g, 16, 16, 12, 6, 4, "W", "w", "u")
    for ox, oy in [(-8, 13), (8, 13), (0, 17)]:
        iso_prism(g, 16 + ox, oy, 2, 1, 3, "U", "W", "u")
    fill_rect(g, 14, 7, 4, 6, "k")
    fill_rect(g, 15, 8, 2, 4, "E")
    fill_rect(g, 15, 7, 2, 2, "t")
    draw_line(g, 18, 9, 21, 7, "Y", 1)
    return g


def make_rocketeer_experiment() -> list[list[str]]:
    g = blank(48, 52)
    fill_diamond(g, 24, 40, 20, 10, "h")
    iso_prism(g, 24, 38, 18, 9, 8, "p", "S", "D")
    iso_prism(g, 24, 30, 13, 7, 5, "W", "w", "u")
    fill_ellipse(g, 24, 21, 9, 8, "k")
    fill_ellipse(g, 24, 21, 7, 6, "j")
    fill_ellipse(g, 22, 19, 4, 4, "I")
    fill_ellipse(g, 26, 15, 5, 4, "k")
    fill_ellipse(g, 26, 15, 3, 2, "m")
    fill_rect(g, 25, 13, 3, 3, "N")
    set_px(g, 26, 12, "O")
    fill_rect(g, 12, 28, 5, 4, "k")
    fill_rect(g, 13, 29, 3, 2, "Y")
    fill_rect(g, 32, 28, 5, 4, "k")
    fill_rect(g, 33, 29, 3, 2, "Y")
    return g


def make_anti_air_artillery() -> list[list[str]]:
    g = blank(48, 52)
    fill_diamond(g, 24, 40, 20, 10, "h")
    iso_prism(g, 24, 38, 17, 9, 7, "W", "w", "u")
    iso_prism(g, 24, 31, 13, 7, 5, "i", "j", "m")
    for ox, oy in [(-6, 2), (0, -2), (6, 2)]:
        fill_rect(g, 21 + ox, 12 + oy, 6, 16, "k")
        fill_rect(g, 22 + ox, 13 + oy, 4, 14, "R")
        fill_rect(g, 22 + ox, 13 + oy, 2, 14, "n")
        fill_rect(g, 22 + ox, 10 + oy, 4, 4, "k")
        fill_rect(g, 23 + ox, 11 + oy, 2, 2, "O")
        fill_rect(g, 22 + ox, 20 + oy, 4, 2, "Y")
    return g


def make_mythical_thorns() -> list[list[str]]:
    g = blank(32, 38)
    fill_diamond(g, 16, 29, 13, 7, "h")
    iso_prism(g, 16, 28, 11, 6, 6, "z", "D", "m")
    iso_pyramid(g, 16, 22, 6, 3, 14, "A", "a", "C")
    iso_pyramid(g, 10, 24, 3, 2, 9, "C", "a", "A")
    iso_pyramid(g, 22, 24, 3, 2, 9, "A", "z", "C")
    set_px(g, 16, 7, "C")
    return g


def make_mystical_watchtower() -> list[list[str]]:
    g = blank(48, 56)
    fill_diamond(g, 24, 44, 20, 10, "h")
    iso_prism(g, 24, 42, 16, 8, 12, "L", "S", "D")
    iso_prism(g, 24, 30, 11, 6, 14, "I", "L", "i")
    iso_prism(g, 24, 16, 13, 7, 4, "Y", "y", "o")
    draw_line(g, 11, 13, 37, 13, "k", 2)
    draw_line(g, 12, 13, 36, 13, "C", 1)
    draw_line(g, 24, 6, 24, 18, "A", 2)
    fill_ellipse(g, 24, 10, 4, 4, "k")
    fill_ellipse(g, 24, 10, 3, 3, "C")
    set_px(g, 24, 9, "x")
    return g


def make_wrathful_orb() -> list[list[str]]:
    g = blank(32, 42)
    fill_diamond(g, 16, 33, 13, 7, "h")
    iso_prism(g, 16, 32, 11, 6, 8, "j", "D", "m")
    iso_prism(g, 16, 24, 6, 3, 10, "z", "j", "k")
    fill_ellipse(g, 16, 10, 7, 7, "k")
    fill_ellipse(g, 16, 10, 5, 5, "a")
    fill_ellipse(g, 16, 10, 3, 3, "N")
    fill_ellipse(g, 15, 9, 1, 1, "O")
    set_px(g, 9, 14, "A")
    set_px(g, 23, 14, "A")
    return g


def make_training_center() -> list[list[str]]:
    g = blank(48, 52)
    fill_diamond(g, 24, 40, 20, 10, "h")
    iso_prism(g, 24, 38, 18, 9, 12, "U", "W", "w")
    iso_pyramid(g, 24, 26, 19, 10, 12, "R", "r", "Y")
    fill_rect(g, 14, 31, 5, 8, "k")
    fill_rect(g, 15, 32, 3, 7, "u")
    draw_line(g, 30, 31, 36, 25, "J", 2)
    draw_line(g, 36, 31, 30, 25, "J", 2)
    fill_rect(g, 22, 13, 4, 4, "Y")
    return g


def make_hub() -> list[list[str]]:
    g = blank(64, 64)
    fill_diamond(g, 32, 50, 28, 14, "h")
    iso_prism(g, 32, 48, 26, 13, 6, "S", "D", "m")
    iso_prism(g, 32, 42, 20, 10, 14, "L", "S", "D")
    iso_pyramid(g, 32, 28, 21, 11, 14, "E", "e", "Y")
    fill_rect(g, 22, 36, 6, 9, "k")
    fill_rect(g, 23, 37, 4, 8, "u")
    fill_rect(g, 23, 37, 4, 2, "Y")
    fill_rect(g, 38, 35, 5, 6, "k")
    fill_rect(g, 39, 36, 3, 4, "O")
    fill_rect(g, 30, 11, 4, 5, "k")
    fill_rect(g, 31, 12, 2, 3, "O")
    return g


def make_transcendent_shrine() -> list[list[str]]:
    g = blank(48, 54)
    fill_diamond(g, 24, 42, 20, 10, "h")
    iso_prism(g, 24, 40, 18, 9, 6, "L", "S", "D")
    iso_prism(g, 24, 34, 13, 7, 5, "Y", "y", "o")
    for ox, oy in [(-9, 28), (9, 28), (0, 23)]:
        iso_prism(g, 24 + ox, oy, 2, 1, 10, "O", "L", "S")
    fill_ellipse(g, 24, 16, 6, 6, "k")
    fill_ellipse(g, 24, 16, 4, 4, "A")
    fill_ellipse(g, 24, 16, 2, 2, "C")
    return g


def make_totem_forge() -> list[list[str]]:
    g = blank(48, 52)
    fill_diamond(g, 24, 40, 20, 10, "h")
    iso_prism(g, 24, 38, 18, 9, 10, "S", "D", "m")
    iso_prism(g, 18, 28, 7, 4, 11, "D", "m", "k")
    fill_rect(g, 16, 14, 4, 3, "X")
    fill_rect(g, 17, 11, 3, 3, "I")
    iso_prism(g, 29, 31, 6, 3, 6, "N", "n", "R")
    fill_rect(g, 27, 23, 5, 4, "O")
    iso_prism(g, 24, 35, 5, 3, 4, "I", "j", "k")
    set_px(g, 24, 31, "C")
    return g


def make_awakening_chamber() -> list[list[str]]:
    g = blank(48, 54)
    fill_diamond(g, 24, 42, 20, 10, "h")
    iso_prism(g, 24, 40, 18, 9, 12, "I", "S", "D")
    add_iso_bricks(g, 24, 40, 18, 9, 12, "m")
    fill_ellipse(g, 24, 22, 12, 10, "k")
    fill_ellipse(g, 24, 22, 10, 8, "z")
    fill_ellipse(g, 22, 20, 7, 6, "a")
    fill_ellipse(g, 21, 18, 4, 3, "A")
    iso_pyramid(g, 24, 14, 4, 2, 9, "C", "c", "x")
    fill_rect(g, 15, 34, 4, 6, "k")
    fill_rect(g, 16, 35, 2, 4, "C")
    fill_rect(g, 29, 34, 4, 6, "k")
    fill_rect(g, 30, 35, 2, 4, "C")
    return g


def make_trap(base_c: str, core_c: str) -> list[list[str]]:
    g = blank(16, 16)
    fill_diamond(g, 8, 10, 6, 3, "h")
    iso_prism(g, 8, 10, 5, 3, 2, base_c, "D", "m")
    fill_diamond(g, 8, 8, 3, 2, core_c)
    set_px(g, 8, 7, "O")
    return g


def make_totem(body_c: str, glow_c: str) -> list[list[str]]:
    g = blank(16, 20)
    fill_diamond(g, 8, 16, 5, 3, "h")
    iso_prism(g, 8, 16, 4, 2, 10, glow_c, body_c, "m")
    iso_pyramid(g, 8, 6, 4, 2, 4, glow_c, body_c, "O")
    fill_rect(g, 7, 9, 2, 4, glow_c)
    return g


def make_heretic() -> list[list[str]]:
    g = blank(16, 20)
    fill_ellipse(g, 8, 17, 4, 2, "h")
    fill_rect(g, 5, 14, 2, 4, "k")
    fill_rect(g, 9, 14, 2, 4, "k")
    fill_rect(g, 4, 8, 8, 7, "k")
    fill_rect(g, 5, 9, 6, 5, "w")
    fill_rect(g, 5, 9, 3, 5, "W")
    fill_rect(g, 5, 3, 6, 6, "k")
    fill_rect(g, 6, 4, 4, 4, "t")
    fill_rect(g, 5, 2, 6, 3, "Y")
    set_px(g, 7, 6, "k")
    set_px(g, 9, 6, "k")
    draw_line(g, 11, 11, 14, 5, "J", 1)
    set_px(g, 12, 11, "Y")
    return g


def make_sharpshooter() -> list[list[str]]:
    g = blank(16, 20)
    fill_ellipse(g, 8, 17, 4, 2, "h")
    fill_rect(g, 5, 14, 2, 4, "k")
    fill_rect(g, 9, 14, 2, 4, "k")
    fill_rect(g, 4, 8, 8, 7, "k")
    fill_rect(g, 5, 9, 6, 5, "e")
    fill_rect(g, 5, 9, 3, 5, "E")
    fill_rect(g, 5, 3, 6, 6, "k")
    fill_rect(g, 6, 4, 4, 4, "t")
    fill_rect(g, 5, 2, 6, 2, "R")
    set_px(g, 7, 6, "k")
    set_px(g, 9, 6, "k")
    draw_line(g, 12, 5, 14, 12, "U", 1)
    draw_line(g, 11, 8, 14, 8, "J", 1)
    return g


def make_crusader() -> list[list[str]]:
    g = blank(18, 22)
    fill_ellipse(g, 9, 19, 6, 3, "h")
    fill_rect(g, 5, 15, 3, 4, "k")
    fill_rect(g, 10, 15, 3, 4, "k")
    fill_rect(g, 4, 7, 10, 9, "k")
    fill_rect(g, 5, 8, 8, 7, "I")
    fill_rect(g, 5, 8, 4, 7, "J")
    fill_rect(g, 8, 8, 2, 7, "Y")
    fill_rect(g, 5, 2, 8, 6, "k")
    fill_rect(g, 6, 3, 6, 4, "J")
    fill_rect(g, 7, 4, 4, 1, "k")
    fill_rect(g, 2, 7, 4, 9, "k")
    fill_rect(g, 3, 8, 2, 7, "Y")
    draw_line(g, 13, 10, 16, 4, "J", 1)
    return g


def make_cavalry() -> list[list[str]]:
    g = blank(20, 22)
    fill_ellipse(g, 10, 19, 7, 3, "h")
    fill_rect(g, 4, 15, 2, 4, "k")
    fill_rect(g, 13, 15, 2, 4, "k")
    fill_rect(g, 3, 9, 13, 7, "k")
    fill_rect(g, 4, 10, 11, 5, "w")
    fill_rect(g, 4, 10, 6, 5, "W")
    fill_rect(g, 13, 6, 4, 6, "k")
    fill_rect(g, 14, 7, 2, 4, "U")
    fill_rect(g, 6, 3, 6, 7, "k")
    fill_rect(g, 7, 4, 4, 5, "I")
    fill_rect(g, 8, 3, 2, 2, "Y")
    draw_line(g, 11, 8, 19, 2, "J", 1)
    return g


def make_brute() -> list[list[str]]:
    g = blank(22, 24)
    fill_ellipse(g, 11, 21, 8, 3, "h")
    fill_rect(g, 5, 16, 4, 5, "k")
    fill_rect(g, 13, 16, 4, 5, "k")
    fill_rect(g, 3, 5, 16, 13, "k")
    fill_rect(g, 4, 6, 14, 11, "j")
    fill_rect(g, 4, 6, 7, 11, "i")
    fill_rect(g, 6, 3, 10, 6, "k")
    fill_rect(g, 7, 4, 8, 4, "a")
    set_px(g, 9, 6, "C")
    set_px(g, 13, 6, "C")
    fill_rect(g, 1, 7, 3, 8, "k")
    fill_rect(g, 2, 8, 1, 6, "J")
    fill_rect(g, 18, 7, 3, 8, "k")
    fill_rect(g, 19, 8, 1, 6, "J")
    return g


def make_gryphon() -> list[list[str]]:
    g = blank(22, 22)
    fill_ellipse(g, 11, 19, 5, 2, "h")
    draw_line(g, 2, 6, 10, 10, "k", 3)
    draw_line(g, 3, 6, 10, 10, "O", 2)
    draw_line(g, 12, 10, 19, 5, "k", 3)
    draw_line(g, 12, 10, 18, 6, "Y", 2)
    fill_rect(g, 7, 5, 8, 10, "k")
    fill_rect(g, 8, 6, 6, 8, "U")
    fill_rect(g, 9, 4, 4, 4, "O")
    fill_rect(g, 10, 5, 2, 2, "N")
    return g


def make_wyrm() -> list[list[str]]:
    g = blank(22, 22)
    fill_ellipse(g, 11, 19, 5, 2, "h")
    draw_line(g, 2, 5, 10, 10, "k", 3)
    draw_line(g, 3, 5, 10, 10, "R", 2)
    draw_line(g, 12, 10, 19, 4, "k", 3)
    draw_line(g, 12, 10, 18, 5, "r", 2)
    fill_rect(g, 7, 4, 8, 12, "k")
    fill_rect(g, 8, 5, 6, 10, "R")
    fill_rect(g, 9, 6, 4, 8, "n")
    set_px(g, 9, 5, "O")
    set_px(g, 12, 5, "O")
    return g


def make_transcendent(body: str, aura: str, accent: str, winged: bool) -> list[list[str]]:
    g = blank(26, 28)
    fill_ellipse(g, 13, 24, 7, 3, "h")
    if winged:
        draw_line(g, 2, 7, 11, 13, "k", 4)
        draw_line(g, 3, 8, 11, 13, aura, 2)
        draw_line(g, 15, 13, 23, 7, "k", 4)
        draw_line(g, 15, 13, 22, 8, accent, 2)
    fill_rect(g, 9, 19, 3, 5, "k")
    fill_rect(g, 14, 19, 3, 5, "k")
    fill_rect(g, 8, 6, 10, 14, "k")
    fill_rect(g, 9, 7, 8, 12, body)
    fill_rect(g, 10, 8, 6, 4, "t")
    fill_rect(g, 9, 3, 8, 4, "k")
    fill_rect(g, 10, 4, 6, 2, accent)
    fill_rect(g, 11, 12, 4, 6, aura)
    set_px(g, 11, 9, "k")
    set_px(g, 14, 9, "k")
    draw_line(g, 18, 14, 22, 6, accent, 2)
    return g


def make_pine_tree() -> list[list[str]]:
    g = blank(24, 34)
    fill_ellipse(g, 12, 29, 7, 3, "h")
    fill_rect(g, 10, 22, 4, 8, "k")
    fill_rect(g, 11, 23, 2, 6, "u")
    iso_pyramid(g, 12, 22, 9, 4, 8, "e", "f", "E")
    iso_pyramid(g, 12, 16, 7, 3, 7, "E", "e", "l")
    iso_pyramid(g, 12, 10, 5, 2, 7, "l", "E", "l")
    return g


def make_meadow_rock() -> list[list[str]]:
    g = blank(16, 16)
    fill_diamond(g, 8, 11, 6, 3, "h")
    iso_prism(g, 8, 11, 5, 3, 4, "L", "S", "D")
    iso_pyramid(g, 8, 7, 4, 2, 3, "L", "S", "L")
    set_px(g, 5, 11, "g")
    set_px(g, 11, 12, "d")
    return g


def main() -> None:
    specs = [
        ("tile.grass", "tile_grass.png", "tile", 16, 16, 1, 1, make_grass_tile()),
        ("tile.stone", "tile_stone.png", "tile", 16, 16, 1, 1, make_stone_tile()),
        ("building.core", "building_core.png", "building", 48, 56, 3, 3, make_core_building()),
        ("building.wall", "building_wall.png", "building", 16, 20, 1, 1, make_wall()),
        ("fx.rubble", "fx_rubble.png", "fx", 16, 16, 1, 1, make_rubble()),
        ("defense.ballista", "defense_ballista.png", "defense", 32, 38, 2, 2, make_ballista()),
        ("defense.sharpshooter_tower", "defense_sharpshooter_tower.png", "defense", 32, 42, 2, 2, make_sharpshooter_tower()),
        ("defense.rocketeers_experiment", "defense_rocketeers_experiment.png", "defense", 48, 52, 3, 3, make_rocketeer_experiment()),
        ("defense.anti_air_artillery", "defense_anti_air_artillery.png", "defense", 48, 52, 3, 3, make_anti_air_artillery()),
        ("defense.mythical_thorns", "defense_mythical_thorns.png", "defense", 32, 38, 2, 2, make_mythical_thorns()),
        ("defense.mystical_elves_watchtower", "defense_mystical_elves_watchtower.png", "defense", 48, 56, 3, 3, make_mystical_watchtower()),
        ("defense.wrathful_orb", "defense_wrathful_orb.png", "defense", 32, 42, 2, 2, make_wrathful_orb()),
        ("offense.training_center", "offense_training_center.png", "offense", 48, 52, 3, 3, make_training_center()),
        ("offense.hub", "offense_hub.png", "offense", 64, 64, 4, 4, make_hub()),
        ("offense.transcendent_shrine", "offense_transcendent_shrine.png", "offense", 48, 54, 3, 3, make_transcendent_shrine()),
        ("offense.totem_forge", "offense_totem_forge.png", "offense", 48, 52, 3, 3, make_totem_forge()),
        ("offense.awakening_chamber", "offense_awakening_chamber.png", "offense", 48, 54, 3, 3, make_awakening_chamber()),
        ("trap.landmines", "trap_landmines.png", "trap", 16, 16, 1, 1, make_trap("j", "R")),
        ("trap.poisonous_vines", "trap_poisonous_vines.png", "trap", 16, 16, 1, 1, make_trap("f", "P")),
        ("trap.cloud", "trap_cloud.png", "trap", 16, 16, 1, 1, make_trap("I", "x")),
        ("trap.angry_cloud", "trap_angry_cloud.png", "trap", 16, 16, 1, 1, make_trap("r", "N")),
        ("unit.heretic", "unit_heretic.png", "unit", 16, 20, 1, 1, make_heretic()),
        ("unit.sharpshooter", "unit_sharpshooter.png", "unit", 16, 20, 1, 1, make_sharpshooter()),
        ("unit.crusader", "unit_crusader.png", "unit", 18, 22, 1, 1, make_crusader()),
        ("unit.cavalry_knights", "unit_cavalry_knights.png", "unit", 20, 22, 1, 1, make_cavalry()),
        ("unit.brutes", "unit_brutes.png", "unit", 22, 24, 1, 1, make_brute()),
        ("unit.gryphon", "unit_gryphon.png", "unit", 22, 22, 1, 1, make_gryphon()),
        ("unit.wyrm", "unit_wyrm.png", "unit", 22, 22, 1, 1, make_wyrm()),
        ("transcendent.krypton", "transcendent_krypton.png", "transcendent", 26, 28, 1, 1, make_transcendent("v", "a", "C", False)),
        ("transcendent.euphenia", "transcendent_euphenia.png", "transcendent", 26, 28, 1, 1, make_transcendent("x", "O", "Y", True)),
        ("transcendent.midas", "transcendent_midas.png", "transcendent", 26, 28, 1, 1, make_transcendent("y", "Y", "O", False)),
        ("transcendent.count_raatid", "transcendent_count_raatid.png", "transcendent", 26, 28, 1, 1, make_transcendent("v", "R", "A", True)),
        ("totem.power", "totem_power.png", "totem", 16, 20, 1, 1, make_totem("n", "N")),
        ("totem.endurance", "totem_endurance.png", "totem", 16, 20, 1, 1, make_totem("e", "P")),
        ("totem.immortality", "totem_immortality.png", "totem", 16, 20, 1, 1, make_totem("y", "O")),
        ("totem.focus", "totem_focus.png", "totem", 16, 20, 1, 1, make_totem("r", "R")),
        ("totem.redemption", "totem_redemption.png", "totem", 16, 20, 1, 1, make_totem("q", "C")),
        ("totem.mist", "totem_mist.png", "totem", 16, 20, 1, 1, make_totem("I", "x")),
        ("env.pine_tree", "env_pine_tree.png", "env", 24, 34, 1, 1, make_pine_tree()),
        ("env.meadow_rock", "env_meadow_rock.png", "env", 16, 16, 1, 1, make_meadow_rock()),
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
        "version": 3,
        "perspective": "2.5d-isometric",
        "baseTilePixels": 16,
        "scaling": "nearest-neighbor",
        "paletteTheme": "earthy-fantasy",
        "sprites": sprites_manifest,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(specs)} 2.5D isometric sprites and {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
