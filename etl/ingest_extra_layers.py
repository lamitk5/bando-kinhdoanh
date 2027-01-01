#!/usr/bin/env python3
"""Prepare and load supplementary map layers into isolated PostGIS tables.

Never touches `poi` or `counted_poi`.
`layer_syt_pharmacy_ref` is strictly reference-only for pharmacy coverage audit.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
WORK_DIR = ROOT / "data" / "work" / "layers"
SQL_SCHEMA = ROOT / "etl" / "sql" / "102_extra_layers.sql"

LAYER_FILES = {
    "grid_500m": Path("grid") / "grid_500m_features.geojson",
    "metro_stops": Path("round3") / "thesis-data-r3" / "transport" / "metro_2A_3_station_stops_osm.geojson",
    "land_price": Path("round3") / "thesis-data-r3" / "land_price" / "osm_roads_with_land_price_2026.geojson",
    "pt_routes": Path("round3") / "thesis-data-r3" / "transport" / "osm_pt_routes_hanoi.geojson",
    "syt_pharmacy_ref": Path("round3") / "thesis-data-r3" / "pharmacies" / "syt_cv6657_4districts_geocoded.geojson",
}

LAYER_META = {
    "grid_500m": {
        "reference_only": False,
        "note": "Lưới 500 m kết hợp WorldPop 2025 và mật độ công trình (Overture/Google/Microsoft/OSM).",
    },
    "metro_stops": {
        "reference_only": False,
        "note": "Ga và điểm dừng Metro tuyến 2A (Cát Linh–Hà Đông) và tuyến 3 (Nhổn–Ga Hà Nội) từ OSM.",
    },
    "land_price": {
        "reference_only": False,
        "note": "Đoạn đường OSM ghép bảng giá đất Hà Nội 2026 (NQ52), chỉ số TMDV VT1 trung vị (nghìn đ/m²).",
    },
    "pt_routes": {
        "reference_only": False,
        "note": "Tuyến vận tải công cộng OSM đi qua 4 quận nghiên cứu (passes_4districts = true).",
    },
    "syt_pharmacy_ref": {
        "reference_only": True,
        "note": "Danh sách nhà thuốc Sở Y tế Hà Nội (CV6657). CHỈ tham khảo đối chiếu, KHÔNG vào counted_poi.",
    },
}


def as_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def as_int(value: Any) -> int | None:
    num = as_float(value)
    return int(round(num)) if num is not None else None


def as_bool(value: Any) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in {"true", "1", "yes"}:
        return True
    if text in {"false", "0", "no"}:
        return False
    return None


def round_coords(obj: Any, precision: int = 5) -> Any:
    if isinstance(obj, list):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(obj[0]), precision), round(float(obj[1]), precision)]
        return [round_coords(item, precision) for item in obj]
    return obj


def to_multi_polygon(geom: dict[str, Any]) -> dict[str, Any] | None:
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords:
        return None
    if gtype == "Polygon":
        return {"type": "MultiPolygon", "coordinates": [coords]}
    if gtype == "MultiPolygon":
        return {"type": "MultiPolygon", "coordinates": coords}
    return None


def to_multi_linestring(geom: dict[str, Any]) -> dict[str, Any] | None:
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords:
        return None
    if gtype == "LineString":
        return {"type": "MultiLineString", "coordinates": [coords]}
    if gtype == "MultiLineString":
        return {"type": "MultiLineString", "coordinates": coords}
    return None


def write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def process_grid(source: Path, out_dir: Path) -> tuple[int, int]:
    raw = json.loads(source.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skipped = 0
    for feat in raw.get("features", []):
        geom = feat.get("geometry")
        mp = to_multi_polygon(geom) if geom else None
        if mp is None:
            skipped += 1
            continue
        p = feat.get("properties") or {}
        area_m2 = as_float(p.get("area_in_districts_m2")) or 0.0
        pop = as_float(p.get("pop_worldpop_2025")) or 0.0
        density = (pop / (area_m2 / 1_000_000.0)) if area_m2 > 0 else 0.0
        rows.append({
            "cell_id": p.get("cell_id") or "",
            "district": p.get("district") or "",
            "area_in_districts_m2": round(area_m2, 1),
            "pop_worldpop_2025": round(pop, 1),
            "pop_density_km2": round(density, 1),
            "n_buildings": as_int(p.get("n_buildings")) or 0,
            "building_footprint_m2": round(as_float(p.get("building_footprint_m2")) or 0.0, 1),
            "dist_centroid_to_arterial_m": "" if as_float(p.get("dist_centroid_to_arterial_m")) is None else round(as_float(p.get("dist_centroid_to_arterial_m")) or 0.0, 1),
            "geojson": json.dumps({"type": mp["type"], "coordinates": round_coords(mp["coordinates"], 6)}, separators=(",", ":")),
        })
    write_csv(
        out_dir / "grid_500m.csv",
        ["cell_id", "district", "area_in_districts_m2", "pop_worldpop_2025", "pop_density_km2",
         "n_buildings", "building_footprint_m2", "dist_centroid_to_arterial_m", "geojson"],
        rows,
    )
    return len(rows), skipped


def process_metro(source: Path, out_dir: Path) -> tuple[int, int]:
    raw = json.loads(source.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skipped = 0
    for feat in raw.get("features", []):
        geom = feat.get("geometry")
        if not geom or geom.get("type") != "Point" or not geom.get("coordinates"):
            skipped += 1
            continue
        lon, lat = float(geom["coordinates"][0]), float(geom["coordinates"][1])
        p = feat.get("properties") or {}
        rows.append({
            "line": p.get("line") or "",
            "relation_id": "" if as_int(p.get("relation_id")) is None else as_int(p.get("relation_id")),
            "relation_name": p.get("relation_name") or "",
            "seq": "" if as_int(p.get("seq")) is None else as_int(p.get("seq")),
            "node_id": "" if as_int(p.get("node_id")) is None else as_int(p.get("node_id")),
            "name": p.get("name") or "",
            "public_transport": p.get("public_transport") or "",
            "railway": p.get("railway") or "",
            "old_district": p.get("old_district") or "",
            "lon": round(lon, 6),
            "lat": round(lat, 6),
        })
    write_csv(
        out_dir / "metro_stops.csv",
        ["line", "relation_id", "relation_name", "seq", "node_id", "name",
         "public_transport", "railway", "old_district", "lon", "lat"],
        rows,
    )
    return len(rows), skipped


def process_land_price(source: Path, out_dir: Path) -> tuple[int, int]:
    raw = json.loads(source.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skipped = 0
    for feat in raw.get("features", []):
        geom = feat.get("geometry")
        ml = to_multi_linestring(geom) if geom else None
        if ml is None:
            skipped += 1
            continue
        p = feat.get("properties") or {}
        rows.append({
            "osm_id": "" if as_int(p.get("osm_id")) is None else as_int(p.get("osm_id")),
            "name": p.get("name") or "",
            "highway": p.get("highway") or "",
            "district": p.get("district") or "",
            "n_segments": as_int(p.get("n_segments")) or 0,
            "dat_o_vt1_max": "" if as_float(p.get("dat_o_vt1_max")) is None else round(as_float(p.get("dat_o_vt1_max")) or 0.0, 1),
            "tmdv_vt1_max": "" if as_float(p.get("tmdv_vt1_max")) is None else round(as_float(p.get("tmdv_vt1_max")) or 0.0, 1),
            "tmdv_vt1_median": "" if as_float(p.get("tmdv_vt1_median")) is None else round(as_float(p.get("tmdv_vt1_median")) or 0.0, 1),
            "geojson": json.dumps({"type": ml["type"], "coordinates": round_coords(ml["coordinates"], 5)}, separators=(",", ":")),
        })
    write_csv(
        out_dir / "land_price.csv",
        ["osm_id", "name", "highway", "district", "n_segments",
         "dat_o_vt1_max", "tmdv_vt1_max", "tmdv_vt1_median", "geojson"],
        rows,
    )
    return len(rows), skipped


def process_pt_routes(source: Path, out_dir: Path) -> tuple[int, int]:
    raw = json.loads(source.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skipped = 0
    for feat in raw.get("features", []):
        p = feat.get("properties") or {}
        if not p.get("passes_4districts"):
            continue
        geom = feat.get("geometry")
        ml = to_multi_linestring(geom) if geom else None
        if ml is None:
            skipped += 1
            continue
        rows.append({
            "osm_id": "" if as_int(p.get("osm_id")) is None else as_int(p.get("osm_id")),
            "route": p.get("route") or "",
            "ref": p.get("ref") or "",
            "name": p.get("name") or "",
            "origin_stop": p.get("from") or "",
            "dest_stop": p.get("to") or "",
            "network": p.get("network") or "",
            "operator": p.get("operator") or "",
            "n_stop_members": as_int(p.get("n_stop_members")) or 0,
            "geojson": json.dumps({"type": ml["type"], "coordinates": round_coords(ml["coordinates"], 5)}, separators=(",", ":")),
        })
    write_csv(
        out_dir / "pt_routes.csv",
        ["osm_id", "route", "ref", "name", "origin_stop", "dest_stop",
         "network", "operator", "n_stop_members", "geojson"],
        rows,
    )
    return len(rows), skipped


def process_syt_pharmacies(source: Path, out_dir: Path) -> tuple[int, int]:
    raw = json.loads(source.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skipped = 0
    for feat in raw.get("features", []):
        geom = feat.get("geometry")
        if not geom or geom.get("type") != "Point" or not geom.get("coordinates"):
            skipped += 1
            continue
        lon, lat = float(geom["coordinates"][0]), float(geom["coordinates"][1])
        p = feat.get("properties") or {}
        matched = as_bool(p.get("name_match_osm_overture_within_400m"))
        dist = as_float(p.get("nearest_osm_overture_pharmacy_m"))
        rows.append({
            "tt": "" if as_int(p.get("tt")) is None else as_int(p.get("tt")),
            "name": p.get("ten_co_so") or "",
            "address": p.get("dia_chi") or "",
            "old_district": p.get("old_district") or "",
            "so_gcn": p.get("so_gcn") or "",
            "geocode_method": p.get("geocode_method") or "",
            "nearest_osm_overture_pharmacy_m": "" if dist is None else round(dist, 1),
            "name_match_within_400m": "" if matched is None else ("true" if matched else "false"),
            "lon": round(lon, 6),
            "lat": round(lat, 6),
        })
    write_csv(
        out_dir / "syt_pharmacy_ref.csv",
        ["tt", "name", "address", "old_district", "so_gcn", "geocode_method",
         "nearest_osm_overture_pharmacy_m", "name_match_within_400m", "lon", "lat"],
        rows,
    )
    return len(rows), skipped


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


def load_into_postgres(work_dir: Path, report: dict[str, dict[str, Any]]) -> None:
    psql_exec(file_path=SQL_SCHEMA)

    if "grid_500m" in report:
        psql_exec("""
            DROP TABLE IF EXISTS stage_grid_500m;
            CREATE TABLE stage_grid_500m (
                cell_id text, district text, area_in_districts_m2 double precision,
                pop_worldpop_2025 double precision, pop_density_km2 double precision,
                n_buildings integer, building_footprint_m2 double precision,
                dist_centroid_to_arterial_m double precision, geojson text
            );
            TRUNCATE layer_grid_500m;
        """)
        psql_exec(
            sql="\\copy stage_grid_500m FROM STDIN WITH (FORMAT csv, HEADER true)",
            stdin_path=work_dir / "grid_500m.csv",
        )
        psql_exec("""
            INSERT INTO layer_grid_500m (
                cell_id, district, area_in_districts_m2, pop_worldpop_2025, pop_density_km2,
                n_buildings, building_footprint_m2, dist_centroid_to_arterial_m, geom
            )
            SELECT cell_id, district, area_in_districts_m2, pop_worldpop_2025, pop_density_km2,
                   n_buildings, building_footprint_m2, dist_centroid_to_arterial_m,
                   ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geojson), 4326))
            FROM stage_grid_500m;
            DROP TABLE stage_grid_500m;
        """)

    if "metro_stops" in report:
        psql_exec("""
            DROP TABLE IF EXISTS stage_metro_stop;
            CREATE TABLE stage_metro_stop (
                line text, relation_id bigint, relation_name text, seq integer,
                node_id bigint, name text, public_transport text, railway text,
                old_district text, lon double precision, lat double precision
            );
            TRUNCATE layer_metro_stop RESTART IDENTITY;
        """)
        psql_exec(
            sql="\\copy stage_metro_stop FROM STDIN WITH (FORMAT csv, HEADER true)",
            stdin_path=work_dir / "metro_stops.csv",
        )
        psql_exec("""
            INSERT INTO layer_metro_stop (
                line, relation_id, relation_name, seq, node_id, name,
                public_transport, railway, old_district, geom
            )
            SELECT line, relation_id, nullif(relation_name, ''), seq, node_id, nullif(name, ''),
                   nullif(public_transport, ''), nullif(railway, ''), nullif(old_district, ''),
                   ST_SetSRID(ST_MakePoint(lon, lat), 4326)
            FROM stage_metro_stop;
            DROP TABLE stage_metro_stop;
        """)

    if "land_price" in report:
        psql_exec("""
            DROP TABLE IF EXISTS stage_land_price;
            CREATE TABLE stage_land_price (
                osm_id bigint, name text, highway text, district text, n_segments integer,
                dat_o_vt1_max double precision, tmdv_vt1_max double precision,
                tmdv_vt1_median double precision, geojson text
            );
            TRUNCATE layer_land_price_road RESTART IDENTITY;
        """)
        psql_exec(
            sql="\\copy stage_land_price FROM STDIN WITH (FORMAT csv, HEADER true)",
            stdin_path=work_dir / "land_price.csv",
        )
        psql_exec("""
            INSERT INTO layer_land_price_road (
                osm_id, name, highway, district, n_segments,
                dat_o_vt1_max, tmdv_vt1_max, tmdv_vt1_median, geom
            )
            SELECT osm_id, nullif(name, ''), nullif(highway, ''), nullif(district, ''),
                   coalesce(n_segments, 0), dat_o_vt1_max, tmdv_vt1_max, tmdv_vt1_median,
                   ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geojson), 4326))
            FROM stage_land_price;
            DROP TABLE stage_land_price;
        """)

    if "pt_routes" in report:
        psql_exec("""
            DROP TABLE IF EXISTS stage_pt_route;
            CREATE TABLE stage_pt_route (
                osm_id bigint, route text, ref text, name text, origin_stop text,
                dest_stop text, network text, operator text, n_stop_members integer, geojson text
            );
            TRUNCATE layer_pt_route RESTART IDENTITY;
        """)
        psql_exec(
            sql="\\copy stage_pt_route FROM STDIN WITH (FORMAT csv, HEADER true)",
            stdin_path=work_dir / "pt_routes.csv",
        )
        psql_exec("""
            INSERT INTO layer_pt_route (
                osm_id, route, ref, name, origin_stop, dest_stop,
                network, operator, n_stop_members, geom
            )
            SELECT osm_id, route, nullif(ref, ''), nullif(name, ''), nullif(origin_stop, ''),
                   nullif(dest_stop, ''), nullif(network, ''), nullif(operator, ''),
                   coalesce(n_stop_members, 0),
                   ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geojson), 4326))
            FROM stage_pt_route;
            DROP TABLE stage_pt_route;
        """)

    if "syt_pharmacy_ref" in report:
        psql_exec("""
            DROP TABLE IF EXISTS stage_syt_pharmacy;
            CREATE TABLE stage_syt_pharmacy (
                tt integer, name text, address text, old_district text, so_gcn text,
                geocode_method text, nearest_osm_overture_pharmacy_m double precision,
                name_match_within_400m boolean, lon double precision, lat double precision
            );
            TRUNCATE layer_syt_pharmacy_ref RESTART IDENTITY;
        """)
        psql_exec(
            sql="\\copy stage_syt_pharmacy FROM STDIN WITH (FORMAT csv, HEADER true)",
            stdin_path=work_dir / "syt_pharmacy_ref.csv",
        )
        psql_exec("""
            INSERT INTO layer_syt_pharmacy_ref (
                tt, name, address, old_district, so_gcn, geocode_method,
                nearest_osm_overture_pharmacy_m, name_match_within_400m, geom
            )
            SELECT tt, nullif(name, ''), nullif(address, ''), nullif(old_district, ''),
                   nullif(so_gcn, ''), nullif(geocode_method, ''),
                   nearest_osm_overture_pharmacy_m, name_match_within_400m,
                   ST_SetSRID(ST_MakePoint(lon, lat), 4326)
            FROM stage_syt_pharmacy;
            DROP TABLE stage_syt_pharmacy;
        """)

    for key, info in report.items():
        psql_exec(f"""
            INSERT INTO layer_import_meta (layer_key, source_file, feature_count, skipped_count, reference_only, note, loaded_at)
            VALUES (
                {sql_literal(key)},
                {sql_literal(info["source_file"])},
                {int(info["feature_count"])},
                {int(info["skipped_count"])},
                {"true" if info["reference_only"] else "false"},
                {sql_literal(info["note"])},
                now()
            )
            ON CONFLICT (layer_key) DO UPDATE SET
                source_file = EXCLUDED.source_file,
                feature_count = EXCLUDED.feature_count,
                skipped_count = EXCLUDED.skipped_count,
                reference_only = EXCLUDED.reference_only,
                note = EXCLUDED.note,
                loaded_at = now();
        """)


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare/load extra map layers from dataset.")
    parser.add_argument(
        "--dataset-root",
        default=os.environ.get("DATASET_ROOT", str(ROOT / "dataset")),
        help="Path to collected dataset directory.",
    )
    parser.add_argument(
        "--out-dir",
        default=str(WORK_DIR),
        help="Directory for staged CSV files.",
    )
    parser.add_argument(
        "--export-only",
        action="store_true",
        help="Validate and write staged CSV files without connecting to Postgres.",
    )
    args = parser.parse_args()

    dataset_root = Path(args.dataset_root)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    processors = {
        "grid_500m": process_grid,
        "metro_stops": process_metro,
        "land_price": process_land_price,
        "pt_routes": process_pt_routes,
        "syt_pharmacy_ref": process_syt_pharmacies,
    }

    report: dict[str, dict[str, Any]] = {}
    for key, rel_path in LAYER_FILES.items():
        source = dataset_root / rel_path
        if not source.is_file():
            print(f"[SKIP] Thiếu file nguồn: {source}")
            continue
        count, skipped = processors[key](source, out_dir)
        meta = LAYER_META[key]
        report[key] = {
            "source_file": rel_path.as_posix(),
            "feature_count": count,
            "skipped_count": skipped,
            "reference_only": meta["reference_only"],
            "note": meta["note"],
        }
        print(f"[OK] {key}: {count} dòng (bỏ qua {skipped} không có hình học) -> {out_dir / (key + '.csv')}")

    if not report:
        print("Không tìm thấy lớp dữ liệu nào trong", dataset_root, file=sys.stderr)
        return 1

    manifest_path = out_dir / "layers_report.json"
    manifest_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Đã ghi báo cáo: {manifest_path}")

    if not args.export_only:
        load_into_postgres(out_dir, report)
        print("Đã nạp các lớp bổ sung vào PostGIS (không đụng poi hay counted_poi).")

    return 0


if __name__ == "__main__":
    sys.exit(main())
