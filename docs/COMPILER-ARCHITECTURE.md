# Kiến trúc biên dịch ESP32

## Luồng cục bộ

```mermaid
flowchart LR
  UI["Trình lập trình Blockly"] --> Gen["Generator Service<br/>Blockly JSON → IR"]
  Gen --> Hook["Hook<br/>Trạng thái và tương tác"]
  Hook --> Client["CompilerClient<br/>HTTP + NDJSON"]
  Client --> Route["Route Handler<br/>Loopback và giới hạn request"]
  Route --> Compiler["Compiler Service<br/>Xác thực IR, sinh C++, khóa build"]
  Compiler --> IDF["ESP-IDF 5.5.4"]
  Compiler --> PIO["PlatformIO"]
  IDF --> Firmware["Firmware Service<br/>Manifest, offset, Base64, MD5"]
  PIO --> Firmware
  Firmware -.->|Sự kiện NDJSON| Client
  Client -.->|Firmware| Hook
  Hook --> Device["FirmwareDevice + Web Serial"]
  Device --> Board["ESP32"]
```

`POST /api/local/esp-idf` nhận `{ board, compiler, program }`. `program` là IR phiên bản 1. API giữ giá trị mặc định `esp-idf` cho yêu cầu cũ thiếu trường `compiler`. Service xác thực IR và sinh C++ ở Node.js trước khi gọi adapter. Chức năng xuất mã dùng cùng bộ sinh mã ở trình duyệt.

HTTP từ chối yêu cầu sai cấu hình hoặc xung đột bằng một đối tượng `{ code, message }`. Yêu cầu hợp lệ nhận NDJSON với các sự kiện `line` có `level`, `error` có `code` và `message`, hoặc `success` có các ảnh firmware `{ address, data, md5 }`. Firmware Service kiểm tra chip trong manifest và tính MD5 trên dữ liệu được đệm đến bội số 4 byte, theo cách Web Serial xác minh flash.

Khóa build cục bộ giữ đến khi tiến trình con hoàn tất, kể cả khi người dùng đóng kết nối HTTP. Web Locks ngăn hai tab cùng origin chồng thao tác build/nạp. Trình duyệt lưu firmware theo snapshot gồm bo, trình biên dịch và IR, rồi kiểm tra lại snapshot trước khi nạp.

## Ranh giới khi triển khai VPS

| Có thể chuyển sang backend | Chạy trên máy người dùng |
| --- | --- |
| DTO và schema biên dịch, xác thực IR, sinh C++, điều phối build, adapter toolchain, xử lý manifest và lưu firmware | Blockly JSON, thao tác trong trình lập trình, trạng thái UI và nhật ký |
| Route HTTP hoặc adapter cho hàng đợi build, trả trạng thái và ảnh firmware | Adapter `CompilerClient`, Web Serial, Web Bluetooth, chọn cổng và kiểm tra flash |

Khi chuyển sang VPS, giữ hợp đồng `CompilerClient` và thay phần tạo client HTTP trong lớp service hoặc cung cấp adapter khác. Các script PowerShell hiện tại là adapter Windows. Worker Linux cần adapter gọi toolchain Linux và môi trường build riêng theo job. Khóa cục bộ hiện tại chỉ điều phối trong một tiến trình Node.js. Khi chạy nhiều worker, cần phối hợp bằng hàng đợi và tách thư mục build theo job.

Trước khi nhận yêu cầu từ xa, backend cần xác thực người dùng, giới hạn dung lượng và thời gian chạy, cô lập tiến trình build, và kiểm soát quyền đọc firmware. Với firmware lớn hoặc job chạy lâu, có thể trả ID job và tải ảnh firmware riêng qua adapter mà giao diện đang dùng.
