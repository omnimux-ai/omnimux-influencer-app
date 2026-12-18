#!/usr/bin/env python3
"""
Female styling props catalog validator, grid prompt builder, and automated
grid-image slicer / centering / border-overflow QA tool.

Uses Python 3 standard library + Pillow (`PIL`) only (no numpy/opencv).
"""

from __future__ import annotations

import argparse
import json
import math
import re
import statistics
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

DEFAULT_CATALOG_PATH = Path(__file__).resolve().parent / "female-props-catalog.json"

ALLOWED_SCENARIOS = frozenset(
    {
        "live_warmup",
        "post_cover",
        "editorial_mood",
        "ootd_fashion",
        "studio_portrait",
        "talent_live",
    }
)
ALLOWED_INTERACTION_TYPES = frozenset({"handheld", "seated", "tabletop", "floor_set"})
ALLOWED_FRAMING_MODES = frozenset({"closeup", "half_body", "full_body"})
ALLOWED_RECOMMENDED_MODES = frozenset({"prompt", "prompt_or_ref", "reference"})

FORBIDDEN_BRAND_PATTERNS = (
    re.compile(r"\bstarbucks\b", re.IGNORECASE),
    re.compile(r"\bchanel\b", re.IGNORECASE),
    re.compile(r"\bdior\b", re.IGNORECASE),
    re.compile(r"\bhermes\b", re.IGNORECASE),
    re.compile(r"\blouis\s+vuitton\b", re.IGNORECASE),
    re.compile(r"\bleica\b", re.IGNORECASE),
    re.compile(r"\bsony\b", re.IGNORECASE),
    re.compile(r"\bcanon\b", re.IGNORECASE),
    re.compile(r"\bfujifilm\b", re.IGNORECASE),
    re.compile(r"\bpolaroid\b", re.IGNORECASE),
    re.compile(r"\binstax\b", re.IGNORECASE),
    re.compile(r"\bmarshall\b", re.IGNORECASE),
    re.compile(r"\biphone\b", re.IGNORECASE),
    re.compile(r"\bikea\b", re.IGNORECASE),
    re.compile(r"\bjeanneret\b", re.IGNORECASE),
    re.compile(r"\bbauhaus\b", re.IGNORECASE),
    re.compile(r"\bkodak\b", re.IGNORECASE),
)

FORBIDDEN_AUDIENCE_PATTERNS = (
    re.compile(r"\bmale\b", re.IGNORECASE),
    re.compile(r"\bmenswear\b", re.IGNORECASE),
    re.compile(r"\bgentleman\b", re.IGNORECASE),
    re.compile(r"\bmens\b", re.IGNORECASE),
    re.compile(r"男装|男性|男款|男士|男生|男主播|幞头|东坡巾|八仙桌|太师椅|官帽椅"),
)

STATUS_PASS = "PASS"
STATUS_WARN = "WARN"
STATUS_FAIL = "FAIL"

IMAGE_EXTENSIONS = (".png", ".webp", ".jpg", ".jpeg")


def parse_hex_color(hex_color: str) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) != 6:
        raise ValueError(f"Expected 6-digit hex color, got: {hex_color!r}")
    return (
        int(cleaned[0:2], 16),
        int(cleaned[2:4], 16),
        int(cleaned[4:6], 16),
    )


