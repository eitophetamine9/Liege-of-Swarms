import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "web" / "assets"
FAVICON_ICO_PATH = ROOT / "web" / "favicon.ico"

PALETTE = {
    ".": (0, 0, 0, 0),
    "k": (22, 19, 17, 255),
    "b": (52, 30, 14, 255),
    "t": (10, 44, 68, 255),
    "o": (134, 92, 20, 255),
    "y": (206, 154, 44, 255),
    "Y": (242, 198, 82, 255),
    "O": (254, 236, 156, 255),
    "s": (34, 36, 41, 255),
    "S": (47, 51, 58, 255),
    "m": (67, 73, 82, 255),
    "M": (94, 102, 112, 255),
    "a": (23, 56, 74, 255),
    "q": (19, 78, 111, 255),
    "c": (34, 148, 181, 255),
    "C": (103, 232, 249, 255),
    "x": (224, 251, 255, 255),
    "F": (28, 36, 25, 255),
    "f": (20, 26, 18, 255),
    "e": (40, 52, 36, 255),
}

CREST_32 = [
    "................................",
    "...............bb...............",
    ".......b......bOYb......b.......",
    "......bOb....bOYYyb....byb......",
    ".......bOYb..bOYyob..byob.......",
    "........bOYYbOYYyyobyyob........",
    "........bOYCYYyxCyyycyob........",
    "........byYYYYyyyyyoooob........",
    ".....bbbbbbbbbbbbbbbbbbbbbb.....",
    "....bOOYYYYYYYYYYYYyyyyyyyyb....",
    "....bOYkkkkkkkkkkkkkkkkkkyob....",
    "....bOYksssssssssssssssskyob....",
    "....bOYksSSSSSSaaSSSSSSmkyob....",
    "....bOYksSSSSSattSSSSSSmkyob....",
    "....bOYksSSSSatxCtSSSSSmkyob....",
    ".....kOYksSSatxCCctSSSmkyok.....",
    ".....kOYksSatxCCCcqtSSmkyok.....",
    ".....kOYksatCxCCcccqtSmkyok.....",
    "......kOYkatCxCCcccqtakyok......",
    "......kOYkatCxCCccqqtakyok......",
    "......kOYkatCCCCccqqtakyok......",
    ".......kOYkatCCCcqqtakyok.......",
    ".......kOYksatCCqqtSmkyok.......",
    "........kOYksatCqtSmkyok........",
    "........kOYkssattSSmkyok........",
    ".........kOYkssaaSmkyok.........",
    "..........kOYksSSmkyok..........",
    "...........kOYkkkkyok...........",
    "............kOYkkyok............",
    ".............kOYyok.............",
    "..............kyok..............",
    "...............kk...............",
]

FAVICON_16 = [
    ".......bb.......",
    "..bb..bOYb..bb..",
    "..bOb.bOYb.byb..",
    "...bOYYxCyyob...",
    "..bbbbbbbbbbbb..",
    ".bOOYYYYyyyyoob.",
    ".bOsssSttSssmyb.",
    ".bOssStxCtSsmyb.",
    ".kYsStxCCctSmyk.",
    "..kYStxCCqtSyk..",
    "..kYsStCqtSmyk..",
    "...kYsSttSmok...",
    "....kYsSSmok....",
    ".....kYyook.....",
    "......kyok......",
    ".......kk.......",
]


def validate_grid(grid: list[str], expected_w: int, expected_h: int) -> None:
    if len(grid) != expected_h:
        raise ValueError(f"Expected height {expected_h}, got {len(grid)}")
    for idx, row in enumerate(grid):
        if len(row) != expected_w:
            raise ValueError(f"Row {idx} expected width {expected_w}, got {len(row)}")
        for x, ch in enumerate(row):
            if ch not in PALETTE:
                raise ValueError(f"Unknown palette symbol {ch!r} at row {idx}")
            r, g, b, a = PALETTE[ch]
            if a not in (0, 255):
                raise ValueError(f"Non-binary alpha {a} for symbol {ch!r}")
            if a == 255 and (r, g, b) in ((0, 0, 0), (255, 255, 255)):
                raise ValueError(f"Disallowed pure black/white for symbol {ch!r}")
            mirror_ch = row[expected_w - 1 - x]
            if (ch == ".") != (mirror_ch == "."):
                raise ValueError(f"Asymmetric silhouette at row {idx}, col {x}")


def grid_to_rgba(grid: list[str]) -> list[list[tuple[int, int, int, int]]]:
    return [[PALETTE[ch] for ch in row] for row in grid]


def scale_nearest(
    rows: list[list[tuple[int, int, int, int]]],
    factor: int,
) -> list[list[tuple[int, int, int, int]]]:
    scaled: list[list[tuple[int, int, int, int]]] = []
    for row in rows:
        wide: list[tuple[int, int, int, int]] = []
        for px in row:
            wide.extend([px] * factor)
        for _ in range(factor):
            scaled.append(list(wide))
    return scaled


