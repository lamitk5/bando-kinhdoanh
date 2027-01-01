function formatVnd(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return Math.round(Number(value)).toLocaleString("vi-VN") + " đ";
}

function formatMillion(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return (Number(value) / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr";
}

const SCOPE_LABEL = {
  "500m": "trong bán kính 500 m",
  "1000m": "mở rộng 1000 m (vì 500 m ít hơn 5 tin)",
  district: "theo toàn quận (bán kính ít tin)",
  none: "chưa có mẫu phù hợp"
};

export default function RentSuggestionBox({
  rent,
  onRentChange,
  hasSite,
  loading,
  suggestion,
  error,
  onFetch,
  onApplyMedian
}) {
  const price = suggestion?.price_vnd_month;
  const ppm2 = suggestion?.price_per_m2_vnd;
  const scopeLabel = suggestion ? (SCOPE_LABEL[suggestion.scope] || suggestion.scope) : "";

  return (
    <div className="mt-3 rounded border border-stone-200 bg-white p-2.5 text-sm">
      <label className="block font-medium" htmlFor="rent-input">
        Tiền thuê dùng để so sánh (đồng/tháng)
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id="rent-input"
          type="number"
          min={100000}
          step={1000000}
          className="w-44 border border-stone-300 px-2 py-1"
          value={rent}
          onChange={event => {
            const val = Number(event.target.value);
            if (Number.isFinite(val) && val > 0) onRentChange(Math.round(val));
          }}
        />
        <span className="text-xs text-stone-500">{formatMillion(rent)}/tháng</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="border border-stone-300 bg-stone-50 px-2 py-1 text-xs disabled:opacity-50"
          disabled={!hasSite || loading}
          onClick={onFetch}
        >
          {loading ? "Đang tra cứu..." : "Gợi ý tiền thuê từ tin đăng (điểm cuối)"}
        </button>
        {price?.median && (
          <button
            type="button"
            className="border border-emerald-700 bg-emerald-50 px-2 py-1 text-xs text-emerald-900"
            onClick={() => onApplyMedian(price.median)}
          >
            Dùng trung vị {formatMillion(price.median)}
          </button>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs text-rose-700">{error}</p>}
      {suggestion && !suggestion.loaded && (
        <p className="mt-1.5 text-xs text-stone-600">{suggestion.message || "Chưa nạp bảng rent_listing."}</p>
      )}
      {suggestion && suggestion.loaded && price && (
        <div className="mt-2 space-y-1 text-xs text-stone-700">
          <p>
            <strong>{suggestion.count} tin</strong> {scopeLabel}
            {suggestion.district ? ` (${suggestion.district})` : ""}.
            {" "}Q25: <strong>{formatMillion(price.q25)}</strong>,
            {" "}trung vị: <strong>{formatMillion(price.median)}</strong>,
            {" "}Q75: <strong>{formatMillion(price.q75)}</strong> / tháng.
          </p>
          {ppm2?.median && (
            <p>
              Đơn giá/m²: Q25 {formatVnd(ppm2.q25)}, trung vị {formatVnd(ppm2.median)}, Q75 {formatVnd(ppm2.q75)}/m²/tháng.
            </p>
          )}
          <p className="text-stone-500">{suggestion.note}</p>
          {(suggestion.samples || []).length > 0 && (
            <ul className="mt-1 space-y-1 border-t border-stone-100 pt-1">
              {suggestion.samples.slice(0, 5).map((item, idx) => (
                <li key={(item.url || "") + idx} className="truncate">
                  {item.url ? (
                    <a className="underline" href={item.url} target="_blank" rel="noreferrer">
                      {item.subject || item.address || "Tin đăng"}
                    </a>
                  ) : (
                    <span>{item.subject || item.address || "Tin đăng"}</span>
                  )}
                  {" — "}{formatMillion(item.price_vnd_month)}
                  {item.area_m2 ? ` / ${item.area_m2} m²` : ""}
                  {item.distance_m !== null && item.distance_m !== undefined ? ` (${item.distance_m} m)` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
