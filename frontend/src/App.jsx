import { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  Download,
  Loader2,
  MapPinned,
  PanelRightOpen,
  Radar,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X
} from "lucide-react";
import Map from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import Heatmap from "ol/layer/Heatmap";
import XYZ from "ol/source/XYZ";
import VectorSource from "ol/source/Vector";
import Cluster from "ol/source/Cluster";
import GeoJSON from "ol/format/GeoJSON";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import LineString from "ol/geom/LineString";
import { fromLonLat, toLonLat } from "ol/proj";
import { Circle, Fill, Stroke, Style, Text } from "ol/style";
import "ol/ol.css";

const CATEGORIES = [
  ["cafe_drink", "Cà phê / đồ uống"],
  ["pharmacy", "Nhà thuốc"],
  ["convenience", "Cửa hàng tiện lợi"],
  ["education", "Trường học"],
  ["office", "Văn phòng"],
  ["apartments", "Chung cư"],
  ["hospital", "Bệnh viện"],
  ["clinic", "Phòng khám"],
  ["transit_station", "Ga"],
  ["transit_stop", "Điểm dừng"]
];

const BUSINESSES = CATEGORIES.slice(0, 3);
const RENT = 25000000;
const ATTRACTOR = "#10b981";
const COMPETITOR = "#f97316";
const SITE_COLORS = ["#4f46e5", "#0f766e", "#ea580c"];
const LIST_LABEL = {
  listed_both: "còn ở cả 2024-08-05 và 2026-07-10",
  listed_2026_only: "còn ở bản 2026-07-10",
  listed_2024_only: "chỉ có ở bản 2024-08-05",
  not_in_saved_lists: "không khớp danh sách đã lưu"
};
const COUNT_KEYS = ["motorcycle", "car", "person", "utility_pole", "tree", "sign_blocking_visibility"];
const COUNT_LABEL = {
  motorcycle: "Xe máy",
  car: "Ô tô",
  person: "Người",
  utility_pole: "Cột điện",
  tree: "Cây",
  sign_blocking_visibility: "Biển che tầm nhìn"
};

function geodesicCircle(lon, lat, meters) {
  const earth = 6378137;
  const step = meters / earth;
  const lat1 = lat * Math.PI / 180;
  const lon1 = lon * Math.PI / 180;
  const coords = [];
  for (let i = 0; i <= 64; i += 1) {
    const bearing = 2 * Math.PI * i / 64;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(step) + Math.cos(lat1) * Math.sin(step) * Math.cos(bearing));
    const lon2 = lon1 + Math.atan2(
      Math.sin(bearing) * Math.sin(step) * Math.cos(lat1),
      Math.cos(step) - Math.sin(lat1) * Math.sin(lat2)
    );
    coords.push(fromLonLat([lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]));
  }
  return new LineString(coords);
}

function ring(lon, lat, meters, color, dashed) {
  const feature = new Feature({ geometry: geodesicCircle(lon, lat, meters) });
  feature.setStyle(new Style({
    stroke: new Stroke({ color, width: meters === 500 ? 2.5 : 1.75, lineDash: dashed ? [7, 6] : undefined })
  }));
  return feature;
}

function markerStyle(index) {
  return new Style({
    image: new Circle({
      radius: 12,
      fill: new Fill({ color: SITE_COLORS[index] || "#4f46e5" }),
      stroke: new Stroke({ color: "#ffffff", width: 2 })
    }),
    text: new Text({
      text: String(index + 1),
      fill: new Fill({ color: "#ffffff" }),
      font: "700 12px 'Be Vietnam Pro', sans-serif"
    })
  });
}

function clusterStyle(color) {
  return feature => {
    const members = feature.get("features") || [];
    if (members.length > 1) {
      return new Style({
        image: new Circle({
          radius: Math.min(22, 12 + Math.log(members.length) * 3),
          fill: new Fill({ color }),
          stroke: new Stroke({ color: "#ffffff", width: 2 })
        }),
        text: new Text({
          text: String(members.length),
          fill: new Fill({ color: "#ffffff" }),
          font: "600 11px 'Be Vietnam Pro', sans-serif"
        })
      });
    }
    return new Style({
      image: new Circle({
        radius: 6,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: "#ffffff", width: 1.5 })
      })
    });
  };
}

async function readJson(response) {
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.message || String(response.status));
  }
  return body;
}

function renumber(list) {
  return list.map((site, index) => ({ ...site, label: "Điểm " + (index + 1) }));
}

