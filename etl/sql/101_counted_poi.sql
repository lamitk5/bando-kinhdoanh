-- View đếm điểm: OSM + Overture đã nhận + đóng góp đã duyệt.
-- Chạy sau mỗi lần nạp OSM hoặc nạp Overture.

UPDATE poi_overture AS o
SET accepted = true,
    skip_reason = NULL
WHERE o.skip_reason = 'osm_same_category_30m'
   OR o.skip_reason IS NULL;

UPDATE poi_overture AS o
SET accepted = false,
    skip_reason = 'osm_same_category_30m'
WHERE EXISTS (
    SELECT 1
    FROM poi AS p
    WHERE p.category = o.category
      AND ST_DWithin(p.geom::geography, o.geom::geography, 30)
);

DROP VIEW IF EXISTS counted_poi;

CREATE VIEW counted_poi AS
SELECT id, category, role, business_type, name, geom, 'osm'::text AS origin,
       osm_type, osm_id, district_id
FROM poi
UNION ALL
SELECT id, category, role, business_type, name, geom, 'overture'::text AS origin,
       NULL::text AS osm_type, NULL::bigint AS osm_id, district_id
FROM poi_overture
WHERE accepted
UNION ALL
SELECT c.id, c.category, c.role, c.business_type, c.name, c.geom, 'contribution'::text AS origin,
       NULL::text AS osm_type, NULL::bigint AS osm_id, d.id AS district_id
FROM poi_contribution AS c
JOIN district AS d ON d.osm_id = c.district_osm_id
WHERE c.status = 'approved'
  AND ST_Covers(d.geom, c.geom);

SELECT refresh_scoring_reference();
