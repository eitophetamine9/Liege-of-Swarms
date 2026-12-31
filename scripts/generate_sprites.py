import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "web" / "assets" / "sprites"
MANIFEST_PATH = ROOT / "web" / "assets" / "manifest.json"

PALETTE = {
    ".": (0, 0, 0, 0),
    "k": (27, 25, 23, 255),
    "h": (20, 18, 16, 110),
    "g": (79, 109, 58, 255),
    "G": (94, 127, 68, 255),
    "d": (63, 90, 45, 255),
    "l": (113, 147, 82, 255),
    "p": (125, 116, 99, 255),
    "s": (109, 104, 96, 255),
    "S": (135, 128, 117, 255),
    "D": (83, 79, 73, 255),
    "L": (161, 153, 140, 255),
    "m": (58, 54, 49, 255),
    "w": (110, 71, 43, 255),
    "W": (139, 90, 54, 255),
    "u": (79, 50, 30, 255),
    "U": (166, 113, 70, 255),
    "i": (88, 99, 109, 255),
    "I": (126, 139, 151, 255),
    "j": (58, 65, 73, 255),
    "J": (178, 190, 201, 255),
    "y": (200, 150, 46, 255),
    "Y": (232, 188, 76, 255),
    "o": (138, 97, 24, 255),
    "O": (247, 223, 134, 255),
    "c": (58, 184, 196, 255),
    "C": (123, 230, 237, 255),
    "q": (31, 124, 138, 255),
    "r": (140, 45, 45, 255),
    "R": (180, 62, 62, 255),
    "v": (92, 28, 28, 255),
    "e": (45, 94, 62, 255),
    "E": (62, 125, 82, 255),
    "f": (29, 63, 41, 255),
    "b": (196, 154, 82, 255),
    "t": (214, 174, 132, 255),
    "a": (138, 68, 173, 255),
    "A": (184, 112, 224, 255),
    "z": (82, 34, 112, 255),
    "n": (217, 108, 44, 255),
    "N": (245, 162, 66, 255),
    "x": (235, 240, 245, 255),
    "X": (195, 206, 218, 255),
    "P": (110, 196, 78, 255),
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


def fill_rect(grid: list[list[str]], x: int, y: int, w: int, h: int, ch: str) -> None:
    gh = len(grid)
    gw = len(grid[0])
    for yy in range(max(0, y), min(gh, y + h)):
        for xx in range(max(0, x), min(gw, x + w)):
            grid[yy][xx] = ch


def stroke_rect(grid: list[list[str]], x: int, y: int, w: int, h: int, ch: str) -> None:
    fill_rect(grid, x, y, w, 1, ch)
    fill_rect(grid, x, y + h - 1, w, 1, ch)
    fill_rect(grid, x, y, 1, h, ch)
    fill_rect(grid, x + w - 1, y, 1, h, ch)


def set_px(grid: list[list[str]], x: int, y: int, ch: str) -> None:
    if 0 <= y < len(grid) and 0 <= x < len(grid[0]):
        grid[y][x] = ch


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
    g = blank(16, 16)
    fill_rect(g, 1, 13, 14, 2, "h")
    fill_rect(g, 1, 2, 14, 12, "k")
    fill_rect(g, 2, 3, 12, 10, "D")
    fill_rect(g, 2, 3, 12, 4, "L")
    fill_rect(g, 3, 4, 10, 2, "S")
    fill_rect(g, 2, 7, 12, 1, "m")
    fill_rect(g, 6, 3, 1, 4, "m")
    fill_rect(g, 10, 3, 1, 4, "m")
    fill_rect(g, 4, 8, 1, 5, "m")
    fill_rect(g, 11, 8, 1, 5, "m")
    set_px(g, 2, 2, "L")
    set_px(g, 7, 2, "L")
    set_px(g, 12, 2, "L")
    return g


def make_rubble() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 2, 10, 12, 4, "h")
    fill_rect(g, 3, 8, 5, 4, "k")
    fill_rect(g, 4, 9, 3, 2, "s")
    fill_rect(g, 8, 6, 6, 5, "k")
    fill_rect(g, 9, 7, 4, 3, "D")
    fill_rect(g, 5, 4, 4, 4, "k")
    fill_rect(g, 6, 5, 2, 2, "L")
    set_px(g, 10, 8, "w")
    set_px(g, 4, 11, "m")
    return g


