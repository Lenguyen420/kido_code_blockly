# Tiến độ Kido Code Platform

- T01 — Next.js App Router, TypeScript strict, Tailwind, shadcn/ui, Lucide, giao diện tiếng Việt và IndexedDB v1.
- T02 — CRUD, lọc, nhân bản, nhập/xuất dự án; tổng quan theo dữ liệu thật trong trình duyệt; hai bo mạch ảo và sáu thẻ mẫu.
- T03 — Blockly kéo thả và lưu workspace; Monaco tải lười; sinh JavaScript, MicroPython và Arduino C++ từ IR v1; bảo toàn bản nháp theo ngôn ngữ.
- T04 — Web Worker, LED ngoài GPIO2, đầu vào ánh sáng ảo, nhật ký và chạy/dừng/đặt lại.
- T05 — Bốn thiết bị mẫu, kênh có kiểm tra giá trị và quyền, lịch sử giới hạn, ACK/TTL và trạng thái ngoại tuyến.
- T06 — Bảng IoT với tám loại tiện ích, chỉnh sửa/xem, lưu vị trí/kích thước riêng theo độ rộng và dữ liệu chia sẻ với thiết bị.
- T07 — Robot giữ để chạy/thả để dừng, tùy chọn giao diện và khôi phục bản sao lưu đã kiểm tra.
- T08 — README hướng dẫn cài đặt, kiểm thử và Vercel. Đã qua typecheck, lint, build production, 13 ca Vitest và 9 ca Playwright trên Edge với bản production.
- Giới hạn Giai đoạn 1: LED nhấp nháy và Đèn tự động chạy được; bốn mẫu còn lại đang chuẩn bị. PWM, servo và động cơ hỗ trợ sinh mã, mạch ảo chỉ mô phỏng GPIO số và đầu vào ánh sáng.
- Cập nhật Blockly cho học sinh tiểu học với màu và ký hiệu theo nhóm, chữ lớn hơn và vùng chạm 44 px. Màn hình hẹp cuộn nhóm theo chiều ngang, vùng kéo thả nằm trên mô phỏng.
## Yolo:Bit Rover
- R01–R03 — Dùng danh mục bo mạch hiện tại, bổ sung hồ sơ Rover, kết nối Web Serial qua hộp chọn cổng và Serial Monitor TX/RX. Baud mặc định 115200.
- R04 — Raw REPL chuẩn MicroPython, kiểm tra KIDO_OK rồi kiểm tra rover.forward, rover.stop và time.sleep_ms. Lỗi xác minh khóa nút chạy.
- R05 — Bốn khối Rover, bản xem MicroPython đồng bộ từ Blockly và mô phỏng qua nhật ký. Giới hạn tổng thời gian chờ mỗi chương trình là 60 giây.
- R06 — Chạy tạm trong bộ nhớ, xác nhận lần thử đầu ở 30% trong 1 giây, ngắt khi hết hạn và yêu cầu xác nhận lệnh dừng từ thiết bị.
- R07 — TypeScript, ESLint, build production, 18 ca Vitest và 11 ca Playwright trên Edge đã qua.
- Chờ kiểm thử với Rover thật: chọn cổng USB, xác minh REPL/thư viện, chạy thử, dừng và rút cáp trong khi chạy.
- Rover BLE B01–B05 đã nhận phản hồi trên bo thật. Khi kết nối lại, tự kiểm tra B02–B04 và gọi dừng ở trạng thái chờ. Chạy/Dừng Blockly và thu gọn nhật ký đã tích hợp. Chờ xác minh nút Dừng giữa chương trình trên Rover thật.
## Kho khối lệnh
- Extension Manager dùng danh mục đóng gói, tìm tiếng Việt, lọc ESP32/ESP32-S3/Yolo:Bit và thêm/gỡ thư viện từ Blockly. Rover có manifest, blocks, toolbox, generator và runtime riêng.
- Dùng Blockly chuẩn (Apache-2.0) cho các khối số, văn bản, toán, logic và điều khiển đã chuyển đổi. Giữ khối cũ để mở dự án đã lưu. Rover OhStem (87851fc) chỉ được tham chiếu API do chưa thấy giấy phép rõ ràng.
- Đã qua TypeScript, ESLint, build production, 25 ca Vitest và 15 ca Playwright trên Edge. Kiểm thử USB và Rover thật vẫn chờ.
## Bluetooth BLE cho ESP32
- E01 — Dùng lớp vận chuyển Web Serial và trình thực thi USB hiện tại. Bộ điều phối trong editor chọn một đường kết nối, giữ luồng USB của Rover.
- E02 — Thêm firmware ESP-IDF/NimBLE cho ESP32, ESP32-S3 và ESP32-C3. GATT v1 yêu cầu ghép đôi xác thực và xử lý PING/PONG có ID, nonce, profile và giới hạn kích thước.
- E03–E04 — Hộp thoại USB/Bluetooth/WiFi, Web Bluetooth với phân mảnh, timeout, ngắt kết nối và nhật ký TX/RX. WiFi ở trạng thái đang chuẩn bị.
- Chờ build firmware bằng ESP-IDF và xác nhận PING/PONG trên bo thật. E05–E07 chưa triển khai. [Giao thức và cách thử](BLE-PROTOCOL.md).
