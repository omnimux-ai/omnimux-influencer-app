#!/usr/bin/env python3
"""Unit tests for the female styling props catalog and grid slicer QA CLI."""

from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

PROPS_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROPS_DIR.parent.parent
SCRIPT_PATH = PROPS_DIR / "slice_prop_grid.py"
CATALOG_PATH = PROPS_DIR / "female-props-catalog.json"
DOC_PATH = REPO_ROOT / "docs" / "female-styling-props-catalog.md"

sys.path.insert(0, str(PROPS_DIR))
import slice_prop_grid as spg  # noqa: E402


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT_PATH), *args],
        cwd=str(REPO_ROOT),
        text=True,
        capture_output=True,
    )


def _draw_centered_shape(
    im: Image.Image,
    x0: int,
    y0: int,
    cell_size: int,
    kind: int,
) -> None:
    draw = ImageDraw.Draw(im)
    cx = x0 + cell_size // 2
    cy = y0 + cell_size // 2
    r = int(cell_size * 0.25)

    if kind == 0:
        # Pure-white ceramic cup with dark rim to verify interior white preservation.
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255), outline=(45, 45, 48), width=10)
    elif kind == 1:
        draw.rounded_rectangle([cx - r, cy - r, cx + r, cy + r], radius=24, fill=(180, 95, 110))
    elif kind == 2:
        draw.polygon([(cx, cy - r), (cx + r, cy + r), (cx - r, cy + r)], fill=(65, 115, 85))
    elif kind == 3:
        draw.rectangle([cx - int(r * 0.6), cy - r, cx + int(r * 0.6), cy + r], fill=(140, 100, 65))
    elif kind == 4:
        draw.ellipse([cx - r, cy - int(r * 0.7), cx + r, cy + int(r * 0.7)], fill=(235, 185, 95))
    elif kind == 5:
        draw.rectangle([cx - r, cy - int(r * 0.5), cx + r, cy + int(r * 0.5)], fill=(70, 90, 130))
    elif kind == 6:
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(195, 145, 135))
        draw.ellipse([cx - r // 2, cy - r // 2, cx + r // 2, cy + r // 2], fill=(250, 245, 240))
    elif kind == 7:
        draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=(120, 75, 110))
    else:
        draw.rounded_rectangle([cx - int(r * 0.8), cy - r, cx + int(r * 0.8), cy + r], radius=16, fill=(95, 125, 120))


class FemalePropsCatalogAndSlicerTests(unittest.TestCase):
    def test_catalog_schema_and_hygiene(self) -> None:
        res = _run_cli("validate-catalog")
        self.assertEqual(res.returncode, 0, msg=res.stderr)
        self.assertIn("60 items across 10 sheets", res.stdout)

        catalog = spg.load_catalog(CATALOG_PATH)
        self.assertEqual(len(catalog["sheets"]), 10)
        self.assertEqual(len(catalog["items"]), 60)

        doc_text = DOC_PATH.read_text(encoding="utf-8")
        self.assertNotIn("·", doc_text)
        for item in catalog["items"]:
            self.assertIn(item["id"], doc_text)
            self.assertIn(item["title_zh"], doc_text)

        bad_dot = copy.deepcopy(catalog)
        bad_dot["items"][0]["title_zh"] = "冰美式 · 咖啡"
        self.assertTrue(any("Middle dot" in e for e in spg.validate_catalog_data(bad_dot)))

        bad_brand = copy.deepcopy(catalog)
        bad_brand["items"][0]["grid_item_prompt"] = "Starbucks iced latte cup"
        self.assertTrue(any("Forbidden brand" in e for e in spg.validate_catalog_data(bad_brand)))

        bad_male = copy.deepcopy(catalog)
        bad_male["items"][0]["submit_prompt_zh"] = "男性主播手持咖啡"
        self.assertTrue(any("Forbidden audience" in e for e in spg.validate_catalog_data(bad_male)))

    def test_prompts_subcommand(self) -> None:
        res_json = _run_cli("prompts", "--all", "--format", "json")
        self.assertEqual(res_json.returncode, 0, msg=res_json.stderr)
        payload = json.loads(res_json.stdout)
        self.assertEqual(len(payload), 10)
        for sheet_entry in payload:
            self.assertTrue(sheet_entry["prompt"])
            self.assertEqual(len(sheet_entry["item_ids"]), sheet_entry["rows"] * sheet_entry["cols"])
            self.assertNotIn("·", sheet_entry["prompt"])

        res_md = _run_cli("prompts", "--sheet", "sheet_01_cafe_drinks_3x3", "--format", "markdown")
        self.assertEqual(res_md.returncode, 0, msg=res_md.stderr)
        self.assertIn("sheet_01_cafe_drinks_3x3", res_md.stdout)
        self.assertIn("Row 1 Left [冰拿铁咖啡杯]", res_md.stdout)
        self.assertIn("Row 3 Right [浅粉法式马卡龙礼盒]", res_md.stdout)

    def test_clean_3x3_slice_and_centering(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            sheet_img = tmp / "sheet_01_cafe_drinks_3x3.png"
            im = Image.new("RGB", (1800, 1800), (180, 180, 180))
            for r in range(3):
                for c in range(3):
                    _draw_centered_shape(im, c * 600, r * 600, 600, r * 3 + c)
            im.save(sheet_img, format="PNG")

            out_dir = tmp / "out"
            res = _run_cli(
                "slice",
                "--input",
                str(sheet_img),
                "--sheet",
                "sheet_01_cafe_drinks_3x3",
                "--out-dir",
                str(out_dir),
                "--strict",
            )
            self.assertEqual(res.returncode, 0, msg=res.stdout + res.stderr)

            report_path = out_dir / "qa-report.json"
            contact_path = out_dir / "qa-contact-sheet.png"
            self.assertTrue(report_path.is_file())
            self.assertTrue(contact_path.is_file())

            report = json.loads(report_path.read_text(encoding="utf-8"))
            self.assertEqual(report["summary"], {"total": 9, "pass": 9, "warn": 0, "fail": 0})

            catalog = spg.load_catalog(CATALOG_PATH)
            sheet_ids = catalog["sheets"][0]["item_ids"]
            for idx, prop_id in enumerate(sheet_ids):
                item_path = out_dir / "items" / f"{prop_id}.webp"
                self.assertTrue(item_path.is_file(), msg=f"Missing {item_path}")
                with Image.open(item_path) as out_im:
                    self.assertEqual(out_im.size, (600, 600))
                    # Verify ~12% outer padding stays pure #B4B4B4 background.
                    self.assertEqual(out_im.getpixel((10, 10)), (180, 180, 180))
                    self.assertEqual(out_im.getpixel((589, 589)), (180, 180, 180))
                    if idx == 0:
                        # Pure-white interior of dark-rimmed cup must remain white, not punched out.
                        center_px = out_im.getpixel((300, 300))
                        self.assertGreater(min(center_px), 245)

    def test_qa_detects_overflow_empty_and_non_uniform_bg(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            grid_path = tmp / "qa_test_2x2.png"
            im = Image.new("RGB", (1200, 1200), (180, 180, 180))
            draw = ImageDraw.Draw(im)

            # (0, 0): clean centered prop -> PASS
            _draw_centered_shape(im, 0, 0, 600, 1)

            # (0, 1): overflows right and bottom edges -> FAIL
            draw.rectangle([780, 180, 1199, 599], fill=(165, 70, 85))

            # (1, 0): completely blank -> FAIL (EMPTY_CELL)

            # (1, 1): strong horizontal gradient background + centered prop -> WARN (BG_NON_UNIFORM)
            for x in range(600, 1200):
                t = (x - 600) / 599.0
                val = round(165 + t * 85)
                draw.line([(x, 600), (x, 1199)], fill=(val, val, val))
            draw.ellipse([800, 800, 1000, 1000], fill=(140, 85, 95))

            im.save(grid_path, format="PNG")

            out_dir = tmp / "qa_out"
            res = _run_cli(
                "slice",
                "--input",
                str(grid_path),
                "--rows",
                "2",
                "--cols",
                "2",
                "--names",
                "clean_cell,overflow_cell,empty_cell,gradient_cell",
                "--out-dir",
                str(out_dir),
                "--strict",
            )
            self.assertEqual(res.returncode, 2, msg=res.stdout + res.stderr)

            report = json.loads((out_dir / "qa-report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["summary"], {"total": 4, "pass": 1, "warn": 1, "fail": 2})

            by_id = {it["id"]: it for it in report["items"]}
            self.assertEqual(by_id["clean_cell"]["status"], "PASS")
            self.assertEqual(by_id["clean_cell"]["issues"], [])

            self.assertEqual(by_id["overflow_cell"]["status"], "FAIL")
            self.assertIn("OVERFLOW_RIGHT", by_id["overflow_cell"]["issues"])
            self.assertIn("OVERFLOW_BOTTOM", by_id["overflow_cell"]["issues"])

            self.assertEqual(by_id["empty_cell"]["status"], "FAIL")
            self.assertIn("EMPTY_CELL", by_id["empty_cell"]["issues"])

            self.assertEqual(by_id["gradient_cell"]["status"], "WARN")
            self.assertEqual(by_id["gradient_cell"]["issues"], ["BG_NON_UNIFORM"])

    def test_normalize_bg_eliminates_crop_seam(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cell_path = tmp / "single_1x1.png"
            im = Image.new("RGB", (600, 600), (198, 198, 198))  # #C6C6C6
            draw = ImageDraw.Draw(im)
            draw.ellipse([180, 180, 420, 420], fill=(242, 155, 181))
            im.save(cell_path, format="PNG")

            out_dir = tmp / "norm_out"
            res = _run_cli(
                "slice",
                "--input",
                str(cell_path),
                "--rows",
                "1",
                "--cols",
                "1",
                "--names",
                "rose_prop",
                "--out-dir",
                str(out_dir),
                "--normalize-bg",
                "--target-bg",
                "#B4B4B4",
                "--format",
                "png",
            )
            self.assertEqual(res.returncode, 0, msg=res.stderr)

            report = json.loads((out_dir / "qa-report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["items"][0]["composite_mode"], "exterior_cutout")

            with Image.open(out_dir / "items" / "rose_prop.png") as out_im:
                self.assertEqual(out_im.getpixel((0, 0)), (180, 180, 180))
                self.assertEqual(out_im.getpixel((599, 599)), (180, 180, 180))
                self.assertEqual(out_im.getpixel((300, 300)), (242, 155, 181))

    def test_preserve_feather_protects_cream_and_transparent_highlights(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cell_path = tmp / "preserve_1x1.png"
            im = Image.new("RGB", (600, 600), (185, 185, 185))  # #B9B9B9 (bg_diff=5 <= 12)
            draw = ImageDraw.Draw(im)
            # Dark lower base + translucent near-bg center + bright cream highlight on top without dark border
            draw.rectangle([160, 220, 440, 440], fill=(190, 190, 190), outline=(55, 55, 60), width=8)
            draw.rectangle([200, 150, 400, 220], fill=(235, 232, 226))
            im.save(cell_path, format="PNG")

            out_dir = tmp / "preserve_out"
            res = _run_cli(
                "slice",
                "--input",
                str(cell_path),
                "--rows",
                "1",
                "--cols",
                "1",
                "--names",
                "cream_chair",
                "--out-dir",
                str(out_dir),
                "--normalize-bg",
                "--target-bg",
                "#B4B4B4",
                "--format",
                "png",
            )
            self.assertEqual(res.returncode, 0, msg=res.stderr)

            report = json.loads((out_dir / "qa-report.json").read_text(encoding="utf-8"))
            item_rep = report["items"][0]
            self.assertEqual(item_rep["status"], "PASS")
            self.assertEqual(item_rep["composite_mode"], "preserve_feather")

            with Image.open(out_dir / "items" / "cream_chair.png") as out_im:
                self.assertEqual(out_im.getpixel((0, 0)), (180, 180, 180))
                self.assertEqual(out_im.getpixel((599, 599)), (180, 180, 180))
                # Interior crop background beside the narrower top bar must match #B4B4B4 (zero halo).
                inner_bg_px = out_im.getpixel((100, 95))
                for ch in inner_bg_px:
                    self.assertLessEqual(abs(ch - 180), 1)
                # Near-bg translucent interior (190) and bright cream highlight (235, 232, 226) stay intact.
                translucent_px = out_im.getpixel((300, 360))
                cream_px = out_im.getpixel((300, 130))
                self.assertGreater(translucent_px[0], 182)
                self.assertGreater(cream_px[0], 228)

    def test_batch_mode(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            in_dir = tmp / "sheets"
            in_dir.mkdir()
            out_dir = tmp / "batch_out"

            for sid in ("sheet_05_cafe_seating_2x2", "sheet_10_new_chinese_female_2x2"):
                im = Image.new("RGB", (1200, 1200), (180, 180, 180))
                for r in range(2):
                    for c in range(2):
                        _draw_centered_shape(im, c * 600, r * 600, 600, r * 2 + c + 1)
                im.save(in_dir / f"{sid}.png", format="PNG")

            res = _run_cli(
                "batch",
                "--input-dir",
                str(in_dir),
                "--out-dir",
                str(out_dir),
                "--strict",
            )
            self.assertEqual(res.returncode, 0, msg=res.stdout + res.stderr)

            qa_summary = json.loads((out_dir / "qa-summary.json").read_text(encoding="utf-8"))
            self.assertEqual(qa_summary["processed_sheets"], 2)
            self.assertEqual(len(qa_summary["missing_sheets"]), 8)
            self.assertEqual(qa_summary["summary"], {"total": 8, "pass": 8, "warn": 0, "fail": 0})

            manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["item_count"], 8)
            for item in manifest["items"]:
                self.assertTrue((out_dir / item["preview_file"]).is_file())

            self.assertTrue((out_dir / "qa" / "sheet_05_cafe_seating_2x2-contact.png").is_file())
            self.assertTrue((out_dir / "qa" / "sheet_10_new_chinese_female_2x2-contact.png").is_file())


if __name__ == "__main__":
    unittest.main()