export default function App() {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const sources = useRef(null);
  const layersRef = useRef(null);
  const chartRef = useRef(null);
  const canvasRef = useRef(null);
  const [business, setBusiness] = useState("cafe_drink");
  const [sites, setSites] = useState([]);
  const [pointStatus, setPointStatus] = useState({ count: null, truncated: false, message: "" });
  const [pointsBusy, setPointsBusy] = useState(false);
  const [compareNote, setCompareNote] = useState("");
  const [compareBusy, setCompareBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [radar, setRadar] = useState(null);
  const [compareBody, setCompareBody] = useState(null);
  const [category, setCategory] = useState("cafe_drink");
  const [placeName, setPlaceName] = useState("");
  const [submitter, setSubmitter] = useState("");
  const [reviewToken, setReviewToken] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [contributionNote, setContributionNote] = useState("");
  const [lastContribution, setLastContribution] = useState(null);
  const [toast, setToast] = useState("");
  const [photoNote, setPhotoNote] = useState("");
  const [photoRows, setPhotoRows] = useState([]);
  const [photoExtra, setPhotoExtra] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [backtestNote, setBacktestNote] = useState("");
  const [backtest, setBacktest] = useState(null);
  const [backtestBusy, setBacktestBusy] = useState(false);
  const [reference, setReference] = useState(null);
  const [reviewers, setReviewers] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [tab, setTab] = useState("analyze");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [showAttractors, setShowAttractors] = useState(true);
  const [showCompetitors, setShowCompetitors] = useState(true);
  const [showRings, setShowRings] = useState(true);
  const [showHeat, setShowHeat] = useState(true);
  const sitesRef = useRef([]);
  const businessRef = useRef(business);

  useEffect(() => { sitesRef.current = sites; }, [sites]);
  useEffect(() => { businessRef.current = business; }, [business]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const siteSource = new VectorSource();
    const markerSource = new VectorSource();
    const attractorSource = new VectorSource();
    const competitorSource = new VectorSource();
    const heatSource = new VectorSource();
    const districtSource = new VectorSource();
    const attractorCluster = new Cluster({ distance: 40, minDistance: 16, source: attractorSource });
    const competitorCluster = new Cluster({ distance: 40, minDistance: 16, source: competitorSource });
    sources.current = {
      siteSource,
      markerSource,
      attractorSource,
      competitorSource,
      attractorCluster,
      competitorCluster,
      heatSource,
      districtSource
    };
    const attractorLayer = new VectorLayer({ source: attractorCluster, style: clusterStyle(ATTRACTOR) });
    const competitorLayer = new VectorLayer({ source: competitorCluster, style: clusterStyle(COMPETITOR) });
    const heatLayer = new Heatmap({ source: heatSource, blur: 18, radius: 12, weight: feature => feature.get("weight") });
    const ringLayer = new VectorLayer({ source: siteSource });
    const markerLayer = new VectorLayer({ source: markerSource });
    layersRef.current = { attractorLayer, competitorLayer, heatLayer, ringLayer };
    const map = new Map({
      target: mapElement.current,
      layers: [
        new TileLayer({
          className: "ol-layer basemap",
          source: new XYZ({
            url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            maxZoom: 19,
            attributions: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          })
        }),
        new VectorLayer({
          source: districtSource,
          style: new Style({
            stroke: new Stroke({ color: "#4f46e5", width: 2 }),
            fill: new Fill({ color: "rgba(79, 70, 229, 0.04)" })
          })
        }),
        heatLayer,
        attractorLayer,
        competitorLayer,
        ringLayer,
        markerLayer
      ],
      view: new View({ center: fromLonLat([105.80, 21.03]), zoom: 12 })
    });
    const applyClusterDistance = () => {
      const distance = map.getView().getZoom() >= 15 ? 0 : 40;
      attractorCluster.setDistance(distance);
      competitorCluster.setDistance(distance);
    };
    map.on("moveend", applyClusterDistance);
    map.on("click", event => {
      const current = sitesRef.current;
      if (current.length >= 3) {
        setCompareNote("Đã đủ 3 mặt bằng. Xóa bớt một điểm để chọn vị trí khác.");
        return;
      }
      const lonLat = toLonLat(event.coordinate);
      const next = current.concat({ label: "Điểm " + (current.length + 1), lon: lonLat[0], lat: lonLat[1] });
      sitesRef.current = next;
      setSites(next);
      setRadar(null);
      setCompareBody(null);
    });
    map.updateSize();
    mapRef.current = map;
    fetch("/api/scoring/reference").then(readJson).then(setReference).catch(error => setReference({ matrix_label: error.message }));
    fetch("/api/spatial/reviewers").then(readJson).then(setReviewers).catch(error => setReviewers({ note: error.message, names: [] }));
    return () => map.setTarget(null);
  }, []);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    layers.attractorLayer.setVisible(showAttractors);
    layers.competitorLayer.setVisible(showCompetitors);
    layers.ringLayer.setVisible(showRings);
    layers.heatLayer.setVisible(showHeat);
  }, [showAttractors, showCompetitors, showRings, showHeat]);

  useEffect(() => {
    mapRef.current?.updateSize();
  }, [sidebarOpen]);

  useEffect(() => {
    let cancelled = false;
    const frame = { west: 105.70, south: 20.96, east: 105.87, north: 21.10 };
    const query = new URLSearchParams({ ...frame, business_type: business });
    setPointsBusy(true);
    Promise.all([
      fetch("/api/map/districts").then(readJson),
      fetch("/api/map/points?" + query).then(readJson),
      fetch("/api/map/heatmap?" + query).then(readJson)
    ]).then(([districts, points, heat]) => {
      if (cancelled || !sources.current) return;
      const { districtSource, attractorSource, competitorSource, heatSource } = sources.current;
      districtSource.clear();
      districtSource.addFeatures(new GeoJSON().readFeatures(districts, {
        dataProjection: "EPSG:4326",
        featureProjection: "EPSG:3857"
      }));
      attractorSource.clear();
      competitorSource.clear();
      points.features.forEach(point => {
        const feature = new Feature({
          geometry: new Point(fromLonLat([point.lon, point.lat])),
          role: point.role,
          name: point.name
        });
        if (point.role === "competitor") competitorSource.addFeature(feature);
        else attractorSource.addFeature(feature);
      });
      heatSource.clear();
      heat.cells.forEach(cell => {
        if (cell.competitors < 1) return;
        heatSource.addFeature(new Feature({
          geometry: new Point(fromLonLat([cell.lon, cell.lat])),
          weight: Math.min(1, cell.competitors / 8)
        }));
      });
      setPointStatus({
        count: points.features.length,
        truncated: Boolean(points.truncated),
        message: ""
      });
    }).catch(error => {
      if (!cancelled) setPointStatus({ count: null, truncated: false, message: error.message });
    }).finally(() => {
      if (!cancelled) setPointsBusy(false);
    });
    return () => { cancelled = true; };
  }, [business, reloadTick]);

  useEffect(() => {
    const siteSource = sources.current?.siteSource;
    const markerSource = sources.current?.markerSource;
    if (!siteSource || !markerSource) return;
    siteSource.clear();
    markerSource.clear();
    sites.forEach((site, index) => {
      siteSource.addFeature(ring(site.lon, site.lat, 200, "#64748b", false));
      siteSource.addFeature(ring(site.lon, site.lat, 500, "#0f766e", false));
      siteSource.addFeature(ring(site.lon, site.lat, 1000, "#4f46e5", true));
      const marker = new Feature({ geometry: new Point(fromLonLat([site.lon, site.lat])) });
      marker.setStyle(markerStyle(index));
      markerSource.addFeature(marker);
    });
  }, [sites]);

  useEffect(() => {
    if (tab !== "analyze" || !radar || !canvasRef.current) return undefined;
    if (chartRef.current) chartRef.current.destroy();
    chartRef.current = new Chart(canvasRef.current, {
      type: "radar",
      data: {
        labels: ["Điểm hút khách", "Bão hòa đối thủ", "Tiếp cận đường"],
        datasets: radar
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { stepSize: 25, backdropColor: "transparent", color: "#64748b" },
            grid: { color: "#e2e8f0" },
            angleLines: { color: "#e2e8f0" },
            pointLabels: { color: "#334155", font: { family: "Be Vietnam Pro", size: 11 } }
          }
        },
        plugins: {
          legend: { labels: { boxWidth: 12, color: "#334155", font: { family: "Be Vietnam Pro", size: 12 } } }
        }
      }
    });
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [tab, radar]);

  function comparePayload() {
    return {
      business_type: businessRef.current,
      rent_vnd_per_month: RENT,
      sites: sitesRef.current
    };
  }

  function replaceSites(next) {
    const numbered = renumber(next);
    sitesRef.current = numbered;
    setSites(numbered);
    setRadar(null);
    setCompareBody(null);
  }

  async function compare() {
    setCompareBusy(true);
    try {
      if (sitesRef.current.length < 2) throw new Error("Cần ít nhất 2 điểm");
      const body = await readJson(await fetch("/api/scoring/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(comparePayload())
      }));
      setCompareBody(body);
      setRadar(body.sites.map((site, index) => ({
        label: site.label,
        data: [
          site.components.attractor_density.score,
          site.components.competitor_saturation.score,
          site.components.arterial_access.score
        ],
        borderColor: SITE_COLORS[index],
        backgroundColor: SITE_COLORS[index] + "22",
        pointBackgroundColor: SITE_COLORS[index]
      })));
      setCompareNote(body.radar_note + " Tiền thuê 25.000.000 đồng/tháng là mốc chung, không phải giá quan sát. Chưa có doanh thu nên đây không phải ROI.");
    } catch (error) {
      setCompareNote(error.message || "Không so sánh được");
    } finally {
      setCompareBusy(false);
    }
  }

  async function downloadPdf() {
    if (sitesRef.current.length < 2) return;
    setPdfBusy(true);
    try {
      const response = await fetch("/api/scoring/compare.pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(comparePayload())
      });
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "so-sanh.pdf";
      link.click();
    } finally {
      setPdfBusy(false);
    }
  }

  async function submitPlace() {
    const chosen = sitesRef.current.at(-1);
    try {
      const body = await readJson(await fetch("/api/spatial/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: placeName,
          category,
          lat: chosen ? chosen.lat : 21.037861,
          lon: chosen ? chosen.lon : 105.801001,
          submitter
        })
      }));
      setLastContribution(body);
      const message = "Đã nhận dòng " + body.id + ", trạng thái " + body.status + ". Chưa tính vào điểm.";
      setContributionNote(message);
      setToast(message);
    } catch (error) {
      setContributionNote(error.message || "Không gửi được");
    }
  }

  async function decide(path, payload, success) {
    if (!lastContribution) {
      setContributionNote("Chưa có dòng chờ.");
      return;
    }
    const response = await fetch("/api/spatial/contributions/" + lastContribution.id + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Reviewer-Token": reviewToken },
      body: JSON.stringify(payload)
    });
    const body = await response.json();
    setContributionNote(response.ok ? success(body) : (body.message || "Không duyệt được"));
  }

  function renderPhoto(job) {
    const result = job.result || {};
    const advisory = result.advisory || {};
    setPhotoNote("Trạng thái " + job.status
      + ". Tư vấn: " + (advisory.status || "không có")
      + ". Ảnh đã gửi lên mạng: " + (advisory.image_sent === false ? "không" : "không rõ")
      + ". " + (advisory.text || result.yolo_note || advisory.reason || job.error_message || ""));
    const yolo = result.yolo;
    if (!yolo) {
      setPhotoRows([]);
      setPhotoExtra("");
      return;
    }
    const requested = yolo.requested || {};
    setPhotoRows(COUNT_KEYS.map(key => ({
      key,
      value: requested[key] === null || requested[key] === undefined ? "trống" : requested[key]
    })));
    const counts = yolo.counts || {};
    const widthText = result.sidewalk_width_m === null || result.sidewalk_width_m === undefined
      ? "không gán (" + (result.recommendation || "chưa đủ mặt tiền/vỉa hè lộ rõ") + ")"
      : result.sidewalk_width_m + " m";
    setPhotoExtra("Phân rã ô tô (car " + counts.car + ", bus " + counts.bus + ", truck " + counts.truck
      + "), người lái xe hai bánh (rider) " + (counts.rider || 0)
      + ", đèn giao thông " + counts.traffic_light + ", stop_sign " + counts.stop_sign
      + ", biển báo Cityscapes " + counts.traffic_sign + ", biển treo " + counts.hanging_sign
      + ". Bề rộng vỉa hè: " + widthText
      + ". Tầm nhìn chưa đo nên không trộn vào điểm ngành."
      + " Thời gian suy luận YOLO " + yolo.inference_ms + " ms (tổng " + yolo.wall_ms + " ms) trên " + yolo.device
      + ". " + (yolo.note || ""));
  }

  function countPhoto(file) {
    if (!file) {
      setPhotoNote("Chưa chọn ảnh.");
      return;
    }
    const body = new FormData();
    body.append("image", file);
    setPhotoBusy(true);
    setPhotoNote("Đang đếm trên máy này.");
    setPhotoRows([]);
    setPhotoExtra("");
    fetch("/api/vision/jobs", { method: "POST", body }).then(readJson).then(created => {
      const wait = () => fetch("/api/vision/jobs/" + created.id).then(readJson).then(job => {
        if (job.status === "queued" || job.status === "running") {
          setPhotoNote("Trạng thái " + job.status + ".");
          setTimeout(wait, 700);
          return;
        }
        setPhotoBusy(false);
        renderPhoto(job);
      }).catch(error => {
        setPhotoBusy(false);
        setPhotoNote(error.message);
      });
      wait();
    }).catch(error => {
      setPhotoBusy(false);
      setPhotoNote(error.message);
    });
  }

  async function runBacktest() {
    setBacktestBusy(true);
    setBacktestNote("Đang chấm các điểm...");
    try {
      const body = await readJson(await fetch("/api/backtest"));
      const former = (body.former_places || []).map(place =>
        place.district + " " + place.lifecycle_key + "=" + place.lifecycle_value + " điểm " + place.spatial_score
      ).join("; ");
      const premiseMedians = (body.open_premises_by_type || []).map(item =>
        item.business_type + " " + item.count + " cơ sở, trung vị " + item.median_spatial_score_without_self
      ).join("; ");
      setBacktestNote(body.limitation + " " + body.training_rejection + " "
        + body.sourced_note + " " + body.question + " " + (body.panel_finding || "")
        + " " + (body.unlocated_note || "")
        + " Trung vị nhóm không còn là " + body.closed_group_median_spatial_score
        + ". Trung vị nhóm Circle K còn trong danh sách hãng là " + body.brand_listed_median_spatial_score + "."
        + " " + (body.open_premises_note || "")
        + (premiseMedians ? " " + premiseMedians + "." : "")
        + " Circle K còn khớp danh sách 2026-07-10: " + body.open_premises_still_on_brand_list_count + "."
        + (former ? " Điểm từng mang thẻ tiện lợi: " + former + "." : ""));
      setBacktest(body);
    } catch (error) {
      setBacktestNote(error.message);
    } finally {
      setBacktestBusy(false);
    }
  }

  const anchor = sites.at(-1);
  const anchorLat = anchor ? anchor.lat : 21.037861;
  const anchorLon = anchor ? anchor.lon : 105.801001;
  const businessName = BUSINESSES.find(([value]) => value === business)?.[1] || business;

  return (
    <div className="h-screen overflow-hidden bg-slate-50 text-slate-900">
      <header className="z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <MapPinned size={18} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-slate-900">Đánh giá mặt bằng kinh doanh</p>
            <p className="truncate text-xs text-slate-500">Nội thành Hà Nội · bốn quận</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="sr-only" htmlFor="business">Chọn ngành kinh doanh</label>
          <select
            id="business"
            className="h-9 max-w-[210px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            value={business}
            onChange={event => setBusiness(event.target.value)}
          >
            {BUSINESSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
            type="button"
            onClick={() => setReloadTick(value => value + 1)}
            disabled={pointsBusy}
          >
            {pointsBusy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Tải lại dữ liệu
          </button>
        </div>
      </header>

      <div className={`map-stage relative h-[calc(100vh-3.5rem)] ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div ref={mapElement} className="absolute inset-0" />

        <div className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2" style={{ right: sidebarOpen ? 392 : 12 }}>
          <div className="flex w-full flex-wrap items-start gap-2">
            <div className="flex flex-wrap gap-1.5">
              <LayerChip active={showAttractors} color={ATTRACTOR} onClick={() => setShowAttractors(value => !value)}>Điểm hút khách</LayerChip>
              <LayerChip active={showCompetitors} color={COMPETITOR} onClick={() => setShowCompetitors(value => !value)}>Đối thủ</LayerChip>
              <LayerChip active={showRings} color="#0f766e" onClick={() => setShowRings(value => !value)}>Vòng bán kính</LayerChip>
              <LayerChip active={showHeat} color="#6366f1" onClick={() => setShowHeat(value => !value)}>Nhiệt đối thủ</LayerChip>
            </div>
            <div className="ml-auto w-full max-w-sm">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/95 px-3 py-2 text-left text-sm text-amber-950 shadow-lg backdrop-blur-md"
                onClick={() => setLimitsOpen(open => !open)}
                aria-expanded={limitsOpen}
              >
                <AlertTriangle size={16} className="shrink-0 text-amber-600" />
                <span className="min-w-0 flex-1 font-medium">Phạm vi &amp; Lưu ý dữ liệu</span>
                <ChevronDown size={16} className={`shrink-0 transition ${limitsOpen ? "rotate-180" : ""}`} />
              </button>
              {limitsOpen && (
                <div className="mt-2 rounded-xl border border-slate-200/80 bg-white/95 p-3 text-sm leading-relaxed text-slate-600 shadow-lg backdrop-blur-md">
                  <p className="font-semibold text-slate-800">Giới hạn còn thiếu số thật</p>
                  <p className="mt-1">
                    {reference?.matrix_label || "Đang đọc ma trận."} Chưa có phiếu chuyên gia nên trọng số không đổi. Chưa có doanh thu nên không có ROI. Tầm nhìn chưa có nhãn ảnh Hà Nội nên không trộn vào điểm ngành. API đám mây chưa gắn và không nhận ảnh.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {pointsBusy && (
          <div className="absolute bottom-28 left-64 z-20 flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-lg backdrop-blur-md">
            <Loader2 size={14} className="animate-spin text-indigo-600" />
            Đang tải điểm…
          </div>
        )}

        <aside className="absolute bottom-12 left-3 z-20 w-[230px] rounded-xl border border-slate-200/80 bg-white/90 p-3 shadow-lg backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chú giải</p>
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
              {pointStatus.count === null ? "—" : pointStatus.count.toLocaleString("vi-VN") + " điểm"}
            </span>
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            <LegendRow color={ATTRACTOR} label="Điểm hút khách" />
            <LegendRow color={COMPETITOR} label={"Đối thủ · " + businessName} />
            <LegendRow color="#64748b" label="Vòng 200 m" line />
            <LegendRow color="#0f766e" label="Vòng 500 m" line />
            <LegendRow color="#4f46e5" label="Vòng 1000 m" line dashed />
          </ul>
          {pointStatus.truncated && (
            <p className="mt-2 text-[11px] leading-snug text-amber-800">Danh sách dừng ở {pointStatus.count} điểm.</p>
          )}
          {pointStatus.message && <p className="mt-2 text-[11px] leading-snug text-rose-700">{pointStatus.message}</p>}
        </aside>

        {sidebarOpen ? (
          <aside className="absolute inset-y-3 right-3 z-30 flex w-[380px] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white/90 shadow-lg backdrop-blur-md">
            <div className="flex items-center gap-1 border-b border-slate-200/80 p-2">
              <TabButton active={tab === "analyze"} onClick={() => setTab("analyze")} icon={<Radar size={14} />}>Phân tích</TabButton>
              <TabButton active={tab === "contribute"} onClick={() => setTab("contribute")} icon={<MapPinned size={14} />}>Đóng góp</TabButton>
              <TabButton active={tab === "review"} onClick={() => setTab("review")} icon={<ShieldCheck size={14} />}>Duyệt</TabButton>
              <button
                type="button"
                className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setSidebarOpen(false)}
                aria-label="Thu gọn bảng"
              >
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4">
              {tab === "analyze" && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Phân tích &amp; so sánh</p>
                  {sites.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-8 text-center">
                      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600">
                        <MapPinned size={22} />
                      </span>
                      <p className="mt-3 text-sm font-semibold text-slate-800">Chưa chọn mặt bằng</p>
                      <p className="mx-auto mt-1 max-w-[260px] text-sm leading-relaxed text-slate-500">
                        Bấm trên bản đồ để thêm một điểm. Tối đa 3 điểm. Vòng 200, 500 và 1000 m hiện quanh mỗi vị trí.
                      </p>
                    </div>
                  ) : (
                    <ol className="mt-3 space-y-2">
                      {sites.map((site, index) => {
                        const scored = compareBody?.sites?.find(item => item.label === site.label);
                        return (
                          <li key={site.label} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <span
                              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
                              style={{ background: SITE_COLORS[index] }}
                            >
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-800">{site.label}</p>
                              <p className="text-xs text-slate-500">{site.lat.toFixed(5)}, {site.lon.toFixed(5)}</p>
                              {scored && (
                                <p className="mt-1 text-xs font-medium text-indigo-700">
                                  Điểm không gian {scored.spatial_score}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              onClick={() => replaceSites(sites.filter((_, item) => item !== index))}
                              aria-label={"Xóa " + site.label}
                            >
                              <Trash2 size={15} />
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  {sites.length > 0 && (
                    <button type="button" className="mt-2 text-xs font-medium text-slate-500 hover:text-slate-800" onClick={() => replaceSites([])}>
                      Xóa hết điểm
                    </button>
                  )}
                  <div className="mt-4 grid grid-cols-1 gap-2">
                    <button
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      onClick={compare}
                      disabled={compareBusy || sites.length < 2}
                    >
                      {compareBusy ? <Loader2 size={16} className="animate-spin" /> : <Radar size={16} />}
                      So sánh ngay
                    </button>
                    <button
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      onClick={downloadPdf}
                      disabled={pdfBusy || sites.length < 2}
                    >
                      {pdfBusy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                      Xuất báo cáo PDF
                    </button>
                  </div>
                  {tab === "analyze" && (
                    <div className={`mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white ${radar ? "h-56" : "hidden"}`}>
                      <canvas ref={canvasRef} />
                    </div>
                  )}
                  {compareNote && <p className="mt-3 text-sm leading-relaxed text-slate-600">{compareNote}</p>}

                  <details className="mt-5 rounded-xl border border-slate-200 bg-white p-3">
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-slate-800">
                      <Camera size={15} className="text-indigo-600" />
                      Đếm vật thể trên ảnh
                    </summary>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      Ảnh đi qua YOLOv8m đa tỷ lệ, YOLO-World, SegFormer Cityscapes và Depth-Anything-V2 ngay trên máy này. Chỉ gán bề rộng vỉa hè khi kiểm định cảnh có mặt tiền công trình và mặt nền lộ rõ. Ảnh không được gửi lên mạng. API đám mây chưa được gắn.
                    </p>
                    <input className="mt-3 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => countPhoto(event.target.files[0])} />
                    {photoBusy && <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-indigo-700"><Loader2 size={13} className="animate-spin" /> Đang xử lý ảnh…</p>}
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{photoNote}</p>
                    {photoRows.length > 0 && (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full border-collapse text-[13px]">
                          <thead>
                            <tr>
                              <th className="border-b border-slate-200 px-1 py-1 text-left font-medium text-slate-500">Hạng</th>
                              <th className="border-b border-slate-200 px-1 py-1 text-left font-medium text-slate-500">Số đếm</th>
                            </tr>
                          </thead>
                          <tbody>
                            {photoRows.map(row => (
                              <tr key={row.key}>
                                <td className="border-b border-slate-100 px-1 py-1">{COUNT_LABEL[row.key] || row.key}</td>
                                <td className="border-b border-slate-100 px-1 py-1">{row.value}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {photoExtra && <p className="mt-2 text-xs leading-relaxed text-slate-500">{photoExtra}</p>}
                  </details>

                  <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                    <summary className="cursor-pointer list-none text-sm font-semibold text-slate-800">Kiểm chứng vị trí</summary>
                    <button
                      className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 hover:bg-white disabled:opacity-60"
                      type="button"
                      onClick={runBacktest}
                      disabled={backtestBusy}
                    >
                      {backtestBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                      Chạy trên dữ liệu đã nạp
                    </button>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{backtestNote}</p>
                    {backtest && <BacktestTables body={backtest} />}
                  </details>
                </div>
              )}

              {tab === "contribute" && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Đóng góp điểm</p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Điểm mới ở trạng thái chờ. {reviewers?.note || "Đang đọc tài khoản người duyệt."}
                  </p>
                  <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    Tọa độ lấy từ điểm vừa chọn trên bản đồ{anchor ? " (" + anchor.label + ")" : ""}, hoặc mặc định nếu chưa chọn:
                    {" "}{anchorLat.toFixed(5)}, {anchorLon.toFixed(5)}.
                  </p>
                  <Field label="Hạng mục" htmlFor="place-category">
                    <select id="place-category" className={fieldClass} value={category} onChange={event => setCategory(event.target.value)}>
                      {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </Field>
                  <Field label="Tên điểm" htmlFor="place-name">
                    <input id="place-name" className={fieldClass} value={placeName} onChange={event => setPlaceName(event.target.value)} />
                  </Field>
                  <Field label="Người gửi" htmlFor="place-submitter">
                    <input id="place-submitter" className={fieldClass} value={submitter} onChange={event => setSubmitter(event.target.value)} />
                  </Field>
                  <button
                    className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700"
                    type="button"
                    onClick={submitPlace}
                  >
                    Gửi để chờ duyệt
                  </button>
                  {contributionNote && <p className="mt-3 text-sm text-slate-600">{contributionNote}</p>}
                </div>
              )}

              {tab === "review" && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Duyệt điểm</p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {reviewers?.note || "Đang đọc tài khoản người duyệt."}
                  </p>
                  {(reviewers?.names || []).length > 0 && (
                    <p className="mt-2 text-sm text-slate-600">Đang cấu hình: {reviewers.names.join(", ")}.</p>
                  )}
                  <p className="mt-2 text-sm text-slate-600">
                    {lastContribution
                      ? "Dòng đang chờ xử lý: " + lastContribution.id + " (" + lastContribution.status + ")."
                      : "Chưa có dòng vừa gửi trong phiên này."}
                  </p>
                  <Field label="Mã của đúng người duyệt" htmlFor="review-token">
                    <input id="review-token" className={fieldClass} type="password" autoComplete="off" value={reviewToken} onChange={event => setReviewToken(event.target.value)} />
                  </Field>
                  <Field label="Lý do nếu từ chối" htmlFor="decision-note">
                    <input id="decision-note" className={fieldClass} value={decisionNote} onChange={event => setDecisionNote(event.target.value)} />
                  </Field>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
                      type="button"
                      onClick={() => decide("/approve", {}, body => "Đã duyệt bởi " + body.reviewer + ". Điểm này được tính.")}
                    >
                      <Check size={16} />
                      Duyệt
                    </button>
                    <button
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white text-sm font-semibold text-rose-700 hover:bg-rose-50"
                      type="button"
                      onClick={() => decide("/reject", { decision_note: decisionNote }, () => "Đã từ chối. Dòng không được tính.")}
                    >
                      <X size={16} />
                      Từ chối
                    </button>
                  </div>
                  {contributionNote && <p className="mt-3 text-sm text-slate-600">{contributionNote}</p>}
                </div>
              )}
            </div>
          </aside>
        ) : (
          <button
            type="button"
            className="absolute right-3 top-3 z-30 inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 text-sm font-semibold text-slate-800 shadow-lg backdrop-blur-md hover:bg-white"
            onClick={() => setSidebarOpen(true)}
          >
            <PanelRightOpen size={16} />
            Mở bảng
          </button>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900 shadow-lg">
          <Check size={16} />
          {toast}
        </div>
      )}
    </div>
  );
}

const fieldClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30";

function Field({ label, htmlFor, children }) {
  return (
    <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor={htmlFor}>
      {label}
      {children}
    </label>
  );
}

function TabButton({ active, onClick, icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${active ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
      aria-pressed={active}
    >
      {icon}
      {children}
    </button>
  );
}

function LayerChip({ active, color, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md ${active ? "border-slate-200/80 bg-white/90 text-slate-800" : "border-slate-200/60 bg-white/70 text-slate-400"}`}
    >
      <span className="h-2.5 w-2.5 rounded-full border border-white shadow-sm" style={{ background: active ? color : "#cbd5e1" }} />
      {children}
    </button>
  );
}

function LegendRow({ color, label, line, dashed }) {
  return (
    <li className="flex items-center gap-2">
      {line ? (
        <span className="inline-block w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid" }} />
      ) : (
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-white shadow-sm" style={{ background: color }} />
      )}
      <span>{label}</span>
    </li>
  );
}

