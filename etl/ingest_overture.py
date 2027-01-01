#!/usr/bin/env python3
"""Load Overture places into poi_overture for the four study districts.

Keeps OSM rows in poi. Prefers dataset/overture/pois_merged_osm_overture.csv when
that collected file is present. Otherwise downloads Overture Maps places for the
study bbox. Does not read the dataset 9,045 OSM POI file.
"""
from __future__ import annotations

import csv
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

DATASET_CSV = ROOT / "dataset" / "overture" / "pois_merged_osm_overture.csv"
WORK_CSV = ROOT / "data" / "work" / "overture_places.csv"
SQL_FILE = ROOT / "etl" / "sql" / "100_overture.sql"
RELEASE = os.environ.get("OVERTURE_RELEASE", "2026-12-16.0")

CAFE = {
    "cafe", "coffee_shop", "tea_room", "bubble_tea_shop", "cafeteria", "internet_cafe",
}
PHARMACY = {"pharmacy", "drugstore"}
CONVENIENCE = {"convenience_store"}
EDUCATION = {
    "school", "elementary_school", "middle_school", "high_school", "private_school",
    "public_school", "preschool", "day_care_preschool", "college_university",
    "kindergarten",
}
OFFICE = {"corporate_or_business_office", "government_office"}
APARTMENTS = {"service_apartment", "condominium", "apartment_or_condo"}
HOSPITAL = {"hospital"}
CLINIC = {
    "clinic", "doctors_office", "pediatric_clinic", "dental_clinic",
    "vision_or_eye_care_clinic", "fertility_clinic",
    "behavioral_or_mental_health_clinic",
}
TRANSIT_STATION = {"train_station", "bus_station", "railway_station"}
TRANSIT_STOP = {"bus_stop", "tram_stop"}
SKIP_A4_A7 = {
    "shopping_mall", "market", "farmers_market", "public_market", "flea_market",
    "night_market", "park", "national_park", "dog_park", "church", "temple",
    "mosque", "pagoda", "place_of_worship",
}


def map_taxonomy(taxonomy: str | None) -> str | None:
    value = (taxonomy or "").strip().lower()
    if not value or value in SKIP_A4_A7:
        return None
    if value in CAFE:
        return "cafe_drink"
    if value in PHARMACY:
        return "pharmacy"
    if value in CONVENIENCE:
        return "convenience"
    if value in EDUCATION:
        return "education"
    if value in OFFICE:
        return "office"
    if value in APARTMENTS:
        return "apartments"
    if value in HOSPITAL:
        return "hospital"
    if value in CLINIC:
        return "clinic"
    if value in TRANSIT_STATION:
        return "transit_station"
    if value in TRANSIT_STOP:
        return "transit_stop"
    return None


def psql(sql: str | None = None, file: Path | None = None) -> None:
    env = os.environ.copy()
    env["PGPASSWORD"] = "bando"
    cmd = ["psql", "-h", "127.0.0.1", "-U", "bando", "-d", "bando", "-v", "ON_ERROR_STOP=1"]
    if file is not None:
        cmd.extend(["-f", str(file)])
        subprocess.run(cmd, check=True, env=env)
        return
    subprocess.run(cmd, check=True, env=env, input=sql, text=True)


def district_bbox() -> tuple[float, float, float, float]:
    env = os.environ.copy()
    env["PGPASSWORD"] = "bando"
    out = subprocess.check_output(
        [
            "psql", "-h", "127.0.0.1", "-U", "bando", "-d", "bando", "-At", "-c",
            "SELECT ST_XMin(ST_Extent(geom)), ST_YMin(ST_Extent(geom)), "
            "ST_XMax(ST_Extent(geom)), ST_YMax(ST_Extent(geom)) FROM district;",
        ],
        env=env,
        text=True,
    ).strip()
    west, south, east, north = (float(part) for part in out.split("|"))
    return west, south, east, north


def download_overture(path: Path) -> None:
    import duckdb

    west, south, east, north = district_bbox()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs;")
    con.execute("SET s3_region='us-west-2';")
    con.execute(
        f"""
        COPY (
            SELECT
                id AS overture_id,
                names.primary AS name,
                taxonomy.primary AS taxonomy,
                basic_category,
                confidence,
                operating_status,
                ST_X(geometry) AS lon,
                ST_Y(geometry) AS lat
            FROM read_parquet(
                's3://overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/*',
                hive_partitioning=1
            )
            WHERE bbox.xmin BETWEEN {west} AND {east}
              AND bbox.ymin BETWEEN {south} AND {north}
        ) TO '{path.as_posix()}' (HEADER, DELIMITER ',');
        """
    )