def make_core_building() -> list[list[str]]:
    g = blank(48, 48)
    fill_rect(g, 5, 41, 38, 5, "h")
    fill_rect(g, 4, 8, 40, 35, "k")
    fill_rect(g, 5, 9, 38, 33, "D")
    fill_rect(g, 6, 10, 36, 30, "s")
    fill_rect(g, 7, 11, 34, 27, "S")
    for yy in range(12, 38, 4):
        fill_rect(g, 7, yy, 34, 1, "m")
    for xx in range(11, 38, 6):
        fill_rect(g, xx, 11, 1, 27, "m")

    fill_rect(g, 11, 13, 26, 22, "k")
    fill_rect(g, 12, 14, 24, 20, "u")
    fill_rect(g, 13, 15, 22, 18, "w")
    fill_rect(g, 14, 16, 20, 16, "W")
    stroke_rect(g, 13, 15, 22, 18, "y")
    stroke_rect(g, 14, 16, 20, 16, "Y")

    fill_rect(g, 18, 19, 12, 10, "k")
    fill_rect(g, 19, 20, 10, 8, "q")
    fill_rect(g, 20, 21, 8, 6, "c")
    fill_rect(g, 22, 22, 4, 4, "C")
    set_px(g, 23, 23, "O")
    set_px(g, 24, 23, "O")

    for cx, cy in ((3, 5), (35, 5), (3, 33), (35, 33)):
        fill_rect(g, cx, cy, 10, 10, "k")
        fill_rect(g, cx + 1, cy + 1, 8, 8, "s")
        fill_rect(g, cx + 2, cy + 2, 6, 6, "L")
        fill_rect(g, cx + 3, cy + 3, 4, 4, "o")
        fill_rect(g, cx + 4, cy + 4, 2, 2, "Y")
        for mx in (cx + 1, cx + 4, cx + 7):
            set_px(g, mx, cy, "L")
            set_px(g, mx, cy + 9, "D")

    fill_rect(g, 19, 36, 10, 7, "k")
    fill_rect(g, 20, 37, 8, 6, "u")
    fill_rect(g, 21, 38, 6, 5, "w")
    fill_rect(g, 23, 38, 2, 5, "k")
    fill_rect(g, 19, 36, 10, 1, "Y")
    return g


