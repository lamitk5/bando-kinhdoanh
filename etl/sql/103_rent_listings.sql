-- Tin đăng giá chào thuê mặt bằng kinh doanh / nhà mặt phố.
-- TUYỆT ĐỐI KHÔNG ghi vào bảng poi hay view counted_poi.
-- Giá này là giá chào thuê từ tin đăng, không phải giá chốt hợp đồng hay ROI.

CREATE TABLE IF NOT EXISTS rent_import_meta (
    id integer PRIMARY KEY DEFAULT 1,
    source_file text NOT NULL,
    total_rows integer NOT NULL,
    clean_rows integer NOT NULL,
    skipped_rows integer NOT NULL,
    skip_breakdown_json text NOT NULL,
    note text NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rent_listing (
    id bigserial PRIMARY KEY,
    source text NOT NULL,
    listing_id text,
    district text NOT NULL,
    category text NOT NULL,
    subject text,
    address text,
    price_vnd_month double precision NOT NULL CHECK (price_vnd_month > 0),
    area_m2 double precision,
    price_per_m2_vnd double precision,
    geocode_method text,
    posted text,
    url text,
    accessed text,
    matched_street_norm text,
    geom geometry(Point, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS rent_listing_geom_gix
    ON rent_listing USING GIST (geom);
CREATE INDEX IF NOT EXISTS rent_listing_geog_gix
    ON rent_listing USING GIST ((geom::geography));
CREATE INDEX IF NOT EXISTS rent_listing_district_ix
    ON rent_listing (district);
