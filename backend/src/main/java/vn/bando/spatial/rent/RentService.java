package vn.bando.spatial.rent;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class RentService {

    static final String NOTE =
            "Giá chào thuê tổng hợp từ tin đăng (nhatot/chotot, homedy, muaban). Không phải giá chốt hợp đồng hay ROI.";
    static final int MIN_SAMPLE_COUNT = 5;

    private final RentRepository repository;
    private final ObjectMapper mapper;

    public RentService(RentRepository repository, ObjectMapper mapper) {
        this.repository = repository;
        this.mapper = mapper;
    }

    public ObjectNode summary() {
        ObjectNode body = mapper.createObjectNode();
        var rows = repository.summaryByDistrict();
        body.put("loaded", !rows.isEmpty());
        body.put("note", NOTE);
        ArrayNode districts = body.putArray("districts");
        int total = 0;
        for (RentRepository.DistrictStat row : rows) {
            total += row.count();
            ObjectNode item = districts.addObject();
            item.put("district", row.district());
            item.put("count", row.count());
            item.putObject("price_vnd_month")
                    .put("min", Math.round(row.minPrice()))
                    .put("q25", Math.round(row.q25Price()))
                    .put("median", Math.round(row.medianPrice()))
                    .put("q75", Math.round(row.q75Price()))
                    .put("max", Math.round(row.maxPrice()));
            ObjectNode ppm2 = item.putObject("price_per_m2_vnd");
            putRounded(ppm2, "q25", row.q25Ppm2());
            putRounded(ppm2, "median", row.medianPpm2());
            putRounded(ppm2, "q75", row.q75Ppm2());
        }
        body.put("total_clean_listings", total);
        return body;
    }

    public ObjectNode suggest(double lat, double lon, int radiusM) {
        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tọa độ không hợp lệ");
        }
        if (radiusM < 100 || radiusM > 5000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "radius_m chỉ nhận từ 100 đến 5000");
        }
        ObjectNode body = mapper.createObjectNode();
        body.put("lat", lat);
        body.put("lon", lon);
        body.put("note", NOTE);
        if (!repository.tableExists("rent_listing")) {
            body.put("loaded", false);
            body.put("scope", "none");
            body.put("count", 0);
            body.put("message", "Chưa nạp bảng rent_listing. Chạy etl/ingest_rent.py trước.");
            body.putArray("samples");
            return body;
        }
        body.put("loaded", true);

        String district = repository.findDistrict(lon, lat);
        if (district == null) {
            body.putNull("district");
        } else {
            body.put("district", district);
        }

        String scope = "none";
        int usedRadius = radiusM;
        RentRepository.PriceQuantiles stats = repository.radiusStats(lon, lat, radiusM);
        if (stats != null && stats.count() >= MIN_SAMPLE_COUNT) {
            scope = radiusM + "m";
        } else if (radiusM < 1000) {
            RentRepository.PriceQuantiles widened = repository.radiusStats(lon, lat, 1000);
            if (widened != null && widened.count() >= MIN_SAMPLE_COUNT) {
                stats = widened;
                usedRadius = 1000;
                scope = "1000m";
            }
        }
        if (scope.equals("none") && district != null) {
            RentRepository.PriceQuantiles byDistrict = repository.districtStats(district);
            if (byDistrict != null) {
                stats = byDistrict;
                scope = "district";
            }
        }

        body.put("scope", scope);
        body.put("radius_m", usedRadius);
        if (stats == null) {
            body.put("count", 0);
            body.putNull("price_vnd_month");
            body.putNull("price_per_m2_vnd");
        } else {
            body.put("count", stats.count());
            body.putObject("price_vnd_month")
                    .put("min", Math.round(stats.minPrice()))
                    .put("q25", Math.round(stats.q25Price()))
                    .put("median", Math.round(stats.medianPrice()))
                    .put("q75", Math.round(stats.q75Price()))
                    .put("max", Math.round(stats.maxPrice()));
            ObjectNode ppm2 = body.putObject("price_per_m2_vnd");
            putRounded(ppm2, "q25", stats.q25Ppm2());
            putRounded(ppm2, "median", stats.medianPpm2());
            putRounded(ppm2, "q75", stats.q75Ppm2());
        }

        ArrayNode samples = body.putArray("samples");
        for (RentRepository.RentRow row : repository.nearest(lon, lat, 5)) {
            ObjectNode item = samples.addObject();
            item.put("source", row.source());
            item.put("district", row.district());
            item.put("category", row.category());
            putString(item, "subject", row.subject());
            putString(item, "address", row.address());
            item.put("price_vnd_month", Math.round(row.priceVndMonth()));
            putDouble(item, "area_m2", row.areaM2());
            putRounded(item, "price_per_m2_vnd", row.pricePerM2Vnd());
            putString(item, "posted", row.posted());
            putString(item, "url", row.url());
            if (row.distanceM() != null) {
                item.put("distance_m", Math.round(row.distanceM()));
            } else {
                item.putNull("distance_m");
            }
        }
        return body;
    }

    private static void putString(ObjectNode node, String key, String value) {
        if (value == null) node.putNull(key); else node.put(key, value);
    }

    private static void putDouble(ObjectNode node, String key, Double value) {
        if (value == null) node.putNull(key); else node.put(key, value);
    }

    private static void putRounded(ObjectNode node, String key, Double value) {
        if (value == null) node.putNull(key); else node.put(key, Math.round(value));
    }
}
