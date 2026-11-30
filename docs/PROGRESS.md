# Tiến độ Kido Code Platform

- Hoàn thành T01–T08 của Web Studio Giai đoạn 1 trong `D:\Blockly`.
- T01 — Next.js App Router, TypeScript strict, Tailwind, shadcn/ui, Lucide, giao diện tiếng Việt và IndexedDB v1.
- T02 — CRUD, lọc, nhân bản, nhập/xuất dự án; tổng quan theo dữ liệu thật trong trình duyệt; hai bo mạch ảo và sáu thẻ mẫu.
- T03 — Blockly kéo thả và lưu workspace; Monaco tải lười; sinh JavaScript, MicroPython và Arduino C++ từ IR v1; bảo toàn bản nháp theo ngôn ngữ.
- T04 — Web Worker, LED ngoài GPIO2, đầu vào ánh sáng ảo, nhật ký và chạy/dừng/đặt lại.
- T05 — Bốn thiết bị mẫu, kênh có kiểm tra giá trị và quyền, lịch sử giới hạn, ACK/TTL và trạng thái ngoại tuyến.
- T06 — Bảng IoT với tám loại tiện ích, chỉnh sửa/xem, lưu vị trí/kích thước riêng theo độ rộng và dữ liệu chia sẻ với thiết bị.
- T07 — Robot giữ để chạy/thả để dừng, tiện ích Blockly đóng gói, tùy chọn giao diện và khôi phục bản sao lưu đã kiểm tra.
- T08 — README hướng dẫn cài đặt, kiểm thử và Vercel. Đã qua typecheck, lint, build production, 13 ca Vitest và 9 ca Playwright trên Edge với bản production.
- QA giao diện ở 1440 px và 390 px. Các luồng rà soát dùng tài nguyên cùng nguồn trong trình duyệt.
- Giới hạn Giai đoạn 1: LED nhấp nháy và Đèn tự động chạy được; bốn mẫu còn lại đang chuẩn bị. PWM, servo và động cơ hỗ trợ sinh mã, mạch ảo chỉ mô phỏng GPIO số và đầu vào ánh sáng.
- Cập nhật trình lập trình: bảng màu Blockly theo nhóm, thanh điều hướng icon bên trái, mô phỏng mở sẵn với khung rộng hơn và nút toàn màn hình.
- Bước kế tiếp theo roadmap: Giai đoạn 2 — mở rộng bộ mô phỏng. Kết nối ESP32 thật thuộc Giai đoạn 3.

## Yolo:Bit Rover

- R01–R03 — Dùng danh mục bo mạch hiện tại, bổ sung hồ sơ Rover, kết nối Web Serial qua hộp chọn cổng và Serial Monitor TX/RX. Baud mặc định 115200.
- R04 — Raw REPL chuẩn MicroPython, kiểm tra KIDO_OK rồi kiểm tra rover.forward, rover.stop và time.sleep_ms. Lỗi xác minh khóa nút chạy.
- R05 — Bốn khối Rover, bản xem MicroPython đồng bộ từ Blockly và mô phỏng qua nhật ký. Giới hạn tổng thời gian chờ mỗi chương trình là 60 giây.
- R06 — Chạy tạm trong bộ nhớ, xác nhận lần thử đầu ở 30% trong 1 giây, ngắt khi hết hạn và yêu cầu xác nhận lệnh dừng từ thiết bị.
- R07 — TypeScript, ESLint, build production, 18 ca Vitest và 11 ca Playwright trên Edge đã qua.
- Chờ kiểm thử với Rover thật: chọn cổng USB, xác minh REPL/thư viện, chạy thử, dừng và rút cáp trong khi chạy.
- Nếu Raw REPL không tương thích, lưu TX/RX và phiên bản bo/firmware để đối chiếu giao thức OhStem. Không có đường truyền thay thế trong bản này.

## Kho khối lệnh
- Tìm và bật tiện ích ngay trong trình Blockly. Danh mục lọc theo bo mạch, tìm tiếng Việt có dấu hoặc không dấu và lưu nhóm đã thêm trong trình duyệt.
- Rover có các nhóm đi lùi/rẽ, servo, RGB và cảm biến theo AITT-VN/yolobit_extension_rover (87851fc). Chạy thật yêu cầu xác minh API dùng trong Blockly qua USB. Chờ thử trên Rover thật.
- Đã qua TypeScript, ESLint, build production, 22 ca Vitest và 13 ca Playwright trên Edge.
