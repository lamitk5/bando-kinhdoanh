-- Các lớp bản đồ bổ sung từ bộ dữ liệu đã thu.
-- TUYỆT ĐỐI KHÔNG ghi vào bảng poi hay view counted_poi.
-- Bảng layer_syt_pharmacy_ref chỉ dùng để đối chiếu độ phủ tham khảo.

CREATE TABLE IF NOT EXISTS layer_import_meta (
    layer_key text PRIMARY KEY,
    source_file text NOT NULL,
    feature_count integer NOT NULL,
    skipped_count integer NOT NULL DEFAULT 0,
    reference_only boolean NOT NULL DEFAULT false,
    note text NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS layer_grid_500m (
    cell_id text PRIMARY KEY,
    district text NOT NULL,
    area_in_districts_m2 double precision NOT NULL,
    pop_worldpop_2025 double precision NOT NULL DEFAULT 0,
    pop_density_km2 double precision NOT NULL DEFAULT 0,
    n_buildings integer NOT NULL DEFAULT 0,
    building_footprint_m2 double precision NOT NULL DEFAULT 0,
    dist_centroid_to_arterial_m double precision,
    geom geometry(MultiPolygon, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS layer_grid_500m_geom_gix
    ON layer_grid_500m USING GIST (geom);

CREATE TABLE IF NOT EXISTS layer_metro_stop (
    id bigserial PRIMARY KEY,
    line text NOT NULL,
    relation_id bigint,
    relation_name text,
    seq integer,
    node_id bigint,
    name text,
    public_transport text,
    railway text,
    old_district text,
    geom geometry(Point, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS layer_metro_stop_geom_gix
    ON layer_metro_stop USING GIST (geom);

CREATE TABLE IF NOT EXISTS layer_land_price_road (
    id bigserial PRIMARY KEY,
    osm_id bigint,
    name text,
    highway text,
    district text,
    n_segments integer NOT NULL DEFAULT 0,
    dat_o_vt1_max double precision,
    tmdv_vt1_max double precision,
    tmdv_vt1_median double precision,
    geom geometry(MultiLineString, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS layer_land_price_road_geom_gix
    ON layer_land_price_road USING GIST (geom);

CREATE TABLE IF NOT EXISTS layer_pt_route (
    id bigserial PRIMARY KEY,
    osm_id bigint,
    route text NOT NULL,
    ref text,
    name text,
    origin_stop text,
    dest_stop text,
    network text,
    operator text,
    n_stop_members integer NOT NULL DEFAULT 0,
    geom geometry(MultiLineString, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS layer_pt_route_geom_gix
    ON layer_pt_route USING GIST (geom);
CREATE INDEX IF NOT EXISTS layer_pt_route_route_ix
    ON layer_pt_route (route);

CREATE TABLE IF NOT EXISTS layer_syt_pharmacy_ref (
    id bigserial PRIMARY KEY,
    tt integer,
    name text,
    address text,
    old_district text,
    so_gcn text,
    geocode_method text,
    nearest_osm_overture_pharmacy_m double precision,
    name_match_within_400m boolean,
    geom geometry(Point, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS layer_syt_pharmacy_ref_geom_gix
    ON layer_syt_pharmacy_ref USING GIST (geom);