def build_apple_touch_grid(crest_32: list[str]) -> list[str]:
    size = 36
    grid = [["F" for _ in range(size)] for _ in range(size)]
    corners = {
        (0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (0, 2),
        (33, 0), (34, 0), (35, 0), (34, 1), (35, 1), (35, 2),
        (0, 33), (0, 34), (1, 34), (0, 35), (1, 35), (2, 35),
        (35, 33), (34, 34), (35, 34), (33, 35), (34, 35), (35, 35),
    }
    for x, y in corners:
        grid[y][x] = "."
    for y in range(size):
        for x in range(size):
            if grid[y][x] == ".":
                continue
            is_top_or_left = (
                y == 0
                or x == 0
                or (y > 0 and grid[y - 1][x] == ".")
                or (x > 0 and grid[y][x - 1] == ".")
            )
            is_bot_or_right = (
                y == size - 1
                or x == size - 1
                or (y < size - 1 and grid[y + 1][x] == ".")
                or (x < size - 1 and grid[y][x + 1] == ".")
            )
            if is_top_or_left and not is_bot_or_right:
                grid[y][x] = "e"
            elif is_bot_or_right:
                grid[y][x] = "f"
    for y, row in enumerate(crest_32):
        for x, ch in enumerate(row):
            if ch != ".":
                grid[y + 2][x + 2] = ch
    return ["".join(r) for r in grid]


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    body = chunk_type + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)


def encode_png(rows: list[list[tuple[int, int, int, int]]]) -> bytes:
    height = len(rows)
    width = len(rows[0])
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    compressed = zlib.compress(bytes(raw), 9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", compressed)
        + png_chunk(b"IEND", b"")
    )


def encode_ico(frames: list[tuple[int, int, bytes]]) -> bytes:
    header = struct.pack("<HHH", 0, 1, len(frames))
    entries = bytearray()
    payload = bytearray()
    offset = 6 + 16 * len(frames)
    for w, h, png_bytes in frames:
        wb = 0 if w >= 256 else w
        hb = 0 if h >= 256 else h
        entries.extend(struct.pack("<BBBBHHII", wb, hb, 0, 0, 1, 32, len(png_bytes), offset))
        payload.extend(png_bytes)
        offset += len(png_bytes)
    return header + bytes(entries) + bytes(payload)


def main() -> None:
    validate_grid(CREST_32, 32, 32)
    validate_grid(FAVICON_16, 16, 16)

    rgba_16 = grid_to_rgba(FAVICON_16)
    rgba_32 = grid_to_rgba(CREST_32)
    rgba_128 = scale_nearest(rgba_32, 4)

    apple_grid_36 = build_apple_touch_grid(CREST_32)
    validate_grid(apple_grid_36, 36, 36)
    rgba_180 = scale_nearest(grid_to_rgba(apple_grid_36), 5)

    def build_padded_square_icon(size: int, scale: int) -> list[list[tuple[int, int, int, int]]]:
        bg = (28, 36, 25, 255)
        canvas = [[bg for _ in range(size)] for _ in range(size)]
        scaled = scale_nearest(rgba_32, scale)
        sh = len(scaled)
        sw = len(scaled[0])
        ox = (size - sw) // 2
        oy = (size - sh) // 2
        for y in range(sh):
            for x in range(sw):
                px = scaled[y][x]
                if px[3] > 0:
                    canvas[oy + y][ox + x] = px
        return canvas

    rgba_192 = build_padded_square_icon(192, 4)
    rgba_512 = build_padded_square_icon(512, 11)

    png_16 = encode_png(rgba_16)
    png_32 = encode_png(rgba_32)
    png_128 = encode_png(rgba_128)
    png_180 = encode_png(rgba_180)
    png_192 = encode_png(rgba_192)
    png_512 = encode_png(rgba_512)
    ico_bytes = encode_ico([(16, 16, png_16), (32, 32, png_32)])

    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    outputs = [
        (ASSETS_DIR / "favicon-16x16.png", png_16, "16x16"),
        (ASSETS_DIR / "favicon-32x32.png", png_32, "32x32"),
        (ASSETS_DIR / "logo.png", png_128, "128x128"),
        (ASSETS_DIR / "apple-touch-icon.png", png_180, "180x180"),
        (ASSETS_DIR / "icon-192x192.png", png_192, "192x192"),
        (ASSETS_DIR / "icon-512x512.png", png_512, "512x512"),
        (FAVICON_ICO_PATH, ico_bytes, "16x16+32x32"),
    ]
    for path, data, dims in outputs:
        path.write_bytes(data)
        print(f"{path.relative_to(ROOT)} ({dims}): {len(data)} bytes")


if __name__ == "__main__":
    main()
