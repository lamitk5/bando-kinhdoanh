-- Điểm Overture bổ sung. Không ghi đè bảng poi OpenStreetMap.
-- A4 và A7 không vào điểm hút. Nhà thuốc SYT không nằm trong bảng này.

CREATE TABLE IF NOT EXISTS poi_overture (
    id bigserial PRIMARY KEY,
    overture_id text,
    name text,
    taxonomy text,
    basic_category text,
    confidence double precision,
    category text NOT NULL CHECK (category IN (
        'education', 'office', 'apartments', 'hospital', 'clinic',
        'transit_station', 'transit_stop',
        'cafe_drink', 'pharmacy', 'convenience'
    )),
    role text NOT NULL CHECK (role IN ('attractor', 'competitor')),
    business_type text,
    district_id bigint NOT NULL REFERENCES district (id),
    geom geometry(Point, 4326) NOT NULL,
    accepted boolean NOT NULL DEFAULT true,
    skip_reason text
);

CREATE INDEX IF NOT EXISTS poi_overture_geom_gix
    ON poi_overture USING GIST (geom);
CREATE INDEX IF NOT EXISTS poi_overture_geog_gix
    ON poi_overture USING GIST ((geom::geography));

TRUNCATE poi_overture RESTART IDENTITY;

INSERT INTO poi_overture (
    overture_id, name, taxonomy, basic_category, confidence,
    category, role, business_type, district_id, geom, accepted, skip_reason
)
SELECT
    nullif(trim(s.overture_id), ''),
    nullif(trim(s.name), ''),
    s.taxonomy,
    s.basic_category,
    CASE WHEN s.confidence ~ '^[0-9]+(\\.[0-9]+)?$' THEN s.confidence::double precision END,
    s.mapped_category,
    CASE WHEN s.mapped_category IN ('cafe_drink', 'pharmacy', 'convenience') THEN 'competitor' ELSE 'attractor' END,
    CASE WHEN s.mapped_category IN ('cafe_drink', 'pharmacy', 'convenience') THEN s.mapped_category END,
    d.id,
    ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326),
    true,
    NULL
FROM overture_stage AS s
JOIN district AS d
  ON ST_Covers(d.geom, ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326))
WHERE s.mapped_category IN (
        'education', 'office', 'apartments', 'hospital', 'clinic',
        'transit_station', 'transit_stop',
        'cafe_drink', 'pharmacy', 'convenience'
    )
  AND s.lon BETWEEN 102 AND 110
  AND s.lat BETWEEN 8 AND 24;

-- Cùng luật 30 m với file gộp: bỏ điểm Overture trùng hạng với một POI OSM.
UPDATE poi_overture AS o
SET accepted = false,
    skip_reason = 'osm_same_category_30m'
WHERE o.accepted
  AND EXISTS (
      SELECT 1
      FROM poi AS p
      WHERE p.category = o.category
        AND ST_DWithin(p.geom::geography, o.geom::geography, 30)
  );

DROP TABLE IF EXISTS overture_stage;
