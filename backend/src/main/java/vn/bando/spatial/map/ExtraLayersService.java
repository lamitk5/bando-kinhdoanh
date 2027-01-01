package vn.bando.spatial.map;

import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class ExtraLayersService {

    static final Set<String> VALID_ROUTES = Set.of("bus", "subway", "train");

    private final ExtraLayersRepository repository;
    private final ObjectMapper mapper;

    public ExtraLayersService(ExtraLayersRepository repository, ObjectMapper mapper) {
        this.repository = repository;
        this.mapper = mapper;
    }

    public ObjectNode summary() {
        ObjectNode body = mapper.createObjectNode();
        body.put("counted_in_poi", false);
        body.put("note", "Tất cả lớp bổ sung nằm ở bảng riêng, không thay đổi poi hay counted_poi.");
        ArrayNode layers = body.putArray("layers");
        var metas = repository.meta();
        for (ExtraLayersRepository.LayerMeta meta : metas) {
            layers.addObject()
                    .put("layer_key", meta.layerKey())
                    .put("source_file", meta.sourceFile())
                    .put("feature_count", meta.featureCount())
                    .put("skipped_count", meta.skippedCount())
                    .put("reference_only", meta.referenceOnly())
                    .put("note", meta.note());
        }
        body.put("loaded", !metas.isEmpty());
        return body;
    }

    public ObjectNode grid500m() {
        ObjectNode fc = newFeatureCollection("grid_500m", false, "Đơn vị pop_density_km2 là người/km² từ WorldPop 2025.");
        ArrayNode features = (ArrayNode) fc.get("features");
        for (ExtraLayersRepository.GridCell cell : repository.grid500m()) {
            ObjectNode feature = features.addObject();
            feature.put("type", "Feature");
            feature.set("geometry", parseGeom(cell.geoJson(), "grid_500m"));
            ObjectNode props = feature.putObject("properties");
            props.put("cell_id", cell.cellId());
            props.put("district", cell.district());
            props.put("area_in_districts_m2", cell.areaM2());
            props.put("pop_worldpop_2025", cell.popWorldpop2025());
            props.put("pop_density_km2", cell.popDensityKm2());
            props.put("n_buildings", cell.nBuildings());
            props.put("building_footprint_m2", cell.buildingFootprintM2());
            putNullableDouble(props, "dist_centroid_to_arterial_m", cell.distCentroidToArterialM());
        }
        fc.put("count", features.size());
        return fc;
    }

    public ObjectNode metroStops() {
        ObjectNode fc = newFeatureCollection("metro_stops", false, "Ga và điểm dừng Metro 2A & 3 trích từ OSM.");
        ArrayNode features = (ArrayNode) fc.get("features");
        for (ExtraLayersRepository.MetroStop stop : repository.metroStops()) {
            ObjectNode feature = features.addObject();
            feature.put("type", "Feature");
            ObjectNode geom = feature.putObject("geometry");
            geom.put("type", "Point");
            geom.putArray("coordinates").add(stop.lon()).add(stop.lat());
            ObjectNode props = feature.putObject("properties");
            props.put("line", stop.line());
            putNullableInt(props, "seq", stop.seq());
            putNullableLong(props, "node_id", stop.nodeId());
            putNullableString(props, "name", stop.name());
            putNullableString(props, "old_district", stop.oldDistrict());
        }
        fc.put("count", features.size());
        return fc;
    }

    public ObjectNode landPriceRoads(Double west, Double south, Double east, Double north) {
        validateOptionalBounds(west, south, east, north);
        ObjectNode fc = newFeatureCollection("land_price", false, "Đơn vị tmdv_vt1_median là nghìn đồng/m² (bảng giá đất Hà Nội 2026, NQ52).");
        ArrayNode features = (ArrayNode) fc.get("features");
        for (ExtraLayersRepository.LandPriceRoad road : repository.landPriceRoads(west, south, east, north)) {
            ObjectNode feature = features.addObject();
            feature.put("type", "Feature");
            feature.set("geometry", parseGeom(road.geoJson(), "land_price"));
            ObjectNode props = feature.putObject("properties");
            putNullableLong(props, "osm_id", road.osmId());
            putNullableString(props, "name", road.name());
            putNullableString(props, "highway", road.highway());
            putNullableString(props, "district", road.district());
            props.put("n_segments", road.nSegments());
            putNullableDouble(props, "dat_o_vt1_max", road.datOVt1Max());
            putNullableDouble(props, "tmdv_vt1_max", road.tmdvVt1Max());
            putNullableDouble(props, "tmdv_vt1_median", road.tmdvVt1Median());
        }
        fc.put("count", features.size());
        return fc;
    }

    public ObjectNode ptRoutes(String routeFilter) {
        String normalized = null;
        if (routeFilter != null && !routeFilter.isBlank()) {
            normalized = routeFilter.trim().toLowerCase();
            if (!VALID_ROUTES.contains(normalized)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "route chỉ nhận bus, subway hoặc train");
            }
        }
        ObjectNode fc = newFeatureCollection("pt_routes", false, "Tuyến vận tải công cộng OSM đi qua 4 quận nghiên cứu (đã đơn giản hóa hình học).");
        ArrayNode features = (ArrayNode) fc.get("features");
        for (ExtraLayersRepository.PtRoute route : repository.ptRoutes(normalized)) {
            ObjectNode feature = features.addObject();
            feature.put("type", "Feature");
            feature.set("geometry", parseGeom(route.geoJson(), "pt_routes"));
            ObjectNode props = feature.putObject("properties");
            putNullableLong(props, "osm_id", route.osmId());
            props.put("route", route.route());
            putNullableString(props, "ref", route.ref());
            putNullableString(props, "name", route.name());
            putNullableString(props, "origin_stop", route.originStop());
            putNullableString(props, "dest_stop", route.destStop());
            putNullableString(props, "operator", route.operator());
            props.put("n_stop_members", route.nStopMembers());
        }
        fc.put("count", features.size());
        return fc;
    }

    public ObjectNode sytPharmacyRef(Double west, Double south, Double east, Double north) {
        validateOptionalBounds(west, south, east, north);
        ObjectNode fc = newFeatureCollection("syt_pharmacy_ref", true, "CHỈ tham khảo đối chiếu độ phủ với nhà thuốc OSM/Overture. KHÔNG vào counted_poi.");
        fc.put("counted_in_poi", false);
        ArrayNode features = (ArrayNode) fc.get("features");
        for (ExtraLayersRepository.SytPharmacyRef row : repository.sytPharmacyRef(west, south, east, north)) {
            ObjectNode feature = features.addObject();
            feature.put("type", "Feature");
            ObjectNode geom = feature.putObject("geometry");
            geom.put("type", "Point");
            geom.putArray("coordinates").add(row.lon()).add(row.lat());
            ObjectNode props = feature.putObject("properties");
            putNullableInt(props, "tt", row.tt());
            putNullableString(props, "name", row.name());
            putNullableString(props, "address", row.address());
            putNullableString(props, "old_district", row.oldDistrict());
            putNullableString(props, "so_gcn", row.soGcn());
            putNullableString(props, "geocode_method", row.geocodeMethod());
            putNullableDouble(props, "nearest_osm_overture_pharmacy_m", row.nearestPharmacyM());
            putNullableBoolean(props, "name_match_within_400m", row.nameMatchWithin400m());
        }
        fc.put("count", features.size());
        return fc;
    }

    private ObjectNode newFeatureCollection(String key, boolean referenceOnly, String note) {
        ObjectNode fc = mapper.createObjectNode();
        fc.put("type", "FeatureCollection");
        fc.put("layer_key", key);
        fc.put("reference_only", referenceOnly);
        fc.put("note", note);
        fc.putArray("features");
        return fc;
    }

    private com.fasterxml.jackson.databind.JsonNode parseGeom(String geoJson, String layerKey) {
        try {
            return mapper.readTree(geoJson);
        } catch (JsonProcessingException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Hình học lớp " + layerKey + " không đọc được", exception);
        }
    }

    private static void validateOptionalBounds(Double west, Double south, Double east, Double north) {
        boolean any = west != null || south != null || east != null || north != null;
        boolean all = west != null && south != null && east != null && north != null;
        if (any && !all) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần gửi đủ west, south, east, north hoặc bỏ hết");
        }
        if (all && (!(south < north) || !(west < east)
                || south < -90 || north > 90 || west < -180 || east > 180)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Khung bản đồ không hợp lệ");
        }
    }

    private static void putNullableString(ObjectNode node, String field, String value) {
        if (value == null) node.putNull(field); else node.put(field, value);
    }

    private static void putNullableDouble(ObjectNode node, String field, Double value) {
        if (value == null) node.putNull(field); else node.put(field, value);
    }

    private static void putNullableInt(ObjectNode node, String field, Integer value) {
        if (value == null) node.putNull(field); else node.put(field, value);
    }

    private static void putNullableLong(ObjectNode node, String field, Long value) {
        if (value == null) node.putNull(field); else node.put(field, value);
    }

    private static void putNullableBoolean(ObjectNode node, String field, Boolean value) {
        if (value == null) node.putNull(field); else node.put(field, value);
    }
}