function BacktestTables({ body }) {
  return (
    <>
      <DataTable headers={["Ngành", "Cơ sở có tên", "Trung vị, đã trừ chính nó", "Khoảng một phần tư", "Trung vị 60 điểm lưới", "Có ngày xem"]}>
        {body.businesses.map(item => (
          <tr key={item.business_type}>
            <Td>{item.business_type}</Td>
            <Td>{item.named_count}</Td>
            <Td>{item.named_median_spatial_score_without_self}</Td>
            <Td>{item.named_lower_quartile}–{item.named_upper_quartile}</Td>
            <Td>{item.grid_median_spatial_score}</Td>
            <Td>{item.surveyed_count}</Td>
          </tr>
        ))}
      </DataTable>
      <DataTable caption="Còn mặt bằng trên bản đồ" headers={["Cơ sở", "Địa chỉ", "Quận", "Ngành", "Điểm, đã trừ chính nó", "Circle K trong danh sách đã lưu"]}>
        {(body.open_premises || []).map(place => (
          <tr key={place.osm_url}>
            <Td><a className="text-indigo-700 underline" href={place.osm_url}>{place.name || place.brand || "không tên"}</a></Td>
            <Td>{place.housenumber} {place.street}</Td>
            <Td>{place.district}</Td>
            <Td>{place.business_type}</Td>
            <Td>{place.spatial_score_without_self}</Td>
            <Td>{place.circle_k_list ? (LIST_LABEL[place.circle_k_list] || place.circle_k_list) : ""}</Td>
          </tr>
        ))}
      </DataTable>
      <DataTable headers={["Điểm có nguồn", "Quận", "Nhóm", "Điểm để so"]}>
        {(body.sourced_places || []).map(place => (
          <tr key={(place.osm_url || place.source_url) + place.outcome}>
            <Td><a className="text-indigo-700 underline" href={place.osm_url || place.source_url}>{place.name}</a></Td>
            <Td>{place.district}</Td>
            <Td>{place.outcome}</Td>
            <Td>{place.spatial_score_for_compare}</Td>
          </tr>
        ))}
      </DataTable>
      <DataTable headers={["Có nguồn, không chấm", "Địa chỉ trên bản đồ", "Quận", "Node khớp tên", "Vì sao không chấm"]}>
        {(body.unlocated_closures || []).map(place => (
          <tr key={place.source_url}>
            <Td><a className="text-indigo-700 underline" href={place.source_url}>{place.name}</a></Td>
            <Td>{place.address}</Td>
            <Td>{place.district}</Td>
            <Td>{place.osm_url ? <a className="text-indigo-700 underline" href={place.osm_url}>mở</a> : "không có"}</Td>
            <Td>{place.reason_unscored}</Td>
          </tr>
        ))}
      </DataTable>
      <DataTable headers={["Thương hiệu có số nhà", "Ngành", "Số cơ sở", "Trung vị, đã trừ chính nó"]}>
        {(body.benchmark_brands || []).filter(brand => brand.count >= 3).map(brand => (
          <tr key={brand.brand + brand.business_type}>
            <Td>{brand.brand}</Td>
            <Td>{brand.business_type}</Td>
            <Td>{brand.count}</Td>
            <Td>{brand.median_spatial_score_without_self}</Td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}

function DataTable({ caption, headers, children }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-[13px]">
        {caption && <caption className="px-1 py-2 text-left font-semibold text-slate-800">{caption}</caption>}
        <thead>
          <tr>{headers.map(header => <th key={header} className="border-b border-slate-200 px-1 py-1 text-left font-medium text-slate-500">{header}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children }) {
  return <td className="border-b border-slate-100 px-1 py-1 text-left align-top">{children}</td>;
}
