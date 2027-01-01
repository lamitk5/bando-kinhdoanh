# Những mục chưa xong và còn thiếu

Danh sách này bám [TIEN-DO.md](TIEN-DO.md) trên `main`, commit `c4d07cf`, lúc 18:17 giờ Việt Nam ngày 1/12/2026. Năm hạng mục 1, 2, 4, 5 và 6 đã `thành công`. File này chỉ ghi phần chưa được duyệt và phần còn thiếu số thật.

## Đang chờ duyệt

Mã đã có. Người phụ trách chưa xác nhận.

| # | Hạng mục | Đã có | Còn thiếu để duyệt |
| --- | --- | --- | --- |
| 3 | Đóng góp điểm tiện ích có kiểm duyệt | Điểm mới ở trạng thái chờ. Mỗi người duyệt có một mã riêng. Tên người duyệt lấy từ tài khoản khớp mã, không lấy từ người gửi. | Chưa có đăng nhập bằng mật khẩu. Chưa được xác nhận lại sau khi tách mã từng người. |
| 7 | Bản đồ OpenLayers | Trang `/` có bốn quận, điểm hút khách, đối thủ, heatmap và vòng 200 / 500 / 1000 m. Trang dựng bằng React, Tailwind CSS và Chart.js. | Chưa được xác nhận lại sau khi đổi trang. |
| 8 | So sánh 2–3 mặt bằng và PDF | Radar ba cánh và file PDF dùng cùng điểm không gian. Tiền thuê 25.000.000 đồng/tháng là mốc chung. | Chưa được xác nhận lại sau khi đổi trang. |
| 9 | Kiểm chứng 10–15 địa điểm thật tại Hà Nội | Đã chấm 11 điểm có nguồn và mọi cơ sở đối thủ còn số nhà trên bản đồ. | Chưa đủ nhóm 10–15 cửa đã đóng hoặc sang nhượng có tọa độ. Chi tiết ở mục dưới. |

## Hạng mục 9

Đề bài cần 10–15 cửa thật trong bốn quận, gồm cửa hoạt động lâu năm và cửa đã đóng hoặc sang nhượng, rồi đối chiếu điểm với thực trạng.

Mẫu có nguồn đang là 11 điểm:

- 5 Circle K còn trong danh sách hãng cả ngày 5/8/2024 và 10/7/2026, khớp số nhà trên OpenStreetMap. Trung vị điểm để so là 73,4.
- 5 điểm người vẽ ghi không còn, comment changeset là `closed`, `không tồn tại`, `not present` hoặc `not existed`. Trung vị là 52,9.
- Circle K 74 Nguyễn Khang: báo Sức khỏe và Đời sống ghi ngừng hoạt động từ 19/6/2024. Số 74 chưa được vẽ. Điểm đặt bằng nội suy giữa số 78 và số 80, tọa độ `21,021910` và `105,799888`.

Hai khoảng điểm chồng nhau, nên mẫu này không tách được nhóm còn và nhóm không còn bằng một ngưỡng.

Nhà thuốc An Khang: CafeBiz ngày 19/5/2025 nói chuỗi không còn cửa hàng tại Hà Nội. Bài không có số nhà. OpenStreetMap không có node thương hiệu này trong bốn quận. Dòng đó có `lat` và `spatial_score` đều null.

`open_premises` chấm từng cơ sở đối thủ còn trên bản đồ mốc 15/11/2026 khi có số nhà và tên đường. Đây là mặt bằng còn được vẽ, không phải khảo sát cửa còn mở tại chỗ.

Node biến mất vì dọn dữ liệu Grab hoặc cập nhật WinMart+ không được gọi là cửa hàng đã đóng.

## Còn thiếu số thật

Những chỗ dưới đây cố ý để trống. Không điền bằng số bịa.

- Phiếu chuyên gia cho ma trận AHP. Ma trận đang chạy là ma trận làm việc của đề tài.
- Doanh thu từng cửa. Vì chưa có doanh thu nên chưa có ROI. Chỉ số hiện có là điểm không gian trên mỗi triệu đồng tiền thuê một tháng.
- Giá thuê **chốt hợp đồng** tại từng điểm. Hiện đã có API/UI gợi ý giá **chào thuê** từ 477/673 tin đăng sạch (`GET /api/rent/suggest`), nhưng đây là giá chào trên tin đăng; mức mặc định 25.000.000 đồng/tháng chỉ dùng khi người dùng chưa nhập hoặc chưa chọn trung vị gợi ý.
- Nhãn tầm nhìn và ảnh mặt tiền Hà Nội đã gán mức. Tầm nhìn để trống nên không trộn vào điểm ngành.
- Số mét vỉa hè không trộn vào điểm tổng. Mô hình học trên 514 số đo tại Seoul. Sai số kiểm tra của k = 7 là 0,618 m. Ảnh kém không được gán bề rộng.
- API đám mây cho ảnh. Ảnh không được gửi đi.
- Đăng nhập bằng mật khẩu cho từng người duyệt. Hiện mỗi người có một mã trong `BANDO_REVIEWER_NAME` hoặc `BANDO_REVIEWERS`.

## Cách kiểm tra

Đọc bảng hạng mục trong [TIEN-DO.md](TIEN-DO.md) và mục «Việc chưa làm» trong [CHAM-DIEM.md](CHAM-DIEM.md). Mở `/`, bấm «Chạy trên dữ liệu đã nạp»: `sourced_panel_count` là 11, bảng «Còn mặt bằng trên bản đồ» là các cửa còn số nhà, dòng An Khang không có điểm.