def make_ballista() -> list[list[str]]:
    g = blank(32, 32)
    fill_rect(g, 4, 26, 24, 4, "h")
    fill_rect(g, 5, 7, 22, 20, "k")
    fill_rect(g, 6, 8, 20, 18, "D")
    fill_rect(g, 7, 9, 18, 16, "s")
    fill_rect(g, 8, 10, 16, 14, "S")
    stroke_rect(g, 8, 10, 16, 14, "L")
    fill_rect(g, 13, 9, 6, 16, "k")
    fill_rect(g, 14, 10, 4, 14, "u")
    fill_rect(g, 15, 10, 2, 14, "W")
    fill_rect(g, 5, 11, 22, 4, "k")
    fill_rect(g, 6, 12, 20, 2, "w")
    fill_rect(g, 7, 12, 18, 1, "U")
    fill_rect(g, 5, 11, 3, 4, "i")
    fill_rect(g, 24, 11, 3, 4, "i")
    set_px(g, 6, 12, "J")
    set_px(g, 25, 12, "J")
    for i in range(6):
        set_px(g, 7 + i, 15 + i // 2, "L")
        set_px(g, 24 - i, 15 + i // 2, "L")
    fill_rect(g, 15, 4, 2, 15, "k")
    fill_rect(g, 15, 5, 2, 12, "I")
    fill_rect(g, 14, 4, 4, 3, "J")
    set_px(g, 15, 3, "J")
    set_px(g, 16, 3, "J")
    fill_rect(g, 14, 18, 4, 2, "Y")
    return g


def make_sharpshooter_tower() -> list[list[str]]:
    g = blank(32, 32)
    fill_rect(g, 5, 26, 22, 4, "h")
    fill_rect(g, 6, 16, 20, 12, "k")
    fill_rect(g, 7, 17, 18, 10, "D")
    fill_rect(g, 8, 18, 16, 8, "s")
    fill_rect(g, 8, 21, 16, 1, "m")
    fill_rect(g, 8, 6, 16, 14, "k")
    fill_rect(g, 9, 7, 14, 12, "u")
    fill_rect(g, 10, 8, 12, 10, "w")
    fill_rect(g, 11, 9, 10, 8, "W")
    for px in (9, 13, 17, 21):
        fill_rect(g, px, 5, 2, 3, "k")
        set_px(g, px, 6, "U")
        set_px(g, px + 1, 6, "w")
    fill_rect(g, 13, 10, 6, 6, "f")
    fill_rect(g, 14, 11, 4, 4, "E")
    fill_rect(g, 15, 10, 2, 2, "t")
    fill_rect(g, 19, 10, 2, 6, "b")
    fill_rect(g, 23, 3, 1, 8, "k")
    fill_rect(g, 24, 3, 4, 3, "R")
    fill_rect(g, 25, 4, 3, 1, "Y")
    return g


def make_rocketeer_experiment() -> list[list[str]]:
    g = blank(48, 48)
    fill_rect(g, 6, 40, 36, 5, "h")
    fill_rect(g, 6, 10, 36, 32, "k")
    fill_rect(g, 7, 11, 34, 30, "D")
    fill_rect(g, 9, 13, 30, 26, "s")
    stroke_rect(g, 9, 13, 30, 26, "L")
    fill_rect(g, 14, 14, 20, 20, "k")
    fill_rect(g, 15, 15, 18, 18, "j")
    fill_rect(g, 17, 17, 14, 14, "i")
    fill_rect(g, 19, 19, 10, 10, "k")
    fill_rect(g, 20, 20, 8, 8, "n")
    fill_rect(g, 22, 22, 4, 4, "N")
    fill_rect(g, 12, 22, 4, 6, "Y")
    fill_rect(g, 32, 22, 4, 6, "Y")
    return g


def make_anti_air_artillery() -> list[list[str]]:
    g = blank(48, 48)
    fill_rect(g, 6, 40, 36, 5, "h")
    fill_rect(g, 7, 12, 34, 30, "k")
    fill_rect(g, 8, 13, 32, 28, "u")
    fill_rect(g, 10, 15, 28, 24, "w")
    stroke_rect(g, 10, 15, 28, 24, "U")
    for rx in (13, 21, 29):
        fill_rect(g, rx, 7, 6, 26, "k")
        fill_rect(g, rx + 1, 8, 4, 24, "r")
        fill_rect(g, rx + 1, 8, 4, 5, "Y")
        fill_rect(g, rx + 2, 14, 2, 12, "R")
        fill_rect(g, rx + 1, 29, 4, 3, "I")
    return g


def make_mythical_thorns() -> list[list[str]]:
    g = blank(32, 32)
    fill_rect(g, 4, 26, 24, 4, "h")
    fill_rect(g, 5, 6, 22, 21, "k")
    fill_rect(g, 6, 7, 20, 19, "z")
    fill_rect(g, 8, 9, 16, 15, "f")
    stroke_rect(g, 7, 8, 18, 17, "a")
    for sx, sy in ((8, 8), (15, 6), (22, 8), (8, 18), (15, 14), (22, 18)):
        fill_rect(g, sx, sy, 3, 6, "k")
        fill_rect(g, sx + 1, sy, 1, 5, "C")
        set_px(g, sx + 1, sy, "O")
    fill_rect(g, 13, 13, 6, 6, "A")
    fill_rect(g, 14, 14, 4, 4, "C")
    return g


def make_mystical_watchtower() -> list[list[str]]:
    g = blank(48, 48)
    fill_rect(g, 6, 40, 36, 5, "h")
    fill_rect(g, 8, 10, 32, 32, "k")
    fill_rect(g, 9, 11, 30, 30, "D")
    fill_rect(g, 11, 13, 26, 26, "S")
    stroke_rect(g, 11, 13, 26, 26, "a")
    fill_rect(g, 14, 15, 20, 20, "k")
    fill_rect(g, 15, 16, 18, 18, "z")
    fill_rect(g, 17, 18, 14, 14, "a")
    fill_rect(g, 12, 20, 24, 4, "Y")
    fill_rect(g, 22, 6, 4, 24, "k")
    fill_rect(g, 23, 7, 2, 22, "C")
    fill_rect(g, 21, 5, 6, 4, "A")
    return g


def make_wrathful_orb() -> list[list[str]]:
    g = blank(32, 32)
    fill_rect(g, 5, 26, 22, 4, "h")
    fill_rect(g, 6, 12, 20, 15, "k")
    fill_rect(g, 7, 13, 18, 13, "j")
    fill_rect(g, 9, 15, 14, 9, "z")
    stroke_rect(g, 8, 14, 16, 11, "y")
    fill_rect(g, 10, 4, 12, 12, "k")
    fill_rect(g, 11, 5, 10, 10, "r")
    fill_rect(g, 12, 6, 8, 8, "n")
    fill_rect(g, 13, 7, 6, 6, "N")
    fill_rect(g, 14, 8, 4, 4, "O")
    set_px(g, 15, 9, "x")
    return g


def make_offense_building(accent: str, core_c: str, w: int, h: int) -> list[list[str]]:
    g = blank(w, h)
    fill_rect(g, 4, h - 6, w - 8, 4, "h")
    fill_rect(g, 4, 6, w - 8, h - 10, "k")
    fill_rect(g, 5, 7, w - 10, h - 12, "u")
    fill_rect(g, 7, 9, w - 14, h - 16, "w")
    stroke_rect(g, 7, 9, w - 14, h - 16, accent)
    cx = w // 2 - 5
    cy = h // 2 - 5
    fill_rect(g, cx, cy, 10, 10, "k")
    fill_rect(g, cx + 1, cy + 1, 8, 8, core_c)
    fill_rect(g, cx + 3, cy + 3, 4, 4, "O")
    return g


def make_trap(main_c: str, hi_c: str) -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 3, 12, 10, 2, "h")
    fill_rect(g, 3, 3, 10, 10, "k")
    fill_rect(g, 4, 4, 8, 8, main_c)
    fill_rect(g, 6, 6, 4, 4, hi_c)
    set_px(g, 4, 4, "k")
    set_px(g, 11, 4, "k")
    set_px(g, 4, 11, "k")
    set_px(g, 11, 11, "k")
    return g


def make_totem(main_c: str, hi_c: str) -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 4, 13, 8, 2, "h")
    fill_rect(g, 4, 2, 8, 12, "k")
    fill_rect(g, 5, 3, 6, 10, "u")
    fill_rect(g, 6, 4, 4, 8, main_c)
    fill_rect(g, 7, 5, 2, 4, hi_c)
    fill_rect(g, 3, 5, 10, 2, "y")
    return g