def load_catalog(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        raise ValueError("Catalog root must be a JSON object")
    return data


def _iter_strings(obj: Any, prefix: str = "") -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    if isinstance(obj, str):
        found.append((prefix, obj))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            found.extend(_iter_strings(item, f"{prefix}[{idx}]"))
    elif isinstance(obj, dict):
        for key, val in obj.items():
            sub_prefix = f"{prefix}.{key}" if prefix else str(key)
            found.extend(_iter_strings(val, sub_prefix))
    return found


def validate_catalog_data(catalog: dict[str, Any]) -> list[str]:
    errors: list[str] = []

    for required_key in ("version", "audience", "default_output", "categories", "sheets", "items"):
        if required_key not in catalog:
            errors.append(f"Missing top-level key: {required_key}")

    if catalog.get("audience") != "strictly_female_creators":
        errors.append(
            f"audience must be 'strictly_female_creators', got {catalog.get('audience')!r}"
        )

    for path_str, val in _iter_strings(catalog):
        if "·" in val:
            errors.append(f"Middle dot '·' forbidden at {path_str}: {val!r}")
        for pat in FORBIDDEN_BRAND_PATTERNS:
            if pat.search(val):
                errors.append(f"Forbidden brand token ({pat.pattern}) at {path_str}: {val!r}")
        for pat in FORBIDDEN_AUDIENCE_PATTERNS:
            if pat.search(val):
                errors.append(
                    f"Forbidden audience/male token ({pat.pattern}) at {path_str}: {val!r}"
                )

    categories = catalog.get("categories")
    category_ids: set[str] = set()
    if not isinstance(categories, list) or not categories:
        errors.append("categories must be a non-empty list")
    else:
        for idx, cat in enumerate(categories):
            if not isinstance(cat, dict):
                errors.append(f"categories[{idx}] must be an object")
                continue
            cid = cat.get("id")
            if not isinstance(cid, str) or not cid.strip():
                errors.append(f"categories[{idx}].id must be a non-empty string")
            elif cid in category_ids:
                errors.append(f"Duplicate category id: {cid}")
            else:
                category_ids.add(cid)
            for field in ("label_zh", "label_en"):
                if not isinstance(cat.get(field), str) or not cat[field].strip():
                    errors.append(f"categories[{idx}].{field} must be non-empty")

    items = catalog.get("items")
    if not isinstance(items, list):
        errors.append("items must be a list")
        return errors

    if not (48 <= len(items) <= 60):
        errors.append(f"items count must be between 48 and 60, got {len(items)}")

    items_by_id: dict[str, dict[str, Any]] = {}
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            errors.append(f"items[{idx}] must be an object")
            continue
        item_id = item.get("id")
        if not isinstance(item_id, str) or not re.fullmatch(r"prop_[a-z0-9_]+", item_id):
            errors.append(f"items[{idx}].id invalid: {item_id!r}")
            continue
        if item_id in items_by_id:
            errors.append(f"Duplicate item id: {item_id}")
            continue
        items_by_id[item_id] = item

        for field in (
            "sheet_id",
            "title_zh",
            "title_en",
            "category",
            "grid_item_prompt",
            "submit_prompt_zh",
            "submit_prompt_en",
        ):
            val = item.get(field)
            if not isinstance(val, str) or not val.strip():
                errors.append(f"{item_id}.{field} must be a non-empty string")

        cat = item.get("category")
        if cat not in category_ids:
            errors.append(f"{item_id}.category {cat!r} not defined in categories")

        scenarios = item.get("scenarios")
        if (
            not isinstance(scenarios, list)
            or not scenarios
            or not set(scenarios).issubset(ALLOWED_SCENARIOS)
        ):
            errors.append(f"{item_id}.scenarios invalid: {scenarios!r}")

        itype = item.get("interaction_type")
        if itype not in ALLOWED_INTERACTION_TYPES:
            errors.append(f"{item_id}.interaction_type invalid: {itype!r}")

        framing_modes = item.get("framing_modes")
        if (
            not isinstance(framing_modes, list)
            or not framing_modes
            or not set(framing_modes).issubset(ALLOWED_FRAMING_MODES)
        ):
            errors.append(f"{item_id}.framing_modes invalid: {framing_modes!r}")

        rec_mode = item.get("recommended_mode")
        if rec_mode not in ALLOWED_RECOMMENDED_MODES:
            errors.append(f"{item_id}.recommended_mode invalid: {rec_mode!r}")

        gpos = item.get("grid_pos")
        if (
            not isinstance(gpos, list)
            or len(gpos) != 2
            or not all(isinstance(v, int) and v >= 0 for v in gpos)
        ):
            errors.append(f"{item_id}.grid_pos must be [row, col] non-negative ints: {gpos!r}")

    sheets = catalog.get("sheets")
    if not isinstance(sheets, list) or not sheets:
        errors.append("sheets must be a non-empty list")
        return errors

    sheet_ids: set[str] = set()
    assigned_items: set[str] = set()

    for idx, sheet in enumerate(sheets):
        if not isinstance(sheet, dict):
            errors.append(f"sheets[{idx}] must be an object")
            continue
        sid = sheet.get("id")
        if not isinstance(sid, str) or not sid.strip():
            errors.append(f"sheets[{idx}].id must be non-empty")
            continue
        if sid in sheet_ids:
            errors.append(f"Duplicate sheet id: {sid}")
            continue
        sheet_ids.add(sid)

        rows = sheet.get("rows")
        cols = sheet.get("cols")
        if not isinstance(rows, int) or not isinstance(cols, int) or rows <= 0 or cols <= 0:
            errors.append(f"{sid}: rows and cols must be positive integers")
            continue

        item_ids = sheet.get("item_ids")
        if not isinstance(item_ids, list) or len(item_ids) != rows * cols:
            errors.append(
                f"{sid}: item_ids length must equal rows*cols ({rows * cols}), got {len(item_ids) if isinstance(item_ids, list) else type(item_ids).__name__}"
            )
            continue

        seen_positions: set[tuple[int, int]] = set()
        for pos_idx, iid in enumerate(item_ids):
            if iid not in items_by_id:
                errors.append(f"{sid}: item_ids[{pos_idx}] {iid!r} missing from items")
                continue
            if iid in assigned_items:
                errors.append(f"{sid}: item {iid!r} assigned to multiple sheets")
            assigned_items.add(iid)

            item = items_by_id[iid]
            if item.get("sheet_id") != sid:
                errors.append(f"{iid}.sheet_id={item.get('sheet_id')!r} does not match {sid!r}")

            expected_pos = [pos_idx // cols, pos_idx % cols]
            if item.get("grid_pos") != expected_pos:
                errors.append(
                    f"{iid}.grid_pos={item.get('grid_pos')!r} does not match expected {expected_pos!r} in {sid}"
                )
            seen_positions.add((expected_pos[0], expected_pos[1]))

        expected_all = {(r, c) for r in range(rows) for c in range(cols)}
        if seen_positions != expected_all:
            errors.append(f"{sid}: grid_pos coverage mismatch: missing {expected_all - seen_positions}")

    unassigned = set(items_by_id.keys()) - assigned_items
    if unassigned:
        errors.append(f"Items not referenced by any sheet: {sorted(unassigned)}")

    return errors


def format_grid_slot_label(row: int, col: int, rows: int, cols: int) -> str:
    if rows == 2 and cols == 2:
        labels_2x2 = {
            (0, 0): "Top-Left",
            (0, 1): "Top-Right",
            (1, 0): "Bottom-Left",
            (1, 1): "Bottom-Right",
        }
        return labels_2x2[(row, col)]
    if rows == 3 and cols == 3:
        col_names = ("Left", "Center", "Right")
        return f"Row {row + 1} {col_names[col]}"
    return f"Row {row + 1} Col {col + 1}"


def build_sheet_prompt_text(sheet: dict[str, Any], items_by_id: dict[str, dict[str, Any]]) -> str:
    rows = int(sheet["rows"])
    cols = int(sheet["cols"])
    total = rows * cols
    aspect_ratio = sheet.get("aspect_ratio", "1:1")
    resolution = sheet.get("resolution", "2K")

    lines = [
        f"Create a crisp {aspect_ratio} {resolution} studio product photography reference sheet arranged as an exact {rows}x{cols} grid of {total} equal-sized square cells ({rows} rows, {cols} columns).",
        "STRICT LAYOUT & BACKGROUND RULES:",
        "- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).",
        "- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.",
        "- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.",
        "- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.",
        "- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.",
        "- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.",
        f"ITEM POSITIONS ({sheet['title_zh']} / {sheet['title_en']}):",
    ]

    for idx, item_id in enumerate(sheet["item_ids"]):
        r = idx // cols
        c = idx % cols
        slot_name = format_grid_slot_label(r, c, rows, cols)
        item = items_by_id[item_id]
        lines.append(f"- {slot_name} [{item['title_zh']}]: {item['grid_item_prompt']}")

    return "\n".join(lines)


def _get_pixels(im: Image.Image) -> list[Any]:
    if hasattr(im, "get_flattened_data"):
        return list(im.get_flattened_data())
    return list(im.getdata())


def _build_bg_match_lut(
    bg_rgb: tuple[int, int, int], target_rgb: tuple[int, int, int]
) -> list[int]:
    """Builds a 768-entry RGB LUT mapping bg_rgb -> target_rgb piecewise linearly."""
    lut: list[int] = []
    for src, dst in zip(bg_rgb, target_rgb):
        for v in range(256):
            if v == src:
                mapped = dst
            elif v < src:
                mapped = round(v * dst / src) if src > 0 else v
            else:
                mapped = round(dst + (v - src) * (255 - dst) / (255 - src)) if src < 255 else v
            lut.append(max(0, min(255, mapped)))
    return lut


def _build_rect_feather_mask(
    w: int, h: int, fl: int, ft: int, fr: int, fb: int
) -> Image.Image:
    rx = [1.0] * w
    for x in range(w):
        f = 1.0
        if fl > 0 and x < fl:
            f = min(f, x / fl)
        if fr > 0 and x >= w - fr:
            f = min(f, (w - 1 - x) / fr)
        rx[x] = max(0.0, min(1.0, f))

    ry = [1.0] * h
    for y in range(h):
        f = 1.0
        if ft > 0 and y < ft:
            f = min(f, y / ft)
        if fb > 0 and y >= h - fb:
            f = min(f, (h - 1 - y) / fb)
        ry[y] = max(0.0, min(1.0, f))

    row_bytes = bytes(round(255 * rx[x]) for x in range(w))
    buf = bytearray()
    for y in range(h):
        cy = ry[y]
        if cy >= 1.0:
            buf.extend(row_bytes)
        else:
            buf.extend(round(255 * min(rx[x], cy)) for x in range(w))
    return Image.frombytes("L", (w, h), bytes(buf))


def _channel_trimmed_std(values: list[int]) -> float:
    if len(values) < 4:
        return 0.0
    sorted_vals = sorted(values)
    trim = int(len(sorted_vals) * 0.05)
    core = sorted_vals[trim : len(sorted_vals) - trim] if trim > 0 else sorted_vals
    if len(core) < 2:
        core = sorted_vals
    return statistics.pstdev(core)


def _median_rgb_from_coords(
    pixels: Any, coords: list[tuple[int, int]]
) -> tuple[int, int, int]:
    rs = [pixels[x, y][0] for x, y in coords]
    gs = [pixels[x, y][1] for x, y in coords]
    bs = [pixels[x, y][2] for x, y in coords]
    return (
        int(round(statistics.median(rs))),
        int(round(statistics.median(gs))),
        int(round(statistics.median(bs))),
    )


def _patch_rgb_stats(
    cell: Image.Image, x0: int, y0: int, x1: int, y1: int
) -> tuple[tuple[int, int, int], float]:
    patch = cell.crop((x0, y0, x1, y1))
    data = _get_pixels(patch)
    rs = [p[0] for p in data]
    gs = [p[1] for p in data]
    bs = [p[2] for p in data]
    med = (
        int(round(statistics.median(rs))),
        int(round(statistics.median(gs))),
        int(round(statistics.median(bs))),
    )
    std = max(statistics.pstdev(rs), statistics.pstdev(gs), statistics.pstdev(bs))
    return med, std


def _max_rgb_diff(a: tuple[int, int, int], b: tuple[int, int, int]) -> int:
    return max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[2] - b[2]))


