import { Fill, RegularShape, Stroke, Style, Circle } from "ol/style";

export const EXTRA_LAYER_DEFS = [
  { key: "grid_500m", label: "Lưới dân số & công trình 500 m (WorldPop 2025)" },
  { key: "land_price", label: "Bảng giá đất đường phố 2026 (NQ52, TMDV VT1)" },
  { key: "pt_routes", label: "Tuyến vận tải công cộng qua 4 quận (OSM)" },
  { key: "metro_stops", label: "Ga / điểm dừng Metro 2A & 3 (OSM)" },
  { key: "syt_pharmacy_ref", label: "Nhà thuốc SYT đối chiếu (chỉ tham khảo)" }
];

export const GRID_METRICS = [
  ["pop_density_km2", "Mật độ dân số (người/km²)"],
  ["n_buildings", "Số công trình"],
  ["dist_centroid_to_arterial_m", "Khoảng cách trục chính (m)"]
];

export const PT_ROUTE_FILTERS = [
  ["", "Tất cả (buýt, metro, tàu)"],
  ["subway", "Metro (subway)"],
  ["train", "Tàu (train)"],
  ["bus", "Xe buýt (bus)"]
];

export function gridStyle(feature, metric) {
  const val = Number(feature.get(metric));
  if (!Number.isFinite(val)) {
    return new Style({
      fill: new Fill({ color: "rgba(148, 163, 184, 0.15)" }),
      stroke: new Stroke({ color: "rgba(100, 116, 139, 0.35)", width: 0.6 })
    });
  }
  let color = "rgba(254, 243, 199, 0.35)";
  if (metric === "pop_density_km2") {
    if (val >= 50000) color = "rgba(49, 46, 129, 0.62)";
    else if (val >= 30000) color = "rgba(79, 70, 229, 0.50)";
    else if (val >= 15000) color = "rgba(129, 140, 248, 0.42)";
    else if (val >= 5000) color = "rgba(199, 210, 254, 0.38)";
    else color = "rgba(238, 242, 255, 0.30)";
  } else if (metric === "n_buildings") {
    if (val >= 800) color = "rgba(124, 45, 18, 0.62)";
    else if (val >= 500) color = "rgba(194, 65, 12, 0.50)";
    else if (val >= 250) color = "rgba(249, 115, 22, 0.40)";
    else if (val >= 80) color = "rgba(253, 186, 116, 0.35)";
    else color = "rgba(255, 237, 213, 0.28)";
  } else {
    if (val >= 600) color = "rgba(185, 28, 28, 0.52)";
    else if (val >= 350) color = "rgba(234, 88, 12, 0.42)";
    else if (val >= 150) color = "rgba(250, 204, 21, 0.36)";
    else color = "rgba(16, 185, 129, 0.32)";
  }
  return new Style({
    fill: new Fill({ color }),
    stroke: new Stroke({ color: "rgba(71, 85, 105, 0.35)", width: 0.6 })
  });
}

export function landPriceStyle(feature) {
  const val = Number(feature.get("tmdv_vt1_median"));
  let color = "#64748b";
  let width = 2;
  if (Number.isFinite(val)) {
    if (val >= 75000) { color = "#b91c1c"; width = 3.5; }
    else if (val >= 50000) { color = "#d97706"; width = 3; }
    else if (val >= 30000) { color = "#0d9488"; width = 2.5; }
    else { color = "#2563eb"; width = 2; }
  }
  return new Style({ stroke: new Stroke({ color, width }) });
}

export function ptRouteStyle(feature) {
  const route = feature.get("route");
  if (route === "subway") {
    return new Style({ stroke: new Stroke({ color: "#0284c7", width: 3.5 }) });
  }
  if (route === "train") {
    return new Style({ stroke: new Stroke({ color: "#334155", width: 3, lineDash: [8, 5] }) });
  }
  return new Style({ stroke: new Stroke({ color: "rgba(126, 34, 206, 0.38)", width: 1.4 }) });
}

export function metroStopStyle(feature) {
  const line = feature.get("line");
  const fill = line === "T2A" ? "#16a34a" : "#0284c7";
  return new Style({
    image: new Circle({
      radius: 6,
      fill: new Fill({ color: fill }),
      stroke: new Stroke({ color: "#ffffff", width: 2 })
    })
  });
}

export function sytPharmacyStyle(feature) {
  const matched = feature.get("name_match_within_400m") === true;
  return new Style({
    image: new RegularShape({
      points: 4,
      radius: 5.5,
      angle: Math.PI / 4,
      fill: new Fill({ color: matched ? "rgba(225, 29, 72, 0.35)" : "rgba(225, 29, 72, 0.85)" }),
      stroke: new Stroke({ color: "#9f1239", width: 1.4 })
    })
  });
}

