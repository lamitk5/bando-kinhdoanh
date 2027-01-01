package vn.bando.spatial.map;

import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ExtraLayersRepository {

    private final JdbcTemplate jdbc;

    public ExtraLayersRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record LayerMeta(
            String layerKey,
            String sourceFile,
            int featureCount,
            int skippedCount,
            boolean referenceOnly,
            String note) {
    }

    public record GridCell(
            String cellId,
            String district,
            double areaM2,
            double popWorldpop2025,
            double popDensityKm2,
            int nBuildings,
            double buildingFootprintM2,
            Double distCentroidToArterialM,
            String geoJson) {
    }

    public record MetroStop(
            String line,
            Integer seq,
            Long nodeId,
            String name,
            String oldDistrict,
            double lat,
            double lon) {
    }

    public record LandPriceRoad(
            Long osmId,
            String name,
            String highway,
            String district,
            int nSegments,
            Double datOVt1Max,
            Double tmdvVt1Max,
            Double tmdvVt1Median,
            String geoJson) {
    }

    public record PtRoute(
            Long osmId,
            String route,
            String ref,
            String name,
            String originStop,
            String destStop,
            String operator,
            int nStopMembers,
            String geoJson) {
    }

    public record SytPharmacyRef(
            Integer tt,
            String name,
            String address,
            String oldDistrict,
            String soGcn,
            String geocodeMethod,
            Double nearestPharmacyM,
            Boolean nameMatchWithin400m,
            double lat,
            double lon) {
    }

    public boolean tableExists(String tableName) {
        String reg = jdbc.queryForObject("SELECT to_regclass(?)::text", String.class, tableName);
        return reg != null && !reg.isBlank();
    }

    public List<LayerMeta> meta() {
        if (!tableExists("layer_import_meta")) {
            return List.of();
        }
        return jdbc.query(
                """
                SELECT layer_key, source_file, feature_count, skipped_count, reference_only, note
                FROM layer_import_meta
                ORDER BY layer_key
                """,
                (rs, row) -> new LayerMeta(
                        rs.getString("layer_key"),
                        rs.getString("source_file"),
                        rs.getInt("feature_count"),
                        rs.getInt("skipped_count"),
                        rs.getBoolean("reference_only"),
                        rs.getString("note")));
    }

    public List<GridCell> grid500m() {
        if (!tableExists("layer_grid_500m")) {
            return List.of();
        }
        return jdbc.query(
                """
                SELECT cell_id, district, area_in_districts_m2, pop_worldpop_2025, pop_density_km2,
                       n_buildings, building_footprint_m2, dist_centroid_to_arterial_m,
                       ST_AsGeoJSON(geom, 6) AS geojson
                FROM layer_grid_500m
                ORDER BY cell_id
                """,
                (rs, row) -> new GridCell(
                        rs.getString("cell_id"),
                        rs.getString("district"),
                        rs.getDouble("area_in_districts_m2"),
                        rs.getDouble("pop_worldpop_2025"),
                        rs.getDouble("pop_density_km2"),
                        rs.getInt("n_buildings"),
                        rs.getDouble("building_footprint_m2"),
                        rs.getObject("dist_centroid_to_arterial_m") == null ? null : rs.getDouble("dist_centroid_to_arterial_m"),
                        rs.getString("geojson")));
    }

    public List<MetroStop> metroStops() {
        if (!tableExists("layer_metro_stop")) {
            return List.of();
        }
        return jdbc.query(
                """
                SELECT line, seq, node_id, name, old_district, ST_Y(geom) AS lat, ST_X(geom) AS lon
                FROM layer_metro_stop
                ORDER BY line, seq NULLS LAST, id
                """,
                (rs, row) -> new MetroStop(
                        rs.getString("line"),
                        rs.getObject("seq") == null ? null : rs.getInt("seq"),
                        rs.getObject("node_id") == null ? null : rs.getLong("node_id"),
                        rs.getString("name"),
                        rs.getString("old_district"),
                        rs.getDouble("lat"),
                        rs.getDouble("lon")));
    }

    public List<LandPriceRoad> landPriceRoads(Double west, Double south, Double east, Double north) {
        if (!tableExists("layer_land_price_road")) {
            return List.of();
        }
        if (west != null && south != null && east != null && north != null) {
            return jdbc.query(
                    """
                    SELECT osm_id, name, highway, district, n_segments,
                           dat_o_vt1_max, tmdv_vt1_max, tmdv_vt1_median,
                           ST_AsGeoJSON(geom, 5) AS geojson
                    FROM layer_land_price_road
                    WHERE geom && ST_MakeEnvelope(?, ?, ?, ?, 4326)
                    ORDER BY tmdv_vt1_median DESC NULLS LAST, id
                    """,
                    (rs, row) -> new LandPriceRoad(
                            rs.getObject("osm_id") == null ? null : rs.getLong("osm_id"),
                            rs.getString("name"),
                            rs.getString("highway"),
                            rs.getString("district"),
                            rs.getInt("n_segments"),
                            rs.getObject("dat_o_vt1_max") == null ? null : rs.getDouble("dat_o_vt1_max"),
                            rs.getObject("tmdv_vt1_max") == null ? null : rs.getDouble("tmdv_vt1_max"),
                            rs.getObject("tmdv_vt1_median") == null ? null : rs.getDouble("tmdv_vt1_median"),
                            rs.getString("geojson")),
                    west, south, east, north);
        }
        return jdbc.query(
                """
                SELECT osm_id, name, highway, district, n_segments,
                       dat_o_vt1_max, tmdv_vt1_max, tmdv_vt1_median,
                       ST_AsGeoJSON(geom, 5) AS geojson
                FROM layer_land_price_road
                ORDER BY tmdv_vt1_median DESC NULLS LAST, id
                """,
                (rs, row) -> new LandPriceRoad(
                        rs.getObject("osm_id") == null ? null : rs.getLong("osm_id"),
                        rs.getString("name"),
                        rs.getString("highway"),
                        rs.getString("district"),
                        rs.getInt("n_segments"),
                        rs.getObject("dat_o_vt1_max") == null ? null : rs.getDouble("dat_o_vt1_max"),
                        rs.getObject("tmdv_vt1_max") == null ? null : rs.getDouble("tmdv_vt1_max"),
                        rs.getObject("tmdv_vt1_median") == null ? null : rs.getDouble("tmdv_vt1_median"),
                        rs.getString("geojson")));
    }

    public List<PtRoute> ptRoutes(String routeFilter) {
        if (!tableExists("layer_pt_route")) {
            return List.of();
        }
        if (routeFilter != null && !routeFilter.isBlank()) {
            return jdbc.query(
                    """
                    SELECT osm_id, route, ref, name, origin_stop, dest_stop, operator, n_stop_members,
                           ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, 0.00015), 5) AS geojson
                    FROM layer_pt_route
                    WHERE route = ?
                    ORDER BY route, ref NULLS LAST, id
                    """,
                    (rs, row) -> new PtRoute(
                            rs.getObject("osm_id") == null ? null : rs.getLong("osm_id"),
                            rs.getString("route"),
                            rs.getString("ref"),
                            rs.getString("name"),
                            rs.getString("origin_stop"),
                            rs.getString("dest_stop"),
                            rs.getString("operator"),
                            rs.getInt("n_stop_members"),
                            rs.getString("geojson")),
                    routeFilter);
        }
        return jdbc.query(
                """
                SELECT osm_id, route, ref, name, origin_stop, dest_stop, operator, n_stop_members,
                       ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, 0.00015), 5) AS geojson
                FROM layer_pt_route
                ORDER BY route, ref NULLS LAST, id
                """,
                (rs, row) -> new PtRoute(
                        rs.getObject("osm_id") == null ? null : rs.getLong("osm_id"),
                        rs.getString("route"),
                        rs.getString("ref"),
                        rs.getString("name"),
                        rs.getString("origin_stop"),
                        rs.getString("dest_stop"),
                        rs.getString("operator"),
                        rs.getInt("n_stop_members"),
                        rs.getString("geojson")));
    }

    public List<SytPharmacyRef> sytPharmacyRef(Double west, Double south, Double east, Double north) {
        if (!tableExists("layer_syt_pharmacy_ref")) {
            return List.of();
        }
        if (west != null && south != null && east != null && north != null) {
            return jdbc.query(
                    """
                    SELECT tt, name, address, old_district, so_gcn, geocode_method,
                           nearest_osm_overture_pharmacy_m, name_match_within_400m,
                           ST_Y(geom) AS lat, ST_X(geom) AS lon
                    FROM layer_syt_pharmacy_ref
                    WHERE geom && ST_MakeEnvelope(?, ?, ?, ?, 4326)
                    ORDER BY tt NULLS LAST, id
                    """,
                    (rs, row) -> new SytPharmacyRef(
                            rs.getObject("tt") == null ? null : rs.getInt("tt"),
                            rs.getString("name"),
                            rs.getString("address"),
                            rs.getString("old_district"),
                            rs.getString("so_gcn"),
                            rs.getString("geocode_method"),
                            rs.getObject("nearest_osm_overture_pharmacy_m") == null ? null : rs.getDouble("nearest_osm_overture_pharmacy_m"),
                            rs.getObject("name_match_within_400m") == null ? null : rs.getBoolean("name_match_within_400m"),
                            rs.getDouble("lat"),
                            rs.getDouble("lon")),
                    west, south, east, north);
        }
        return jdbc.query(
                """
                SELECT tt, name, address, old_district, so_gcn, geocode_method,
                       nearest_osm_overture_pharmacy_m, name_match_within_400m,
                       ST_Y(geom) AS lat, ST_X(geom) AS lon
                FROM layer_syt_pharmacy_ref
                ORDER BY tt NULLS LAST, id
                """,
                (rs, row) -> new SytPharmacyRef(
                        rs.getObject("tt") == null ? null : rs.getInt("tt"),
                        rs.getString("name"),
                        rs.getString("address"),
                        rs.getString("old_district"),
                        rs.getString("so_gcn"),
                        rs.getString("geocode_method"),
                        rs.getObject("nearest_osm_overture_pharmacy_m") == null ? null : rs.getDouble("nearest_osm_overture_pharmacy_m"),
                        rs.getObject("name_match_within_400m") == null ? null : rs.getBoolean("name_match_within_400m"),
                        rs.getDouble("lat"),
                        rs.getDouble("lon")));
    }
}