def _build_background_reference(
    cell: Image.Image, bg_rgb: tuple[int, int, int], bg_threshold: int
) -> Image.Image:
    w, h = cell.size
    pw = min(8, max(2, w // 20))
    ph = min(8, max(2, h // 20))
    tl, tl_std = _patch_rgb_stats(cell, 0, 0, pw, ph)
    tr, tr_std = _patch_rgb_stats(cell, w - pw, 0, w, ph)
    bl, bl_std = _patch_rgb_stats(cell, 0, h - ph, pw, h)
    br, br_std = _patch_rgb_stats(cell, w - pw, h - ph, w, h)

    corners = (tl, tr, bl, br)
    matching_median = sum(1 for c in corners if _max_rgb_diff(c, bg_rgb) <= bg_threshold)
    smooth_corners = max(tl_std, tr_std, bl_std, br_std) < 8.0

    if matching_median < 3 and smooth_corners and w > 1 and h > 1:
        # Horizontal linear background gradient (left pair consistent, right pair consistent).
        if _max_rgb_diff(tl, bl) <= 12 and _max_rgb_diff(tr, br) <= 12 and _max_rgb_diff(tl, tr) > bg_threshold:
            left = (
                round((tl[0] + bl[0]) / 2),
                round((tl[1] + bl[1]) / 2),
                round((tl[2] + bl[2]) / 2),
            )
            right = (
                round((tr[0] + br[0]) / 2),
                round((tr[1] + br[1]) / 2),
                round((tr[2] + br[2]) / 2),
            )
            row_data = [
                (
                    round(left[0] + (right[0] - left[0]) * x / (w - 1)),
                    round(left[1] + (right[1] - left[1]) * x / (w - 1)),
                    round(left[2] + (right[2] - left[2]) * x / (w - 1)),
                )
                for x in range(w)
            ]
            strip = Image.new("RGB", (w, 1))
            strip.putdata(row_data)
            return strip.resize((w, h), Image.Resampling.NEAREST)

        # Vertical linear background gradient (top pair consistent, bottom pair consistent).
        if _max_rgb_diff(tl, tr) <= 12 and _max_rgb_diff(bl, br) <= 12 and _max_rgb_diff(tl, bl) > bg_threshold:
            top = (
                round((tl[0] + tr[0]) / 2),
                round((tl[1] + tr[1]) / 2),
                round((tl[2] + tr[2]) / 2),
            )
            bottom = (
                round((bl[0] + br[0]) / 2),
                round((bl[1] + br[1]) / 2),
                round((bl[2] + br[2]) / 2),
            )
            col_data = [
                (
                    round(top[0] + (bottom[0] - top[0]) * y / (h - 1)),
                    round(top[1] + (bottom[1] - top[1]) * y / (h - 1)),
                    round(top[2] + (bottom[2] - top[2]) * y / (h - 1)),
                )
                for y in range(h)
            ]
            strip = Image.new("RGB", (1, h))
            strip.putdata(col_data)
            return strip.resize((w, h), Image.Resampling.NEAREST)

    return Image.new("RGB", (w, h), bg_rgb)


def _border_ring_coords(w: int, h: int, ring_px: int = 4) -> list[tuple[int, int]]:
    rw = min(ring_px, w)
    rh = min(ring_px, h)
    coords: list[tuple[int, int]] = []
    for y in range(h):
        if y < rh or y >= h - rh:
            for x in range(w):
                coords.append((x, y))
        else:
            for x in range(rw):
                coords.append((x, y))
            for x in range(max(rw, w - rw), w):
                coords.append((x, y))
    return coords


def _scan_edge_strip(
    fg_mask: Image.Image, side: str, strip_px: int
) -> tuple[float, int]:
    w, h = fg_mask.size
    if side == "top":
        m = min(strip_px, h)
        strip = fg_mask.crop((0, 0, w, m))
        sw, sh = w, m
        data = _get_pixels(strip)
        flags = [any(data[y * sw + x] > 0 for y in range(sh)) for x in range(sw)]
    elif side == "bottom":
        m = min(strip_px, h)
        strip = fg_mask.crop((0, h - m, w, h))
        sw, sh = w, m
        data = _get_pixels(strip)
        flags = [any(data[y * sw + x] > 0 for y in range(sh)) for x in range(sw)]
    elif side == "left":
        m = min(strip_px, w)
        strip = fg_mask.crop((0, 0, m, h))
        sw, sh = m, h
        data = _get_pixels(strip)
        flags = [any(data[y * sw + x] > 0 for x in range(sw)) for y in range(sh)]
    elif side == "right":
        m = min(strip_px, w)
        strip = fg_mask.crop((w - m, 0, w, h))
        sw, sh = m, h
        data = _get_pixels(strip)
        flags = [any(data[y * sw + x] > 0 for x in range(sw)) for y in range(sh)]
    else:
        raise ValueError(f"Unknown side: {side}")

    if not flags:
        return 0.0, 0
    touched = sum(1 for f in flags if f)
    max_run = 0
    curr = 0
    for f in flags:
        if f:
            curr += 1
            if curr > max_run:
                max_run = curr
        else:
            curr = 0
    return touched / len(flags), max_run


def extract_exterior_fg_mask(
    cell: Image.Image, bg_rgb: tuple[int, int, int], bg_threshold: int
) -> Image.Image:
    """
    Returns an 'L' mask (255 = foreground, 0 = exterior background) using a
    smoothed copy, per-channel RGB threshold, and single C-assisted padded
    exterior floodfill so interior white/light object regions remain intact.
    """
    w, h = cell.size
    smooth = cell.filter(ImageFilter.MedianFilter(3))
    bg_ref = _build_background_reference(cell, bg_rgb, bg_threshold)
    diff = ImageChops.difference(smooth, bg_ref)
    dr, dg, db = diff.split()
    max_diff = ImageChops.lighter(ImageChops.lighter(dr, dg), db)
    cand_bg = max_diff.point(lambda v: 255 if v <= bg_threshold else 0, mode="L")

    padded = Image.new("L", (w + 2, h + 2), 255)
    padded.paste(cand_bg, (1, 1))
    ImageDraw.floodfill(padded, (0, 0), 128, thresh=0)
    fg_mask = padded.crop((1, 1, w + 1, h + 1)).point(
        lambda v: 0 if v == 128 else 255, mode="L"
    )
    return fg_mask


def process_cell(
    cell: Image.Image,
    prop_id: str,
    row: int,
    col: int,
    out_item_path: Path,
    options: dict[str, Any],
) -> tuple[dict[str, Any], Image.Image]:
    cell_w, cell_h = cell.size
    cell_pixels = cell.load()
    assert cell_pixels is not None

    ring_coords = _border_ring_coords(cell_w, cell_h, ring_px=4)
    bg_rgb = _median_rgb_from_coords(cell_pixels, ring_coords)

    fg_mask = extract_exterior_fg_mask(cell, bg_rgb, int(options["bg_threshold"]))
    mask_pixels = fg_mask.load()
    assert mask_pixels is not None

    bg_ring_pixels = [cell_pixels[x, y] for x, y in ring_coords if mask_pixels[x, y] == 0]
    bg_border_ratio = len(bg_ring_pixels) / max(1, len(ring_coords))
    if bg_ring_pixels:
        bg_std = max(
            _channel_trimmed_std([p[0] for p in bg_ring_pixels]),
            _channel_trimmed_std([p[1] for p in bg_ring_pixels]),
            _channel_trimmed_std([p[2] for p in bg_ring_pixels]),
        )
    else:
        bg_std = 999.0

    issues: list[str] = []

    if bg_border_ratio < 0.25 or bg_std > float(options["max_bg_std"]):
        issues.append("BG_NON_UNIFORM")

    edge_metrics: dict[str, dict[str, Any]] = {}
    for side in ("top", "bottom", "left", "right"):
        ratio, max_run = _scan_edge_strip(fg_mask, side, int(options["edge_margin_px"]))
        edge_metrics[side] = {
            "touch_ratio": round(ratio, 4),
            "max_contiguous_run": max_run,
        }
        if ratio > float(options["max_edge_ratio"]) or max_run >= int(options["max_edge_run"]):
            issues.append(f"OVERFLOW_{side.upper()}")

    hist = fg_mask.histogram()
    fg_pixels = hist[255] if len(hist) > 255 else 0
    fg_area_ratio = fg_pixels / max(1, cell_w * cell_h)
    bbox = fg_mask.getbbox()

    is_empty = bbox is None or fg_area_ratio < float(options["min_area_ratio"])
    if is_empty:
        issues.append("EMPTY_CELL")

    bbox_w = (bbox[2] - bbox[0]) if bbox else 0
    bbox_h = (bbox[3] - bbox[1]) if bbox else 0
    bbox_w_ratio = bbox_w / max(1, cell_w)
    bbox_h_ratio = bbox_h / max(1, cell_h)
    if not is_empty and (
        bbox_w_ratio > float(options["max_bbox_ratio"])
        or bbox_h_ratio > float(options["max_bbox_ratio"])
    ):
        issues.append("OVERSIZED_CELL")

    if min(cell_w, cell_h) < int(options["min_cell_px"]):
        issues.append("LOW_RESOLUTION")

    has_fail = any(
        code == "EMPTY_CELL" or code.startswith("OVERFLOW_") for code in issues
    )
    if has_fail:
        status = STATUS_FAIL
    elif issues:
        status = STATUS_WARN
    else:
        status = STATUS_PASS

    out_size = int(options["size"])
    padding = float(options["padding"])
    target_bg_rgb = (
        parse_hex_color(str(options["target_bg"]))
        if options["normalize_bg"]
        else bg_rgb
    )
    canvas = Image.new("RGB", (out_size, out_size), target_bg_rgb)

    if not is_empty and bbox is not None:
        bg_diff = _max_rgb_diff(bg_rgb, target_bg_rgb)
        use_preserve_feather = bool(
            options["normalize_bg"] and bg_std <= 6.0 and bg_diff <= 12
        )
        pad_px = 8 if use_preserve_feather else 2
        bx0 = max(0, bbox[0] - pad_px)
        by0 = max(0, bbox[1] - pad_px)
        bx1 = min(cell_w, bbox[2] + pad_px)
        by1 = min(cell_h, bbox[3] + pad_px)
        obj_rgb = cell.crop((bx0, by0, bx1, by1))
        if use_preserve_feather and bg_diff > 0:
            obj_rgb = obj_rgb.point(_build_bg_match_lut(bg_rgb, target_bg_rgb))

        target_span = max(1, round(out_size * (1.0 - 2.0 * padding)))
        scale = target_span / max(1, max(obj_rgb.width, obj_rgb.height))
        new_w = max(1, round(obj_rgb.width * scale))
        new_h = max(1, round(obj_rgb.height * scale))

        obj_rgb_resized = obj_rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
        px = (out_size - new_w) // 2
        py = (out_size - new_h) // 2

        if use_preserve_feather:
            composite_mode = "preserve_feather"
            fl = min(8, math.floor((bbox[0] - bx0) * scale))
            ft = min(8, math.floor((bbox[1] - by0) * scale))
            fr = min(8, math.floor((bx1 - bbox[2]) * scale))
            fb = min(8, math.floor((by1 - bbox[3]) * scale))
            rect_mask = _build_rect_feather_mask(new_w, new_h, fl, ft, fr, fb)
            canvas.paste(obj_rgb_resized, (px, py), mask=rect_mask)
        elif options["normalize_bg"]:
            composite_mode = "exterior_cutout"
            obj_mask = fg_mask.crop((bx0, by0, bx1, by1))
            obj_mask_resized = obj_mask.resize((new_w, new_h), Image.Resampling.LANCZOS)
            soft_mask = obj_mask_resized.filter(ImageFilter.GaussianBlur(radius=0.8))
            canvas.paste(obj_rgb_resized, (px, py), mask=soft_mask)
        else:
            composite_mode = "direct"
            canvas.paste(obj_rgb_resized, (px, py))
    else:
        composite_mode = "empty_fallback"
        # Preserve raw resized cell visually so blank/corrupt cells are obvious on review.
        canvas = cell.resize((out_size, out_size), Image.Resampling.LANCZOS)

    out_item_path.parent.mkdir(parents=True, exist_ok=True)
    fmt = str(options["format"]).lower()
    if fmt == "webp":
        canvas.save(out_item_path, format="WEBP", quality=int(options["quality"]), method=4)
    elif fmt == "png":
        canvas.save(out_item_path, format="PNG", optimize=True)
    else:
        raise ValueError(f"Unsupported output format: {fmt}")

    report_entry = {
        "id": prop_id,
        "row": row,
        "col": col,
        "status": status,
        "issues": issues,
        "composite_mode": composite_mode,
        "output_file": str(out_item_path.name),
        "raw_cell_size": [cell_w, cell_h],
        "output_size": [out_size, out_size],
        "detected_bg_rgb": list(bg_rgb),
        "canvas_bg_rgb": list(target_bg_rgb),
        "bg_border_ratio": round(bg_border_ratio, 4),
        "bg_std": round(bg_std, 2),
        "fg_area_ratio": round(fg_area_ratio, 4),
        "bbox": list(bbox) if bbox else None,
        "bbox_ratio": [round(bbox_w_ratio, 4), round(bbox_h_ratio, 4)],
        "edges": edge_metrics,
    }
    return report_entry, canvas


def render_contact_sheet(
    rows: int,
    cols: int,
    entries: list[dict[str, Any]],
    thumbnails: list[Image.Image],
    out_path: Path,
) -> None:
    tile_w = 320
    thumb_size = 300
    footer_h = 46
    margin = 14
    tile_h = thumb_size + footer_h
    sheet_w = cols * tile_w + (cols + 1) * margin
    sheet_h = rows * tile_h + (rows + 1) * margin

    sheet_img = Image.new("RGB", (sheet_w, sheet_h), (20, 20, 22))
    draw = ImageDraw.Draw(sheet_img)
    font = ImageFont.load_default()

    status_colors = {
        STATUS_PASS: ((34, 197, 94), 3),
        STATUS_WARN: ((245, 158, 11), 4),
        STATUS_FAIL: ((239, 68, 68), 5),
    }

    for entry, thumb in zip(entries, thumbnails):
        r = int(entry["row"])
        c = int(entry["col"])
        x0 = margin + c * (tile_w + margin)
        y0 = margin + r * (tile_h + margin)
        tx = x0 + (tile_w - thumb_size) // 2
        ty = y0

        thumb_resized = thumb.resize((thumb_size, thumb_size), Image.Resampling.LANCZOS)
        sheet_img.paste(thumb_resized, (tx, ty))

        border_color, border_w = status_colors[entry["status"]]
        draw.rectangle(
            [tx, ty, tx + thumb_size - 1, ty + thumb_size - 1],
            outline=border_color,
            width=border_w,
        )

        label_line1 = f"{entry['id']} [{entry['status']}]"
        issues = entry["issues"]
        label_line2 = ", ".join(issues) if issues else "OK"
        draw.text((tx, ty + thumb_size + 6), label_line1[:44], fill=(244, 244, 245), font=font)
        draw.text(
            (tx, ty + thumb_size + 24),
            label_line2[:44],
            fill=border_color if issues else (161, 161, 170),
            font=font,
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet_img.save(out_path, format="PNG", optimize=True)


def slice_grid_image(
    input_path: Path,
    out_dir: Path,
    rows: int,
    cols: int,
    names: list[str],
    options: dict[str, Any],
    items_meta: dict[str, dict[str, Any]] | None = None,
    sheet_meta: dict[str, Any] | None = None,
    contact_sheet_path: Path | None = None,
    report_path: Path | None = None,
    items_dir: Path | None = None,
) -> dict[str, Any]:
    if len(names) != rows * cols:
        raise ValueError(f"Expected {rows * cols} names, got {len(names)}")

    with Image.open(input_path) as raw_im:
        im = ImageOps.exif_transpose(raw_im).convert("RGB")

    img_w, img_h = im.size
    gutter_trim = float(options["gutter_trim"])
    if not (0.0 <= gutter_trim <= 0.15):
        raise ValueError(f"--gutter-trim must be between 0.0 and 0.15, got {gutter_trim}")

    target_items_dir = items_dir if items_dir is not None else out_dir / "items"
    ext = "webp" if str(options["format"]).lower() == "webp" else "png"

    entries: list[dict[str, Any]] = []
    thumbs: list[Image.Image] = []

    for r in range(rows):
        for c in range(cols):
            idx = r * cols + c
            prop_id = names[idx]
            x0 = round(c * img_w / cols)
            x1 = round((c + 1) * img_w / cols)
            y0 = round(r * img_h / rows)
            y1 = round((r + 1) * img_h / rows)

            if gutter_trim > 0.0:
                tx = round((x1 - x0) * gutter_trim)
                ty = round((y1 - y0) * gutter_trim)
                x0 += tx
                x1 -= tx
                y0 += ty
                y1 -= ty

            if x1 <= x0 or y1 <= y0:
                raise ValueError(f"Invalid cell bounds after trim: {(x0, y0, x1, y1)}")

            cell = im.crop((x0, y0, x1, y1))
            out_item_path = target_items_dir / f"{prop_id}.{ext}"
            entry, canvas = process_cell(cell, prop_id, r, c, out_item_path, options)

            if items_meta and prop_id in items_meta:
                meta = items_meta[prop_id]
                entry["title_zh"] = meta["title_zh"]
                entry["title_en"] = meta["title_en"]
                entry["recommended_mode"] = meta["recommended_mode"]
                entry["submit_prompt_zh"] = meta["submit_prompt_zh"]

            entries.append(entry)
            thumbs.append(canvas)

    summary = {
        "total": len(entries),
        "pass": sum(1 for e in entries if e["status"] == STATUS_PASS),
        "warn": sum(1 for e in entries if e["status"] == STATUS_WARN),
        "fail": sum(1 for e in entries if e["status"] == STATUS_FAIL),
    }

    report = {
        "source_image": str(input_path),
        "source_size": [img_w, img_h],
        "sheet_id": sheet_meta["id"] if sheet_meta else None,
        "rows": rows,
        "cols": cols,
        "options": options,
        "summary": summary,
        "items": entries,
    }

    target_contact = contact_sheet_path if contact_sheet_path is not None else out_dir / "qa-contact-sheet.png"
    render_contact_sheet(rows, cols, entries, thumbs, target_contact)

    target_report = report_path if report_path is not None else out_dir / "qa-report.json"
    target_report.parent.mkdir(parents=True, exist_ok=True)
    with target_report.open("w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)

    return report


def _add_shared_slice_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--size", type=int, default=600, help="Output square image size in px (default: 600)")
    parser.add_argument("--padding", type=float, default=0.12, help="Outer padding ratio per side (default: 0.12)")
    parser.add_argument("--gutter-trim", type=float, default=0.0, help="Inward border trim ratio 0.0-0.15 (default: 0.0)")
    parser.add_argument("--bg-threshold", type=int, default=14, help="Per-channel RGB tolerance for bg floodfill (default: 14)")
    parser.add_argument("--edge-margin-px", type=int, default=6, help="Border safety strip width in px (default: 6)")
    parser.add_argument("--max-edge-ratio", type=float, default=0.02, help="Max edge touch ratio before OVERFLOW (default: 0.02)")
    parser.add_argument("--max-edge-run", type=int, default=12, help="Max contiguous foreground run along edge (default: 12)")
    parser.add_argument("--max-bg-std", type=float, default=18.0, help="Max border bg channel std-dev (default: 18.0)")
    parser.add_argument("--min-cell-px", type=int, default=480, help="Min raw cell dimension before LOW_RESOLUTION (default: 480)")
    parser.add_argument("--min-area-ratio", type=float, default=0.015, help="Min foreground area ratio before EMPTY_CELL (default: 0.015)")
    parser.add_argument("--max-bbox-ratio", type=float, default=0.94, help="Max bbox span ratio before OVERSIZED_CELL (default: 0.94)")
    parser.add_argument(
        "--normalize-bg",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Normalize exterior background seamlessly to --target-bg (default: enabled)",
    )
    parser.add_argument("--target-bg", default="#B4B4B4", help="Target background hex color (default: #B4B4B4)")
    parser.add_argument("--format", choices=["webp", "png"], default="webp", help="Output image format (default: webp)")
    parser.add_argument("--quality", type=int, default=88, help="WebP quality 1-100 (default: 88)")
    parser.add_argument("--strict", action="store_true", help="Exit with code 2 if any cell status is FAIL")


def _extract_slice_options(args: argparse.Namespace) -> dict[str, Any]:
    return {
        "size": args.size,
        "padding": args.padding,
        "gutter_trim": args.gutter_trim,
        "bg_threshold": args.bg_threshold,
        "edge_margin_px": args.edge_margin_px,
        "max_edge_ratio": args.max_edge_ratio,
        "max_edge_run": args.max_edge_run,
        "max_bg_std": args.max_bg_std,
        "min_cell_px": args.min_cell_px,
        "min_area_ratio": args.min_area_ratio,
        "max_bbox_ratio": args.max_bbox_ratio,
        "normalize_bg": args.normalize_bg,
        "target_bg": args.target_bg,
        "format": args.format,
        "quality": args.quality,
    }


def cmd_validate_catalog(args: argparse.Namespace) -> int:
    catalog_path = Path(args.catalog)
    catalog = load_catalog(catalog_path)
    errors = validate_catalog_data(catalog)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    items = catalog["items"]
    sheets = catalog["sheets"]
    print(f"OK: validated {len(items)} items across {len(sheets)} sheets ({catalog_path})")
    return 0


def cmd_prompts(args: argparse.Namespace) -> int:
    catalog_path = Path(args.catalog)
    catalog = load_catalog(catalog_path)
    errors = validate_catalog_data(catalog)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    items_by_id = {it["id"]: it for it in catalog["items"]}
    sheets = catalog["sheets"]
    if args.sheet:
        selected = [s for s in sheets if s["id"] == args.sheet]
        if not selected:
            print(f"ERROR: sheet id {args.sheet!r} not found", file=sys.stderr)
            return 1
    else:
        selected = sheets

    if args.format == "json":
        payload = [
            {
                "sheet_id": s["id"],
                "title_zh": s["title_zh"],
                "title_en": s["title_en"],
                "rows": s["rows"],
                "cols": s["cols"],
                "aspect_ratio": s["aspect_ratio"],
                "resolution": s["resolution"],
                "item_ids": s["item_ids"],
                "prompt": build_sheet_prompt_text(s, items_by_id),
            }
            for s in selected
        ]
        output_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    else:
        blocks = []
        for s in selected:
            prompt_txt = build_sheet_prompt_text(s, items_by_id)
            blocks.append(
                f"### {s['id']} ({s['rows']}x{s['cols']} | {s['title_zh']})\n\n```text\n{prompt_txt}\n```"
            )
        output_text = "\n\n".join(blocks) + "\n"

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output_text, encoding="utf-8")
    else:
        sys.stdout.write(output_text)
    return 0


def cmd_slice(args: argparse.Namespace) -> int:
    input_path = Path(args.input)
    out_dir = Path(args.out_dir)
    options = _extract_slice_options(args)

    items_meta: dict[str, dict[str, Any]] | None = None
    sheet_meta: dict[str, Any] | None = None

    if args.sheet:
        catalog = load_catalog(Path(args.catalog))
        errors = validate_catalog_data(catalog)
        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        items_meta = {it["id"]: it for it in catalog["items"]}
        matched = [s for s in catalog["sheets"] if s["id"] == args.sheet]
        if not matched:
            print(f"ERROR: sheet id {args.sheet!r} not found", file=sys.stderr)
            return 1
        sheet_meta = matched[0]
        rows = int(sheet_meta["rows"])
        cols = int(sheet_meta["cols"])
        names = list(sheet_meta["item_ids"])
    else:
        if args.rows is None or args.cols is None:
            print("ERROR: provide either --sheet or both --rows and --cols", file=sys.stderr)
            return 1
        rows = int(args.rows)
        cols = int(args.cols)
        if args.names:
            names = [n.strip() for n in args.names.split(",") if n.strip()]
        else:
            names = [f"cell_{r}_{c}" for r in range(rows) for c in range(cols)]

    report = slice_grid_image(
        input_path=input_path,
        out_dir=out_dir,
        rows=rows,
        cols=cols,
        names=names,
        options=options,
        items_meta=items_meta,
        sheet_meta=sheet_meta,
    )
    summary = report["summary"]
    print(
        f"Sliced {summary['total']} cells -> PASS={summary['pass']} WARN={summary['warn']} FAIL={summary['fail']} ({out_dir})"
    )
    if args.strict and summary["fail"] > 0:
        return 2
    return 0


def _find_sheet_image(input_dir: Path, sheet_id: str) -> Path | None:
    for ext in IMAGE_EXTENSIONS:
        candidate = input_dir / f"{sheet_id}{ext}"
        if candidate.is_file():
            return candidate
    return None


def cmd_batch(args: argparse.Namespace) -> int:
    input_dir = Path(args.input_dir)
    out_dir = Path(args.out_dir)
    catalog = load_catalog(Path(args.catalog))
    errors = validate_catalog_data(catalog)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    options = _extract_slice_options(args)
    items_meta = {it["id"]: it for it in catalog["items"]}
    items_dir = out_dir / "items"
    qa_dir = out_dir / "qa"

    found_sheets: list[dict[str, Any]] = []
    missing_sheets: list[str] = []
    manifest_items: list[dict[str, Any]] = []
    sheet_reports: list[dict[str, Any]] = []

    for sheet in catalog["sheets"]:
        sid = sheet["id"]
        img_path = _find_sheet_image(input_dir, sid)
        if img_path is None:
            missing_sheets.append(sid)
            continue

        report = slice_grid_image(
            input_path=img_path,
            out_dir=out_dir,
            rows=int(sheet["rows"]),
            cols=int(sheet["cols"]),
            names=list(sheet["item_ids"]),
            options=options,
            items_meta=items_meta,
            sheet_meta=sheet,
            contact_sheet_path=qa_dir / f"{sid}-contact.png",
            report_path=qa_dir / f"{sid}-report.json",
            items_dir=items_dir,
        )
        found_sheets.append({"sheet_id": sid, "source": str(img_path), **report["summary"]})
        sheet_reports.append(report)

        for entry in report["items"]:
            meta = items_meta[entry["id"]]
            manifest_items.append(
                {
                    **meta,
                    "preview_file": f"items/{entry['output_file']}",
                    "qa_status": entry["status"],
                    "qa_issues": entry["issues"],
                }
            )

    if not found_sheets:
        print(f"ERROR: no catalog sheet images found in {input_dir}", file=sys.stderr)
        return 1

    total_pass = sum(s["pass"] for s in found_sheets)
    total_warn = sum(s["warn"] for s in found_sheets)
    total_fail = sum(s["fail"] for s in found_sheets)
    total_cells = sum(s["total"] for s in found_sheets)

    qa_summary = {
        "input_dir": str(input_dir),
        "processed_sheets": len(found_sheets),
        "missing_sheets": missing_sheets,
        "summary": {
            "total": total_cells,
            "pass": total_pass,
            "warn": total_warn,
            "fail": total_fail,
        },
        "sheets": found_sheets,
    }

    manifest = {
        "version": catalog["version"],
        "audience": catalog["audience"],
        "output_options": options,
        "item_count": len(manifest_items),
        "items": manifest_items,
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "qa-summary.json").open("w", encoding="utf-8") as fh:
        json.dump(qa_summary, fh, ensure_ascii=False, indent=2)
    with (out_dir / "manifest.json").open("w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)

    print(
        f"Batch processed {len(found_sheets)}/{len(catalog['sheets'])} sheets ({total_cells} items): "
        f"PASS={total_pass} WARN={total_warn} FAIL={total_fail}"
    )
    if missing_sheets:
        print(f"Missing sheets ({len(missing_sheets)}): {', '.join(missing_sheets)}")

    if args.strict and total_fail > 0:
        return 2
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Female styling props catalog validator, grid prompt generator, and QA slicer"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_val = sub.add_parser("validate-catalog", help="Validate female props catalog schema and hygiene")
    p_val.add_argument("--catalog", default=str(DEFAULT_CATALOG_PATH))
    p_val.set_defaults(func=cmd_validate_catalog)

    p_prompts = sub.add_parser("prompts", help="Emit copy-ready 2K grid generation prompts")
    p_prompts.add_argument("--catalog", default=str(DEFAULT_CATALOG_PATH))
    group = p_prompts.add_mutually_exclusive_group()
    group.add_argument("--sheet", help="Single sheet ID to emit")
    group.add_argument("--all", action="store_true", help="Emit prompts for all sheets (default)")
    p_prompts.add_argument("--format", choices=["markdown", "json"], default="markdown")
    p_prompts.add_argument("--out", help="Optional output file path")
    p_prompts.set_defaults(func=cmd_prompts)

    p_slice = sub.add_parser("slice", help="Slice a single grid sheet, center props, and run QA")
    p_slice.add_argument("--input", required=True, help="Input grid image path")
    p_slice.add_argument("--out-dir", required=True, help="Output directory")
    p_slice.add_argument("--catalog", default=str(DEFAULT_CATALOG_PATH))
    p_slice.add_argument("--sheet", help="Sheet ID from catalog (sets rows, cols, names)")
    p_slice.add_argument("--rows", type=int, help="Grid rows (when not using --sheet)")
    p_slice.add_argument("--cols", type=int, help="Grid columns (when not using --sheet)")
    p_slice.add_argument("--names", help="Comma-separated item IDs (when not using --sheet)")
    _add_shared_slice_args(p_slice)
    p_slice.set_defaults(func=cmd_slice)

    p_batch = sub.add_parser("batch", help="Batch slice all matching sheet images in a directory")
    p_batch.add_argument("--input-dir", required=True, help="Directory with <sheet_id>.{png,webp,jpg} files")
    p_batch.add_argument("--out-dir", required=True, help="Output directory")
    p_batch.add_argument("--catalog", default=str(DEFAULT_CATALOG_PATH))
    _add_shared_slice_args(p_batch)
    p_batch.set_defaults(func=cmd_batch)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
