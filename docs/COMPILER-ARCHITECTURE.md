# Kiến trúc biên dịch ESP32

```mermaid
flowchart LR
  UI["Trình lập trình Blockly"] --> IR["IR phiên bản 1"]
  IR --> HTTP["POST /api/v1/firmware/compile"]
  HTTP --> Compiler["Backend Express · kiểm tra IR và sinh C++"]
  Compiler --> IDF["ESP-IDF 5.5.4"]
  Compiler --> PIO["PlatformIO"]
  IDF --> Images["Manifest và ảnh firmware"]
  PIO --> Images
  Images --> NDJSON["NDJSON · nhật ký, thời gian và firmware"]
  NDJSON --> Browser["Trình duyệt · Web Serial hoặc Web Bluetooth"]
  Browser --> ESP32["Bo ESP32"]
```

## Hợp đồng HTTP

`POST /api/v1/firmware/compile` nhận `{ board, compiler, program }`. `program` là IR phiên bản 1 và `compiler` mặc định là `esp-idf`. Backend dùng lại bộ kiểm tra IR và sinh C++ của Kido Code cho cùng định dạng với chức năng xuất mã nguồn.

Lỗi trước khi chạy build trả JSON `{ code, message }` với HTTP status tương ứng, ví dụ 400 cho IR sai hoặc 409 khi đang có một lượt build. Một yêu cầu hợp lệ trả NDJSON, gồm `timing`, `line`, rồi kết thúc bằng `success` hoặc `error`. Các ảnh firmware chứa địa chỉ flash, dữ liệu Base64 và MD5. Manifest và bảng phân vùng được kiểm tra trước khi trả ảnh, kèm dữ liệu cần thiết để nạp OTA.

## Chạy và triển khai

Triển khai container `blockly_be/deploy/firmware/Dockerfile` trên máy chủ. Image đóng gói ESP-IDF, PlatformIO và cây firmware từ repo `kido_code_blockly`. Dịch vụ biên dịch chạy độc lập với MongoDB.

Frontend dùng `NEXT_PUBLIC_KIDO_API_URL` cho dữ liệu và `NEXT_PUBLIC_KIDO_FIRMWARE_API_URL` cho biên dịch. Dịch vụ firmware cần URL HTTPS mà trình duyệt truy cập được và origin của frontend phải nằm trong `CORS_ORIGINS`.

Backend giữ khóa build cho đến khi tiến trình công cụ kết thúc, kể cả khi trình duyệt đã đóng kết nối. Dùng một tiến trình backend cho mỗi cây build. Trình duyệt dùng Web Locks để điều phối thao tác nạp của các tab và kiểm tra lại snapshot Blockly trước khi ghi flash.