def make_heretic() -> list[list[str]]:
    rows = [
        "................",
        "......kkkk......",
        ".....kvRRvk.....",
        "....kvRRRRvk....",
        "....kvtOtvrk....",
        "....kvrrrrvk....",
        "...kvrRRRRrvk...",
        "..kvrRrrRrrrvk..",
        "..kvrRrrrrRrvk..",
        "..kkvrrrrrrvkk..",
        "...kijrRRrvkJk..",
        "...kJjvrrvkJIk..",
        "....kJkkkkJik...",
        "....hkk..kkh....",
        "....hhhhhhhh....",
        "................",
    ]
    return [list(r) for r in rows]


def make_sharpshooter() -> list[list[str]]:
    rows = [
        "................",
        "......kkkk......",
        ".....kfEEfk.....",
        "....kfEEEEfk....",
        "....kftttfek....",
        "....kfeeeefk....",
        "...kfeEEEEefk...",
        "..kbkeEeeEeek...",
        "..kbkfeeeeefk...",
        "..kbkfEEEEefk...",
        "...bkfeeeefkk...",
        "...kbfeeeeJIk...",
        "....kkkkkkik....",
        "....hkk..kkh....",
        "....hhhhhhhh....",
        "................",
    ]
    return [list(r) for r in rows]


def make_crusader() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 4, 13, 8, 2, "h")
    fill_rect(g, 4, 2, 8, 12, "k")
    fill_rect(g, 5, 3, 6, 4, "J")
    fill_rect(g, 6, 4, 4, 1, "k")
    fill_rect(g, 5, 7, 6, 6, "I")
    fill_rect(g, 7, 7, 2, 6, "Y")
    fill_rect(g, 2, 6, 3, 7, "k")
    fill_rect(g, 3, 7, 1, 5, "Y")
    fill_rect(g, 11, 5, 3, 6, "k")
    fill_rect(g, 12, 6, 1, 4, "J")
    return g


def make_cavalry() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 2, 13, 12, 2, "h")
    fill_rect(g, 3, 6, 10, 7, "k")
    fill_rect(g, 4, 7, 8, 5, "W")
    fill_rect(g, 5, 2, 6, 6, "k")
    fill_rect(g, 6, 3, 4, 4, "I")
    fill_rect(g, 7, 3, 2, 2, "Y")
    fill_rect(g, 12, 2, 2, 9, "J")
    return g


