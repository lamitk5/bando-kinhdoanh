package vn.bando.spatial.rent;

import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RentRepository {

    private final JdbcTemplate jdbc;

    public RentRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record RentRow(
            String source,
            String district,
            String category,
            String subject,
            String address,
            double priceVndMonth,
            Double areaM2,
            Double pricePerM2Vnd,
            String posted,
            String url,
            Double distanceM) {
    }

    public record DistrictStat(
            String district,
            int count,
            double minPrice,
            double q25Price,
            double medianPrice,
            double q75Price,
            double maxPrice,
            Double q25Ppm2,
            Double medianPpm2,
            Double q75Ppm2) {
    }

    public record PriceQuantiles(
            int count,
            double minPrice,
            double q25Price,
            double medianPrice,
            double q75Price,
            double maxPrice,
            Double q25Ppm2,
            Double medianPpm2,
            Double q75Ppm2) {
    }

    public boolean tableExists(String tableName) {
        String reg = jdbc.queryForObject("SELECT to_regclass(?)::text", String.class, tableName);
        return reg != null && !reg.isBlank();
    }

    public String findDistrict(double lon, double lat) {
        if (!tableExists("district")) {
            return null;
        }
        List<String> rows = jdbc.query(
                """
                SELECT replace(name, 'Quận ', '') AS short_name
                FROM district
                WHERE ST_Covers(geom, ST_SetSRID(ST_MakePoint(?, ?), 4326))
                LIMIT 1
                """,
                (rs, i) -> rs.getString("short_name"),
                lon, lat);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public PriceQuantiles radiusStats(double lon, double lat, int radiusMeters) {
        List<PriceQuantiles> rows = jdbc.query(
                """
                SELECT count(*) AS cnt,
                       min(price_vnd_month) AS min_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_vnd_month) AS q25_p,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_vnd_month) AS med_p,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_vnd_month) AS q75_p,
                       max(price_vnd_month) AS max_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q25_m2,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS med_m2,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q75_m2
                FROM rent_listing
                WHERE ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography, ?)
                """,
                (rs, i) -> {
                    int cnt = rs.getInt("cnt");
                    if (cnt == 0) {
                        return null;
                    }
                    return new PriceQuantiles(
                            cnt,
                            rs.getDouble("min_p"),
                            rs.getDouble("q25_p"),
                            rs.getDouble("med_p"),
                            rs.getDouble("q75_p"),
                            rs.getDouble("max_p"),
                            rs.getObject("q25_m2") == null ? null : rs.getDouble("q25_m2"),
                            rs.getObject("med_m2") == null ? null : rs.getDouble("med_m2"),
                            rs.getObject("q75_m2") == null ? null : rs.getDouble("q75_m2"));
                },
                lon, lat, radiusMeters);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public PriceQuantiles districtStats(String district) {
        List<PriceQuantiles> rows = jdbc.query(
                """
                SELECT count(*) AS cnt,
                       min(price_vnd_month) AS min_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_vnd_month) AS q25_p,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_vnd_month) AS med_p,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_vnd_month) AS q75_p,
                       max(price_vnd_month) AS max_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q25_m2,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS med_m2,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q75_m2
                FROM rent_listing
                WHERE district = ?
                """,
                (rs, i) -> {
                    int cnt = rs.getInt("cnt");
                    if (cnt == 0) {
                        return null;
                    }
                    return new PriceQuantiles(
                            cnt,
                            rs.getDouble("min_p"),
                            rs.getDouble("q25_p"),
                            rs.getDouble("med_p"),
                            rs.getDouble("q75_p"),
                            rs.getDouble("max_p"),
                            rs.getObject("q25_m2") == null ? null : rs.getDouble("q25_m2"),
                            rs.getObject("med_m2") == null ? null : rs.getDouble("med_m2"),
                            rs.getObject("q75_m2") == null ? null : rs.getDouble("q75_m2"));
                },
                district);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public List<RentRow> nearest(double lon, double lat, int limit) {
        return jdbc.query(
                """
                SELECT source, district, category, subject, address,
                       price_vnd_month, area_m2, price_per_m2_vnd, posted, url,
                       ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography) AS distance_m
                FROM rent_listing
                ORDER BY geom::geography <-> ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography
                LIMIT ?
                """,
                (rs, i) -> new RentRow(
                        rs.getString("source"),
                        rs.getString("district"),
                        rs.getString("category"),
                        rs.getString("subject"),
                        rs.getString("address"),
                        rs.getDouble("price_vnd_month"),
                        rs.getObject("area_m2") == null ? null : rs.getDouble("area_m2"),
                        rs.getObject("price_per_m2_vnd") == null ? null : rs.getDouble("price_per_m2_vnd"),
                        rs.getString("posted"),
                        rs.getString("url"),
                        rs.getDouble("distance_m")),
                lon, lat, lon, lat, limit);
    }

    public List<DistrictStat> summaryByDistrict() {
        if (!tableExists("rent_listing")) {
            return List.of();
        }
        return jdbc.query(
                """
                SELECT district,
                       count(*) AS cnt,
                       min(price_vnd_month) AS min_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_vnd_month) AS q25_p,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_vnd_month) AS med_p,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_vnd_month) AS q75_p,
                       max(price_vnd_month) AS max_p,
                       percentile_cont(0.25) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q25_m2,
                       percentile_cont(0.50) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS med_m2,
                       percentile_cont(0.75) WITHIN GROUP (ORDER BY price_per_m2_vnd) AS q75_m2
                FROM rent_listing
                GROUP BY district
                ORDER BY district
                """,
                (rs, i) -> new DistrictStat(
                        rs.getString("district"),
                        rs.getInt("cnt"),
                        rs.getDouble("min_p"),
                        rs.getDouble("q25_p"),
                        rs.getDouble("med_p"),
                        rs.getDouble("q75_p"),
                        rs.getDouble("max_p"),
                        rs.getObject("q25_m2") == null ? null : rs.getDouble("q25_m2"),
                        rs.getObject("med_m2") == null ? null : rs.getDouble("med_m2"),
                        rs.getObject("q75_m2") == null ? null : rs.getDouble("q75_m2")));
    }
}
