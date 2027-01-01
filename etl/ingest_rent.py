#!/usr/bin/env python3
"""Clean and load commercial rent listings into isolated `rent_listing` table.

Uses `rent/rent_listings_matbang_nhamatpho_all_sources.csv` (asking prices only).
Excludes rows with missing/suspect prices, district mismatches, cross-source
duplicates, or out-of-range coordinates. Never touches `poi` or `counted_poi`.
"""
from __future__ import annotations

import argparse
import collections
import csv
import json
import os
import statistics
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
WORK_DIR = ROOT / "data" / "work" / "rent"
SQL_SCHEMA = ROOT / "etl" / "sql" / "103_rent_listings.sql"
REL_SOURCE = Path("rent") / "rent_listings_matbang_nhamatpho_all_sources.csv"
NOTE = "Giá chào thuê tổng hợp từ tin đăng (nhatot/chotot, homedy, muaban). Không phải giá chốt hợp đồng hay ROI."


def as_float(value: Any) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def quantile_stats(values: list[float]) -> dict[str, float] | None:
    if not values:
        return None
    ordered = sorted(values)
    n = len(ordered)
    return {
        "min": round(ordered[0]),
        "q25": round(ordered[n // 4]),
        "median": round(statistics.median(ordered)),
        "q75": round(ordered[(3 * n) // 4]),
        "max": round(ordered[-1]),
    }


def clean_csv(source: Path, out_dir: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    clean_rows: list[dict[str, Any]] = []
    skip_counts: collections.Counter[str] = collections.Counter()
    total_rows = 0

    with source.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            total_rows += 1
            flag = (row.get("quality_flag") or "").strip()
            if flag != "ok":
                skip_counts[f"quality:{flag or 'missing'}"] += 1
                continue
            if (row.get("address_district_mismatch") or "").strip().lower() == "true":
                skip_counts["address_district_mismatch"] += 1
                continue
            if (row.get("possible_cross_source_duplicate") or "").strip().lower() == "true":
                skip_counts["possible_cross_source_duplicate"] += 1
                continue
            price = as_float(row.get("price_vnd_month"))
            lat = as_float(row.get("lat"))
            lon = as_float(row.get("lon"))
            district = (row.get("district") or "").strip()
            if price is None or price <= 0:
                skip_counts["invalid_price"] += 1
                continue
            if lat is None or lon is None or not (105.0 <= lon <= 106.5 and 20.5 <= lat <= 21.5):
                skip_counts["invalid_geo"] += 1
                continue
            if not district:
                skip_counts["missing_district"] += 1
                continue
            area = as_float(row.get("area_m2"))
            ppm2 = as_float(row.get("price_per_m2_vnd"))
            if ppm2 is None and area is not None and area > 0:
                ppm2 = price / area
            if ppm2 is not None and (ppm2 < 10_000 or ppm2 > 5_000_000):
                # Chặn lỗi tách số diện tích (ví dụ "90m2" -> 902, "140-180m2" -> 1401802).
                area = None
                ppm2 = None
                skip_counts["ppm2_cleared_suspect_area"] += 1
            clean_rows.append({
                "source": (row.get("source") or "").strip(),
                "listing_id": (row.get("listing_id") or "").strip(),
                "district": district,
                "category": (row.get("category") or "").strip(),
                "subject": (row.get("subject") or "").strip(),
                "address": (row.get("address") or "").strip(),
                "price_vnd_month": round(price),
                "area_m2": "" if area is None else round(area, 1),
                "price_per_m2_vnd": "" if ppm2 is None else round(ppm2),
                "geocode_method": (row.get("geocode_method") or "").strip(),
                "posted": (row.get("posted") or "").strip(),
                "url": (row.get("url") or "").strip(),
                "accessed": (row.get("accessed") or "").strip(),
                "matched_street_norm": (row.get("matched_street_norm") or "").strip(),
                "lon": round(lon, 6),
                "lat": round(lat, 6),
            })

    clean_csv_path = out_dir / "rent_listings_clean.csv"
    fieldnames = [
        "source", "listing_id", "district", "category", "subject", "address",
        "price_vnd_month", "area_m2", "price_per_m2_vnd", "geocode_method",
        "posted", "url", "accessed", "matched_street_norm", "lon", "lat",
    ]
    with clean_csv_path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(clean_rows)

    by_district: dict[str, dict[str, list[float]]] = collections.defaultdict(lambda: {"price": [], "ppm2": []})
    for row in clean_rows:
        by_district[row["district"]]["price"].append(float(row["price_vnd_month"]))
        if row["price_per_m2_vnd"] != "":
            by_district[row["district"]]["ppm2"].append(float(row["price_per_m2_vnd"]))

    summary = {
        "source_file": REL_SOURCE.as_posix(),
        "total_rows": total_rows,
        "clean_rows": len(clean_rows),
        "skipped_rows": total_rows - len(clean_rows),
        "skip_breakdown": dict(sorted(skip_counts.items())),
        "note": NOTE,
        "by_district": {
            district: {
                "count": len(vals["price"]),
                "price_vnd_month": quantile_stats(vals["price"]),
                "price_per_m2_vnd": quantile_stats(vals["ppm2"]),
            }
            for district, vals in sorted(by_district.items())
        },
    }
    (out_dir / "rent_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return clean_rows, summary


def psql_exec(sql: str | None = None, file_path: Path | None = None, stdin_path: Path | None = None) -> None:
    env = os.environ.copy()
    env.setdefault("PGHOST", "127.0.0.1")
    env.setdefault("PGPORT", "5432")
    env.setdefault("PGUSER", "bando")
    env.setdefault("PGPASSWORD", "bando")
    env.setdefault("PGDATABASE", "bando")
    cmd = ["psql", "-v", "ON_ERROR_STOP=1"]
    if file_path is not None:
        cmd.extend(["-f", str(file_path)])
    elif sql is not None:
        cmd.extend(["-c", sql])
    if stdin_path is not None:
        with stdin_path.open("r", encoding="utf-8") as handle:
            subprocess.run(cmd, check=True, env=env, stdin=handle)
    else:
        subprocess.run(cmd, check=True, env=env)


def sql_literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def load_db(work_dir: Path, summary: dict[str, Any]) -> None:
    psql_exec(file_path=SQL_SCHEMA)
    psql_exec("""
        DROP TABLE IF EXISTS stage_rent_listing;
        CREATE TABLE stage_rent_listing (
            source text, listing_id text, district text, category text,
            subject text, address text, price_vnd_month double precision,
            area_m2 double precision, price_per_m2_vnd double precision,
            geocode_method text, posted text, url text, accessed text,
            matched_street_norm text, lon double precision, lat double precision
        );
        TRUNCATE rent_listing RESTART IDENTITY;
    """)
    psql_exec(
        sql="\\copy stage_rent_listing FROM STDIN WITH (FORMAT csv, HEADER true)",
        stdin_path=work_dir / "rent_listings_clean.csv",
    )
    psql_exec("""
        INSERT INTO rent_listing (
            source, listing_id, district, category, subject, address,
            price_vnd_month, area_m2, price_per_m2_vnd, geocode_method,
            posted, url, accessed, matched_street_norm, geom
        )
        SELECT source, nullif(listing_id, ''), district, category,
               nullif(subject, ''), nullif(address, ''),
               price_vnd_month, area_m2, price_per_m2_vnd,
               nullif(geocode_method, ''), nullif(posted, ''), nullif(url, ''),
               nullif(accessed, ''), nullif(matched_street_norm, ''),
               ST_SetSRID(ST_MakePoint(lon, lat), 4326)
        FROM stage_rent_listing;
        DROP TABLE stage_rent_listing;
    """)
    psql_exec(f"""
        INSERT INTO rent_import_meta (
            id, source_file, total_rows, clean_rows, skipped_rows,
            skip_breakdown_json, note, loaded_at
        )
        VALUES (
            1,
            {sql_literal(summary["source_file"])},
            {int(summary["total_rows"])},
            {int(summary["clean_rows"])},
            {int(summary["skipped_rows"])},
            {sql_literal(json.dumps(summary["skip_breakdown"], ensure_ascii=False))},
            {sql_literal(summary["note"])},
            now()
        )
        ON CONFLICT (id) DO UPDATE SET
            source_file = EXCLUDED.source_file,
            total_rows = EXCLUDED.total_rows,
            clean_rows = EXCLUDED.clean_rows,
            skipped_rows = EXCLUDED.skipped_rows,
            skip_breakdown_json = EXCLUDED.skip_breakdown_json,
            note = EXCLUDED.note,
            loaded_at = now();
    """)


def main() -> int:
    parser = argparse.ArgumentParser(description="Clean and load rent listings into Postgres.")
    parser.add_argument(
        "--dataset-root",
        default=os.environ.get("DATASET_ROOT", str(ROOT / "dataset")),
    )
    parser.add_argument("--out-dir", default=str(WORK_DIR))
    parser.add_argument("--export-only", action="store_true")
    args = parser.parse_args()

    source = Path(args.dataset_root) / REL_SOURCE
    if not source.is_file():
        print(f"Thiếu file nguồn: {source}", file=sys.stderr)
        return 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    _, summary = clean_csv(source, out_dir)
    print(f"[OK] Làm sạch tin thuê: {summary['clean_rows']}/{summary['total_rows']} dòng (bỏ {summary['skipped_rows']})")
    for reason, cnt in summary["skip_breakdown"].items():
        print(f"  - {reason}: {cnt}")
    print(f"Đã ghi báo cáo: {out_dir / 'rent_summary.json'}")

    if not args.export_only:
        load_db(out_dir, summary)
        print("Đã nạp rent_listing vào PostGIS.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