def make_brute() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 2, 13, 12, 2, "h")
    fill_rect(g, 2, 2, 12, 12, "k")
    fill_rect(g, 3, 3, 10, 10, "j")
    fill_rect(g, 4, 4, 8, 8, "i")
    fill_rect(g, 5, 4, 6, 3, "a")
    fill_rect(g, 6, 5, 1, 1, "C")
    fill_rect(g, 9, 5, 1, 1, "C")
    fill_rect(g, 1, 6, 2, 5, "J")
    fill_rect(g, 13, 6, 2, 5, "J")
    return g


def make_gryphon() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 4, 13, 8, 2, "h")
    fill_rect(g, 1, 4, 14, 5, "k")
    fill_rect(g, 2, 5, 12, 3, "O")
    fill_rect(g, 5, 2, 6, 10, "k")
    fill_rect(g, 6, 3, 4, 8, "U")
    fill_rect(g, 7, 3, 2, 2, "Y")
    set_px(g, 7, 2, "N")
    return g


def make_wyrm() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 4, 13, 8, 2, "h")
    fill_rect(g, 1, 4, 14, 6, "k")
    fill_rect(g, 2, 5, 12, 4, "r")
    fill_rect(g, 5, 2, 6, 11, "k")
    fill_rect(g, 6, 3, 4, 9, "R")
    fill_rect(g, 7, 4, 2, 6, "n")
    set_px(g, 7, 3, "O")
    set_px(g, 8, 3, "O")
    return g


def make_transcendent(body: str, aura: str, accent: str, winged: bool) -> list[list[str]]:
    g = blank(24, 24)
    fill_rect(g, 6, 20, 12, 3, "h")
    if winged:
        fill_rect(g, 1, 6, 22, 8, "k")
        fill_rect(g, 2, 7, 20, 6, aura)
        fill_rect(g, 3, 8, 18, 4, accent)
    fill_rect(g, 7, 3, 10, 17, "k")
    fill_rect(g, 8, 4, 8, 15, body)
    fill_rect(g, 9, 5, 6, 4, "t")
    fill_rect(g, 8, 2, 8, 3, accent)
    fill_rect(g, 10, 10, 4, 6, aura)
    set_px(g, 10, 6, "k")
    set_px(g, 13, 6, "k")
    return g


def make_pine_tree() -> list[list[str]]:
    g = blank(24, 32)
    fill_rect(g, 6, 26, 12, 4, "h")
    fill_rect(g, 10, 21, 4, 8, "k")
    fill_rect(g, 11, 22, 2, 6, "u")
    fill_rect(g, 4, 16, 16, 7, "k")
    fill_rect(g, 5, 17, 14, 5, "f")
    fill_rect(g, 6, 17, 12, 3, "e")
    fill_rect(g, 6, 10, 12, 7, "k")
    fill_rect(g, 7, 11, 10, 5, "e")
    fill_rect(g, 8, 11, 8, 3, "E")
    fill_rect(g, 8, 4, 8, 7, "k")
    fill_rect(g, 9, 5, 6, 5, "E")
    fill_rect(g, 10, 5, 4, 3, "l")
    fill_rect(g, 11, 2, 2, 3, "k")
    set_px(g, 11, 3, "l")
    return g


def make_meadow_rock() -> list[list[str]]:
    g = blank(16, 16)
    fill_rect(g, 3, 11, 10, 3, "h")
    fill_rect(g, 3, 5, 10, 7, "k")
    fill_rect(g, 4, 6, 8, 5, "D")
    fill_rect(g, 5, 6, 6, 3, "S")
    fill_rect(g, 6, 6, 3, 2, "L")
    set_px(g, 5, 9, "d")
    set_px(g, 6, 10, "g")
    return g


