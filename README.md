# Kido Code Platform

Kido Code Studio là môi trường lập trình STEM, Robotics và IoT bằng tiếng Việt. Giai đoạn 1 chạy trên web và lưu dữ liệu trong trình duyệt bằng IndexedDB.

## Khởi chạy

Yêu cầu Node.js 24 và npm. Bản kiểm tra dùng Node.js 24.16.0 với npm 11.13.0.

```bash
npm ci
npm run dev
```

Mở [Kido Code tại localhost](http://localhost:3000). Trong **Mẫu dự án**, chọn **Đèn LED nhấp nháy** hoặc **Đèn tự động**, sau đó chọn **Chạy khối**. Các bản nháp JavaScript, Python và C++ được lưu riêng theo ngôn ngữ. Các dự án và tệp sao lưu có thể xuất sang JSON.

## Khối Rover từ AITT-VN

Mọi bo mạch có cùng các nhóm Blockly mặc định. Trong dự án **Yolo:Bit Rover**, mở **Khối lệnh mở rộng**, tìm `Thư viện Rover` rồi chọn **Thêm Thư viện Rover**. Một mục **Rover** sẽ xuất hiện với các mục con trong bảng khối gồm Di chuyển, Servo, Cảm biến, Đèn LED và Điều khiển hồng ngoại. Các khối đọc cảm biến và nhận hồng ngoại cần Rover thật có API tương ứng. [Repo Rover của AITT-VN](https://github.com/AITT-VN/yolobit_extension_rover/tree/87851fccc9fe8ee5e94b3214043d8abbcf78610b)

## Khối ESP32

Trong trình lập trình, chọn **Kết nối thiết bị → USB KIDO-ESP32** hoặc **Bluetooth** để xác minh bo chạy firmware KIDO-ESP32 qua PING/PONG. Chọn **USB MicroPython** để chạy khối trên bo đã cài MicroPython. [Cách build, nạp và kiểm tra firmware trên bo](docs/BLE-PROTOCOL.md)

Trên Windows, chạy `npm run dev:esp32` trong `kido_code_blockly` và mở `http://localhost:3000` bằng Chrome hoặc Edge. Thanh công cụ của các dự án ESP32 có hai lựa chọn **Trình biên dịch**. Lựa chọn được lưu trong trình duyệt.

| Trình biên dịch | Công cụ cục bộ | Thư mục firmware |
| --- | --- | --- |
| ESP-IDF 5.5.4 (mặc định) | ESP-IDF 5.5.4 cùng môi trường Python và toolchain đã cài. Kido kiểm tra đúng phiên bản trước khi build. Script dùng terminal ESP-IDF đã kích hoạt, `KIDO_ESPRESSIF_ROOT`, `IDF_TOOLS_PATH` hoặc thư mục `Espressif` trên ổ hệ thống. | `firmware/esp32/build/studio-<target>/` |
| PlatformIO (PIO Home) | PlatformIO Core từ PATH hoặc `%USERPROFILE%\.platformio\penv\Scripts\pio.exe`. Có thể đặt `KIDO_PIO_EXE` thành đường dẫn đầy đủ đến `pio.exe`. Giữ `esp32_Devkit_M1` cạnh `kido_code_blockly`. | `../esp32_Devkit_M1/.pio/build/<env>/` |

PlatformIO dùng Espressif 32 9.0.0 với ESP-IDF 6.1.1. PIO Home mặc định chọn ESP32-S3-DevKitM-1. Kido chọn môi trường theo bo của dự án, gồm ESP32 DevKit V1, ESP32-S3 và ESP32-C3. Lần biên dịch đầu có thể tải toolchain và các gói ESP-IDF qua mạng. Quá trình biên dịch chạy trên máy Windows.

- Bạn có thể chọn cổng trước qua **Kết nối thiết bị → Chọn cổng USB để nạp** hoặc bấm **Nạp chương trình** để chọn cổng khi được hỏi. Kido tra cache hoặc biên dịch trước, rồi thử tự kết nối bootloader. Làm thao tác BOOT và EN/RST khi **Nhật ký hoạt động** hiện hướng dẫn.
- **Xuất mã nguồn** tải tệp `.esp-idf.cpp` hoặc `.platformio.cpp`. Hai tệp dùng chung bộ sinh mã.
- **Nhật ký hoạt động** hiển thị thời gian sinh mã, tra cache, biên dịch, kết nối bootloader, ghi, xác minh và tổng thời gian. Trong lúc ghi, một dòng phần trăm cập nhật tại chỗ. Kéo đường phân cách để đổi độ rộng hoặc dùng phím mũi tên khi đường phân cách có tiêu điểm.

[Hướng dẫn nạp chương trình qua USB](docs/BLE-PROTOCOL.md#lưu-chương-trình-blockly-vào-flash-qua-usb)

Sau khi nạp firmware hỗ trợ OTA qua USB một lần, chọn **Kết nối thiết bị → Bluetooth** rồi bấm **Nạp chương trình** để cập nhật ESP32 không dây. Dùng cùng trình biên dịch đã dùng để cài firmware OTA ban đầu. [Hướng dẫn nạp qua Bluetooth](docs/BLE-PROTOCOL.md#nạp-chương-trình-qua-bluetooth-ota)

### Cấu hình biên dịch cục bộ

Đặt các biến sau trong PowerShell trước khi chạy `npm run dev:esp32` nếu dùng đường dẫn khác mặc định.

| Biến | Công dụng |
| --- | --- |
| `KIDO_COMPILER_ROOT` | Thư mục `kido_code_blockly` chứa `scripts` và `firmware`. Mặc định là thư mục chạy Next.js. Project PIO nằm cạnh thư mục này. |
| `KIDO_ESPRESSIF_ROOT` | Thư mục cài Espressif có các thư mục con `frameworks` và `python_env`. Đặt biến này khi cần chỉ định nơi tìm SDK. |
| `KIDO_PIO_EXE` | Đường dẫn đầy đủ đến PlatformIO Core CLI. |
| `KIDO_POWERSHELL_EXE` | Tên hoặc đường dẫn đầy đủ đến PowerShell dùng để chạy hai script. Mặc định là `powershell.exe`. |

Trình duyệt gửi IR của chương trình Blockly đến Route Handler qua một adapter HTTP. Service biên dịch xác thực IR và chọn adapter ESP-IDF hoặc PlatformIO. Adapter Node.js chạy toolchain và trả sự kiện NDJSON gồm dòng nhật ký có mức độ, lỗi có mã, hoặc danh sách ảnh firmware. Web Serial và Web Bluetooth xử lý thiết bị ngay trong trình duyệt. [Luồng và ranh giới triển khai](docs/COMPILER-ARCHITECTURE.md)

Trong **Khối lệnh mở rộng**, chọn **Thư viện ESP32 DevKit V1** hoặc **Thư viện ESP32-S3** theo bo mạch của dự án. Mỗi thư viện có mục riêng để thêm hoặc gỡ độc lập, gồm các khối PWM và servo, động cơ, Wi-Fi và IoT mẫu, toán và logic mở rộng.

## Kiểm tra

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright mặc định mở máy chủ phát triển ở cổng 3100. Đặt `KIDO_PLAYWRIGHT_CHANNEL=msedge` nếu muốn dùng Microsoft Edge đã cài. Để kiểm tra bản production, chạy `npm run start -- --hostname 127.0.0.1 --port 3100` trước khi chạy Playwright.

## Triển khai lên Vercel

1. Đưa phiên bản muốn triển khai lên GitHub. Trong Vercel, chọn **Add New → Project** rồi nhập kho `Lenguyen420/kido_code_blockly`.
2. Dùng preset **Next.js** và giữ **Root Directory** ở thư mục gốc của repo. `package.json` đặt Node.js 24. `vercel.json` cấu hình `npm ci --include=dev` và `npm run build`. Bước `postinstall` tự sao chép tài nguyên Blockly. [Next.js trên Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs) · [Cấu hình Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
3. Chọn **Deploy**. Ứng dụng hiện chạy với dữ liệu cục bộ và không yêu cầu biến môi trường trên Vercel.

Dự án và tuỳ chọn lưu trong IndexedDB theo từng địa chỉ trang. Nếu chuyển dữ liệu từ localhost sang tên miền Vercel, xuất bản sao lưu ở địa chỉ cũ rồi nhập tại **Cài đặt** trên địa chỉ mới.

## Phạm vi Giai đoạn 1

- Bộ mô phỏng thực thi IR tạo từ Blockly trong Web Worker. Mạch ảo hỗ trợ GPIO số, LED ngoài GPIO2 và đầu vào ánh sáng. PWM, servo và động cơ có thể sinh mã nhưng mạch ảo chưa mô phỏng các đầu ra này.
- Chỉ hai mẫu LED và đèn tự động có chương trình chạy được. Trạm thời tiết, servo, robot tránh vật cản và nhà thông minh có thẻ mẫu đang chuẩn bị. Bảng IoT Nhà thông minh và Robot Car có dữ liệu mẫu tương tác riêng.
- Bản nháp tự nhập được lưu dưới dạng văn bản. Chạy mô phỏng dựa trên chương trình khối. Mã sinh cho MicroPython và Arduino ESP32 cần được kiểm tra trên bo mạch và toolchain phù hợp trước khi sử dụng.
- Wi-Fi và IoT dùng dữ liệu mô phỏng cục bộ. Trên Chrome hoặc Edge qua HTTPS hay localhost, chọn **Thiết bị USB** để mở cổng rồi bấm **Chạy khối** để chạy tạm trên ESP32 hoặc Rover đã xác minh MicroPython. Khi rời USB, **Chạy khối** hoạt động trong mô phỏng. Bấm **Đã kết nối** để ngắt USB. Các phiên USB có giới hạn chạy; trên ESP32, chương trình dọn đầu ra khi kết thúc. Bản sao lưu có thể chứa mã người dùng đã nhập.