export function formatHoverFeature(feature) {
  const layer = feature.get("extra_layer");
  if (layer === "grid_500m") {
    const dist = feature.get("dist_centroid_to_arterial_m");
    return `Ô ${feature.get("cell_id")} (${feature.get("district")}): ${Math.round(feature.get("pop_density_km2") || 0).toLocaleString("vi-VN")} người/km², ${feature.get("n_buildings") || 0} công trình, cách trục chính ${dist == null ? "—" : Math.round(dist) + " m"}.`;
  }
  if (layer === "land_price") {
    const med = feature.get("tmdv_vt1_median");
    const max = feature.get("tmdv_vt1_max");
    return `Đường ${feature.get("name") || "không tên"} (${feature.get("district") || ""}): TMDV VT1 trung vị ${med == null ? "—" : Math.round(med).toLocaleString("vi-VN")} nghìn đ/m² (max ${max == null ? "—" : Math.round(max).toLocaleString("vi-VN")}).`;
  }
  if (layer === "metro_stops") {
    return `Metro ${feature.get("line")}: ${feature.get("name") || "không tên"} (${feature.get("old_district") || ""}).`;
  }
  if (layer === "pt_routes") {
    return `Tuyến ${feature.get("route")} ${feature.get("ref") || ""}: ${feature.get("name") || "không tên"}.`;
  }
  if (layer === "syt_pharmacy_ref") {
    const nearest = feature.get("nearest_osm_overture_pharmacy_m");
    const matched = feature.get("name_match_within_400m") === true ? "khớp tên ≤400 m" : "chưa khớp tên";
    return `SYT tham khảo: ${feature.get("name") || "không tên"} (${feature.get("old_district") || ""}) — ${matched}, gần nhất ${nearest == null ? "—" : Math.round(nearest) + " m"}.`;
  }
  return "";
}

export default function ExtraLayersPanel({
  enabled,
  onToggle,
  gridMetric,
  onGridMetricChange,
  ptFilter,
  onPtFilterChange,
  layerCounts,
  layerNote,
  hoverText
}) {
  return (
    <section className="mt-4 border-t border-stone-200 pt-3">
      <h2 className="text-lg font-semibold">Lớp bản đồ bổ sung</h2>
      <p className="text-sm text-stone-600">
        Bật riêng từng lớp từ bảng dữ liệu bổ sung. Nhà thuốc SYT chỉ để đối chiếu tham khảo, không tính vào <code>counted_poi</code> hay điểm AHP.
      </p>
      <div className="mt-2 space-y-1.5 text-sm">
        {EXTRA_LAYER_DEFS.map(def => (
          <label key={def.key} className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={Boolean(enabled[def.key])}
              onChange={event => onToggle(def.key, event.target.checked)}
            />
            <span>
              {def.label}
              {layerCounts[def.key] !== undefined && (
                <span className="ml-1 text-stone-500">({layerCounts[def.key]})</span>
              )}
            </span>
          </label>
        ))}
      </div>

      {enabled.grid_500m && (
        <div className="mt-2 text-sm">
          <label className="block" htmlFor="grid-metric">Chỉ số tô màu lưới 500 m</label>
          <select
            id="grid-metric"
            className="mt-1 border border-stone-300 bg-white px-2 py-1"
            value={gridMetric}
            onChange={event => onGridMetricChange(event.target.value)}
          >
            {GRID_METRICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <p className="mt-1 text-xs text-stone-500">
            {gridMetric === "pop_density_km2" && "Nhạt → tím đậm: <5k, 5–15k, 15–30k, 30–50k, ≥50k người/km²."}
            {gridMetric === "n_buildings" && "Nhạt → nâu đậm: <80, 80–250, 250–500, 500–800, ≥800 công trình."}
            {gridMetric === "dist_centroid_to_arterial_m" && "Xanh → vàng → cam → đỏ: <150, 150–350, 350–600, ≥600 m."}
          </p>
        </div>
      )}

      {enabled.land_price && (
        <p className="mt-2 text-xs text-stone-500">
          Bảng giá đất TMDV VT1 (nghìn đ/m²): xanh dương &lt;30k, xanh ngọc 30–50k, cam 50–75k, đỏ ≥75k.
        </p>
      )}

      {enabled.pt_routes && (
        <div className="mt-2 text-sm">
          <label className="block" htmlFor="pt-route-filter">Lọc loại tuyến</label>
          <select
            id="pt-route-filter"
            className="mt-1 border border-stone-300 bg-white px-2 py-1"
            value={ptFilter}
            onChange={event => onPtFilterChange(event.target.value)}
          >
            {PT_ROUTE_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <p className="mt-1 text-xs text-stone-500">Xanh dương: Metro; xám nét đứt: tàu; tím nhạt: xe buýt.</p>
        </div>
      )}

      {enabled.metro_stops && (
        <p className="mt-2 text-xs text-stone-500">Ga Metro: xanh lá tuyến 2A, xanh dương tuyến 3.</p>
      )}

      {enabled.syt_pharmacy_ref && (
        <p className="mt-2 text-xs text-rose-800">
          Hình thoi hồng: nhạt = đã khớp tên OSM/Overture ≤400 m; đậm = chưa khớp tên. Không cộng vào đối thủ.
        </p>
      )}

      {layerNote && <p className="mt-2 text-sm text-stone-600">{layerNote}</p>}
      {hoverText && <p className="mt-1 rounded bg-stone-100 px-2 py-1 text-xs text-stone-800">{hoverText}</p>}
    </section>
  );
}
