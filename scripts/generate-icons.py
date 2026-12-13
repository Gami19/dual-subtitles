#!/usr/bin/env python3
"""Draw the dual-subtitle mark as PNG icons. Uses only the Python standard library."""

import struct
import zlib
from pathlib import Path


def in_round_rect(px: float, py: float, x0: float, y0: float, x1: float, y1: float, radius: float) -> bool:
    if px < x0 or px > x1 or py < y0 or py > y1:
        return False
    if x0 + radius <= px <= x1 - radius or y0 + radius <= py <= y1 - radius:
        return True
    cx = x0 + radius if px < x0 + radius else x1 - radius
    cy = y0 + radius if py < y0 + radius else y1 - radius
    return (px - cx) ** 2 + (py - cy) ** 2 <= radius**2


def pixel(x: int, y: int, size: int) -> bytes:
    px = (x + 0.5) / size
    py = (y + 0.5) / size
    if not in_round_rect(px, py, 0.04, 0.04, 0.96, 0.96, 0.2):
        return bytes((0, 0, 0, 0))
    if in_round_rect(px, py, 0.16, 0.28, 0.84, 0.44, 0.08):
        return bytes((244, 241, 234, 255))
    if in_round_rect(px, py, 0.16, 0.56, 0.68, 0.72, 0.08):
        return bytes((143, 208, 192, 255))
    return bytes((28, 35, 48, 255))


def write_png(path: Path, size: int) -> None:
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            raw.extend(pixel(x, y, size))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def main() -> None:
    out = Path(__file__).resolve().parents[1] / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        write_png(out / f"icon{size}.png", size)


if __name__ == "__main__":
    main()