def load_dataset_csv(source: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with source.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = [name.lower() for name in (reader.fieldnames or [])]
        rows = list(reader)
    dest_fields = [
        "overture_id", "name", "taxonomy", "basic_category", "confidence",
        "operating_status", "lon", "lat", "mapped_category",
    ]
    with dest.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=dest_fields)
        writer.writeheader()
        for raw in rows:
            row = {key.lower(): value for key, value in raw.items()}
            group = (row.get("group") or row.get("category") or row.get("nhom") or "").strip().upper()
            detail = (row.get("detail") or row.get("taxonomy") or row.get("category_detail") or "").strip()
            mapped = {
                "C1": "cafe_drink",
                "C2": "pharmacy",
                "C3": "convenience",
                "A1": "education",
                "A2": "office",
                "A5": "apartments",
            }.get(group)
            if group == "A3":
                mapped = "hospital" if "hospital" in detail.lower() or "bệnh viện" in detail.lower() else "clinic"
            elif group == "A6":
                lowered = detail.lower()
                if any(token in lowered for token in ("station", "ga ", "bến xe", "bus_station")):
                    mapped = "transit_station"
                elif any(token in lowered for token in ("stop", "điểm dừng", "bus_stop")):
                    mapped = "transit_stop"
                else:
                    mapped = None
            elif group in {"A4", "A7"}:
                mapped = None
            if mapped is None:
                mapped = map_taxonomy(detail or row.get("basic_category"))
            lon = row.get("lon") or row.get("lng") or row.get("longitude") or row.get("x")
            lat = row.get("lat") or row.get("latitude") or row.get("y")
            if not lon or not lat:
                continue
            writer.writerow({
                "overture_id": row.get("overture_id") or row.get("id") or row.get("gers_id") or "",
                "name": row.get("name") or "",
                "taxonomy": detail or row.get("taxonomy") or group,
                "basic_category": row.get("basic_category") or group,
                "confidence": row.get("confidence") or row.get("overture_confidence") or "",
                "operating_status": row.get("operating_status") or "",
                "lon": lon,
                "lat": lat,
                "mapped_category": mapped or "",
            })


def normalize_download(source: Path, dest: Path) -> None:
    dest_fields = [
        "overture_id", "name", "taxonomy", "basic_category", "confidence",
        "operating_status", "lon", "lat", "mapped_category",
    ]
    with source.open(encoding="utf-8", newline="") as handle, dest.open("w", encoding="utf-8", newline="") as out:
        reader = csv.DictReader(handle)
        writer = csv.DictWriter(out, fieldnames=dest_fields)
        writer.writeheader()
        for row in reader:
            status = (row.get("operating_status") or "").strip().lower()
            if status == "permanently_closed":
                continue
            mapped = map_taxonomy(row.get("taxonomy") or row.get("basic_category"))
            writer.writerow({
                "overture_id": row.get("overture_id") or "",
                "name": row.get("name") or "",
                "taxonomy": row.get("taxonomy") or "",
                "basic_category": row.get("basic_category") or "",
                "confidence": row.get("confidence") or "",
                "operating_status": row.get("operating_status") or "",
                "lon": row.get("lon") or "",
                "lat": row.get("lat") or "",
                "mapped_category": mapped or "",
            })


def main() -> int:
    WORK_CSV.parent.mkdir(parents=True, exist_ok=True)
    raw_csv = ROOT / "data" / "work" / "overture_places_raw.csv"
    if DATASET_CSV.is_file():
        print(f"Đọc file đã thu {DATASET_CSV}")
        load_dataset_csv(DATASET_CSV, WORK_CSV)
    else:
        print("Không thấy dataset/overture/pois_merged_osm_overture.csv; tải Overture Maps places.")
        download_overture(raw_csv)
        normalize_download(raw_csv, WORK_CSV)

    psql(
        """
        DROP TABLE IF EXISTS overture_stage;
        CREATE TABLE overture_stage (
            overture_id text,
            name text,
            taxonomy text,
            basic_category text,
            confidence text,
            operating_status text,
            lon double precision,
            lat double precision,
            mapped_category text
        );
        """
    )
    env = os.environ.copy()
    env["PGPASSWORD"] = "bando"
    with WORK_CSV.open(encoding="utf-8") as handle:
        subprocess.run(
            [
                "psql", "-h", "127.0.0.1", "-U", "bando", "-d", "bando", "-v", "ON_ERROR_STOP=1",
                "-c",
                "\\copy overture_stage FROM STDIN WITH (FORMAT csv, HEADER true)",
            ],
            check=True,
            env=env,
            stdin=handle,
        )
    psql(file=SQL_FILE)
    psql(file=ROOT / "etl" / "sql" / "101_counted_poi.sql")
    subprocess.run(["redis-cli", "EVAL",
                    "local keys = {}; for _, pattern in ipairs({'spatial:summary:*', 'spatial:buffer:*'}) do for _, key in ipairs(redis.call('keys', pattern)) do table.insert(keys, key) end end; for _, key in ipairs(keys) do redis.call('del', key) end; return #keys",
                    "0"], check=True)
    print("Nạp Overture xong.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
