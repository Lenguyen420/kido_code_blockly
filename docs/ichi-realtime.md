# Kiểm thử Ichi IoT realtime tại máy local

## Chạy dịch vụ

Dùng Ichi IoT Backend với MongoDB và Mosquitto Dynamic Security riêng cho phát triển. Trong cấu hình local của workspace này, Ichi REST chạy ở `127.0.0.1:4004`, MQTT ở `127.0.0.1:1884` và MongoDB ở `127.0.0.1:27018`. Khởi động Ichi từ thư mục `D:\Blockly\blockly_be\services\ichi-iot` bằng `node --env-file=.env.guest-local src/main.js` khi hai container local đang chạy.

Đặt `ICHI_IOT_BACKEND_URL=http://127.0.0.1:4004` trong `.env.development.local` rồi khởi động lại Next.js. Mở [Ichi IoT](http://127.0.0.1:3000/iot) và chọn **IoT thật**. `ICHI_CORS_ORIGINS` của Ichi cần chứa `http://127.0.0.1:3000`. Khi chạy Playwright qua cổng 3100, thêm `http://127.0.0.1:3100` vào Backend kiểm thử.

REST qua `/api/ichi-iot` và WebSocket qua cùng origin tại `/api/ichi-iot/socket.io`, với namespace `/iot`. Proxy chuyển WebSocket sang Engine.IO path `/api/v1/iot/socket.io/` của Ichi. Nếu ingress có WebSocket route riêng, đặt `ICHI_IOT_REALTIME_PATH` thành path cùng origin do ingress phục vụ. Production cần HTTPS/WSS và ingress hỗ trợ HTTP Upgrade. Trình duyệt gửi Guest access JWT trong cookie HttpOnly khi bắt tay WebSocket và REST dùng cùng phiên. Các client Bearer hiện có của Backend tiếp tục dùng `auth.token`. [Socket.IO client options](https://socket.io/docs/v4/client-options/)

## Kiểm thử thủ công

1. Mở [Thiết bị](http://127.0.0.1:3000/iot/devices). Thanh điều hướng hiển thị **API · Hoạt động** và **Realtime · Đã kết nối**. Tạo một ESP32, cấp Device Token và tạo ba Datastream:
   - `V0` nhiệt độ, số thực, chỉ đọc.
   - `V1` độ ẩm, số thực, chỉ đọc.
   - `V2` relay, boolean, chỉ ghi.
2. Tạo Dashboard với hai tiện ích đọc số và một nút điều khiển relay. Ở thư mục Ichi Backend, chạy simulator với PowerShell. Nhập Device Token tại prompt để giá trị không xuất hiện trong lệnh hoặc lịch sử shell.

   ```powershell
   $env:ICHI_MQTT_URL = 'mqtt://127.0.0.1:1884'
   $env:ICHI_SIMULATOR_DEVICE_ID = Read-Host 'Device ID'
   $ichiCredential = Read-Host 'Device Token' -AsSecureString
   $env:ICHI_SIMULATOR_TOKEN = [System.Net.NetworkCredential]::new('', $ichiCredential).Password
   $env:ICHI_SIMULATOR_PIN = 'V0'
   $env:ICHI_SIMULATOR_MESSAGES = '3'
   $env:ICHI_SIMULATOR_PRESENCE = '1'
   $env:ICHI_SIMULATOR_LISTEN_MS = '60000'
   try { npm run simulate:esp32 } finally {
     Remove-Item Env:ICHI_SIMULATOR_TOKEN -ErrorAction SilentlyContinue
     $ichiCredential.Dispose()
   }
   ```

3. Xác nhận thiết bị chuyển **Trực tuyến**, V0 cập nhật ngay và nút relay nhận **Đã nhận ACK từ thiết bị**. Chạy lại với `ICHI_SIMULATOR_PIN=V1` để kiểm tra độ ẩm. Khi simulator ngắt kết nối, thiết bị chuyển **Ngoại tuyến**. Danh sách lệnh phải chỉ có một lệnh cho một lần nhấn.
4. Ngắt rồi bật lại mạng của tab hoặc khởi động lại Ichi Backend. Kiểm tra **Đang kết nối lại**, sau đó **Đã kết nối**, các room được đăng ký lại và dữ liệu theo snapshot mới. Lịch sử telemetry được tải bổ sung bằng REST. Nếu Backend gián đoạn, giao diện hiển thị lỗi hoặc trạng thái gián đoạn.
5. Tạo mã trong **Phiên khách** và thử URL thiết bị ở cửa sổ ẩn danh. Guest thứ hai phải nhận trang thiết bị không tồn tại. Khôi phục bằng mã, kiểm tra thiết bị và Dashboard qua Guest mới và xác nhận phiên cũ bị ngắt.
6. Trong Network → WS, theo dõi một kết nối Engine.IO trên mỗi tab. Di chuyển giữa các trang IoT để xem `device:subscribe` và `device:unsubscribe`. Rời khu vực IoT thì kết nối được đóng. Mở nhiều tiện ích của cùng thiết bị chỉ đăng ký một room.

## Chạy Playwright với MQTT simulator

Với một Ichi Backend kiểm thử đang chạy và cho phép origin cổng 3100:

```powershell
$env:KIDO_E2E_ICHI_URL = 'http://127.0.0.1:4004'
$env:KIDO_E2E_ICHI_MQTT_URL = 'mqtt://127.0.0.1:1884'
$env:KIDO_E2E_ICHI_BACKEND_DIR = 'D:\Blockly\blockly_be\services\ichi-iot'
npm run test:e2e -- tests/e2e/ichi-guest.spec.ts tests/e2e/ichi-realtime.spec.ts --workers=1
```

Playwright dùng Guest, thiết bị và Dashboard thử nghiệm riêng. REST cung cấp lịch sử và quản lý cấu hình. Socket.IO đồng bộ snapshot, cập nhật presence, DeviceState và telemetry, rồi gộp Command và ACK theo `commandId`. UI bỏ packet trùng hoặc sai thứ tự theo revision và stream. Khi kết quả gửi lệnh chưa xác định, xem nhật ký trước khi thao tác lại.

## Các file FE 04

| Phần | File |
| --- | --- |
| Cấu hình Frontend | `.env.example`, `next.config.ts`, `package.json`, `package-lock.json` |
| REST, Guest Session và kiểu dữ liệu | `src/services/ichi-api.ts`, `src/services/ichi-repository.ts`, `src/services/device-repository.ts`, `src/core/iot/ichi-types.ts` |
| Socket.IO và gộp dữ liệu | `src/services/ichi-realtime.ts`, `src/core/iot/ichi-realtime-state.ts`, `src/hooks/use-ichi-realtime.ts`, `src/hooks/use-iot-query.ts` |
| Giao diện Frontend | `src/app/iot/layout.tsx`, `src/components/iot/guest-iot.tsx`, `dashboard-list.tsx`, `dashboard-builder.tsx`, `device-token.tsx` và `src/components/devices/device-list.tsx`, `device-detail.tsx` |
| Kiểm thử Frontend | `tests/unit/ichi-api.test.ts`, `tests/unit/ichi-realtime.test.ts`, `tests/e2e/ichi-realtime.spec.ts` |
| Ichi IoT Backend | `src/routes/guestRouter.js`, `docs/guest-session.md`, `docs/socketio.md` |