def main() -> None:
    specs = [
        ("tile.grass", "tile_grass.png", "tile", 16, 16, 1, 1, make_grass_tile()),
        ("tile.stone", "tile_stone.png", "tile", 16, 16, 1, 1, make_stone_tile()),
        ("building.core", "building_core.png", "building", 48, 48, 3, 3, make_core_building()),
        ("building.wall", "building_wall.png", "building", 16, 16, 1, 1, make_wall()),
        ("fx.rubble", "fx_rubble.png", "fx", 16, 16, 1, 1, make_rubble()),
        ("defense.ballista", "defense_ballista.png", "defense", 32, 32, 2, 2, make_ballista()),
        ("defense.sharpshooter_tower", "defense_sharpshooter_tower.png", "defense", 32, 32, 2, 2, make_sharpshooter_tower()),
        ("defense.rocketeers_experiment", "defense_rocketeers_experiment.png", "defense", 48, 48, 3, 3, make_rocketeer_experiment()),
        ("defense.anti_air_artillery", "defense_anti_air_artillery.png", "defense", 48, 48, 3, 3, make_anti_air_artillery()),
        ("defense.mythical_thorns", "defense_mythical_thorns.png", "defense", 32, 32, 2, 2, make_mythical_thorns()),
        ("defense.mystical_elves_watchtower", "defense_mystical_elves_watchtower.png", "defense", 48, 48, 3, 3, make_mystical_watchtower()),
        ("defense.wrathful_orb", "defense_wrathful_orb.png", "defense", 32, 32, 2, 2, make_wrathful_orb()),
        ("offense.training_center", "offense_training_center.png", "offense", 48, 48, 3, 3, make_offense_building("R", "r", 48, 48)),
        ("offense.hub", "offense_hub.png", "offense", 64, 64, 4, 4, make_offense_building("Y", "E", 64, 64)),
        ("offense.transcendent_shrine", "offense_transcendent_shrine.png", "offense", 48, 48, 3, 3, make_offense_building("A", "C", 48, 48)),
        ("offense.totem_forge", "offense_totem_forge.png", "offense", 48, 48, 3, 3, make_offense_building("N", "c", 48, 48)),
        ("offense.awakening_chamber", "offense_awakening_chamber.png", "offense", 48, 48, 3, 3, make_offense_building("C", "A", 48, 48)),
        ("trap.landmines", "trap_landmines.png", "trap", 16, 16, 1, 1, make_trap("j", "R")),
        ("trap.poisonous_vines", "trap_poisonous_vines.png", "trap", 16, 16, 1, 1, make_trap("f", "P")),
        ("trap.cloud", "trap_cloud.png", "trap", 16, 16, 1, 1, make_trap("I", "x")),
        ("trap.angry_cloud", "trap_angry_cloud.png", "trap", 16, 16, 1, 1, make_trap("r", "N")),
        ("unit.heretic", "unit_heretic.png", "unit", 16, 16, 1, 1, make_heretic()),
        ("unit.sharpshooter", "unit_sharpshooter.png", "unit", 16, 16, 1, 1, make_sharpshooter()),
        ("unit.crusader", "unit_crusader.png", "unit", 16, 16, 1, 1, make_crusader()),
        ("unit.cavalry_knights", "unit_cavalry_knights.png", "unit", 16, 16, 1, 1, make_cavalry()),
        ("unit.brutes", "unit_brutes.png", "unit", 16, 16, 1, 1, make_brute()),
        ("unit.gryphon", "unit_gryphon.png", "unit", 16, 16, 1, 1, make_gryphon()),
        ("unit.wyrm", "unit_wyrm.png", "unit", 16, 16, 1, 1, make_wyrm()),
        ("transcendent.krypton", "transcendent_krypton.png", "transcendent", 24, 24, 1, 1, make_transcendent("v", "a", "C", False)),
        ("transcendent.euphenia", "transcendent_euphenia.png", "transcendent", 24, 24, 1, 1, make_transcendent("x", "O", "Y", True)),
        ("transcendent.midas", "transcendent_midas.png", "transcendent", 24, 24, 1, 1, make_transcendent("y", "Y", "O", False)),
        ("transcendent.count_raatid", "transcendent_count_raatid.png", "transcendent", 24, 24, 1, 1, make_transcendent("v", "R", "A", True)),
        ("totem.power", "totem_power.png", "totem", 16, 16, 1, 1, make_totem("n", "N")),
        ("totem.endurance", "totem_endurance.png", "totem", 16, 16, 1, 1, make_totem("e", "P")),
        ("totem.immortality", "totem_immortality.png", "totem", 16, 16, 1, 1, make_totem("y", "O")),
        ("totem.focus", "totem_focus.png", "totem", 16, 16, 1, 1, make_totem("r", "R")),
        ("totem.redemption", "totem_redemption.png", "totem", 16, 16, 1, 1, make_totem("q", "C")),
        ("totem.mist", "totem_mist.png", "totem", 16, 16, 1, 1, make_totem("I", "x")),
        ("env.pine_tree", "env_pine_tree.png", "env", 24, 32, 1, 1, make_pine_tree()),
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
        "version": 2,
        "baseTilePixels": 16,
        "scaling": "nearest-neighbor",
        "paletteTheme": "earthy-fantasy",
        "sprites": sprites_manifest,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(specs)} sprites and {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
