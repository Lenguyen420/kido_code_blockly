# Kido ESP32 BLE v1

## GATT và định dạng gói

Thiết bị quảng cáo `KIDO-ESP32`. Gói advertising chứa UUID service và scan response chứa tên đầy đủ.

| GATT | UUID | Thuộc tính |
| --- | --- | --- |
| Kido | `7da10001-4db8-4662-b149-2f6bec462f7e` | Primary Service |
| RX (bo nhận) | `7da10002-4db8-4662-b149-2f6bec462f7e` | Write With Response, dùng cho PING trực tiếp |
| TX (bo gửi) | `7da10003-4db8-4662-b149-2f6bec462f7e` | Notify |
| Khả năng kết nối | `7da10004-4db8-4662-b149-2f6bec462f7e` | Read, giá trị `0x02` cho GATT trực tiếp |

Mỗi lần ghi hoặc notification là một gói tối đa 20 byte. Header dài 8 byte. Số nguyên 16 bit dùng little-endian.

| Vị trí | Trường |
| --- | --- |
| 0 | Phiên bản `1` |
| 1 | Opcode |
| 2–3 | Message ID từ 1 đến 65535 |
| 4–5 | Tổng số byte payload, tối đa 256 |
| 6–7 | Offset tính theo byte, bắt đầu từ 0 |
| 8–19 | Tối đa 12 byte payload |

Mỗi kết nối có một yêu cầu đang chờ. Các gói cùng yêu cầu có chung phiên bản, opcode, ID và tổng độ dài. Offset phải bằng số byte đã nhận. Firmware bỏ phần yêu cầu dở sau 3 giây giữa hai gói hoặc khi ngắt kết nối. Write With Response xác nhận từng lần ghi GATT. Opcode `0x02` là ACK ở tầng ứng dụng cho `PING`. Kết nối GATT và PING/PONG có tối đa 45 giây sau khi chọn bo. Nút gửi lại PING chờ tối đa 5 giây.

| Opcode | Payload |
| --- | --- |
| `0x01` PING | 16 byte nonce ngẫu nhiên |
| `0x02` PONG | Cùng nonce, sau đó 1 byte profile (`1` ESP32 DevKit V1, `2` ESP32-S3, `3` ESP32-C3) |
| `0x7f` NACK | 1 byte mã lỗi (`1` sai phiên bản, `2` độ dài hoặc offset không hợp lệ, `3` opcode chưa hỗ trợ) |

Website chỉ hiện **Đã kết nối** sau khi xác minh phiên bản, ID, nonce và profile trong PONG nhận từ notification thật. Firmware giới hạn một kết nối. Trình duyệt đọc byte khả năng `0x02` trước khi đăng ký notification và gửi PING. Bản firmware có giá trị `0x01` vẫn yêu cầu ghép đôi để ghi RX. Nếu thiếu characteristic hoặc thiếu giá trị `0x02`, Kido yêu cầu cập nhật firmware qua USB trước khi gửi PING.

### Cấu hình và phạm vi bảo mật

ESP-IDF và PlatformIO dùng cùng nguồn firmware NimBLE. Firmware đời đầu dùng `WRITE_ENC | WRITE_AUTHEN`, bật MITM, báo khả năng `DisplayOnly` và tạo mã sáu số. Khi trình duyệt ghi PING, hệ điều hành cần ghép đôi với thuộc tính được bảo vệ và có thể mở hộp nhập mã. Bản Just Works bỏ MITM và mã nhập tay, nhưng `WRITE_ENC` vẫn buộc thiết lập mã hóa lúc ghi RX, nên thao tác đó vẫn có thể kích hoạt ghép đôi.

Luồng hiện tại dùng GATT trực tiếp cho PING/PONG. RX chỉ có quyền `WRITE`, TX chỉ có `NOTIFY`, characteristic khả năng chỉ có `READ`. Firmware giữ cấu hình Security Manager với Secure Connections, IO `NoInputNoOutput`, MITM tắt và bonding tắt. Firmware và website không yêu cầu ghép đôi trước khi trao đổi PING/PONG.

PING/PONG trao đổi nonce ngẫu nhiên và mã loại bo. Nó xác minh phản hồi của phiên kết nối và profile, không chứng thực danh tính hay bảo mật dữ liệu ứng dụng. Firmware từ chối opcode ngoài PING. Ghi firmware vẫn qua USB và vẫn kiểm tra chip, dung lượng flash, checksum. Các lệnh có tác động hoặc cập nhật BLE sau này cần cơ chế xác thực riêng.

Chạy trang trực tiếp trên Chrome hoặc Edge qua `localhost` hoặc HTTPS. Trình duyệt gọi bộ chọn Bluetooth từ thao tác bấm nút. Vercel cung cấp HTTPS cho trang, còn kết nối GATT diễn ra trên máy người dùng.

## Thử E01–E04 trên bo thật

1. Mở terminal ESP-IDF **5.5.x**, vào `firmware/esp32`. Chọn một target bằng `idf.py set-target esp32`, `idf.py set-target esp32s3` hoặc `idf.py set-target esp32c3`, rồi chạy `idf.py build`.
2. Khi đã xác nhận thay firmware trên bo thử nghiệm, dùng `idf.py -p COMx flash monitor` với cổng thật. Firmware này là ứng dụng ESP-IDF riêng. Thao tác flash sẽ thay chương trình đang chạy trên bo.
3. Dùng Chrome hoặc Edge có Web Bluetooth trên HTTPS hoặc localhost. Tạo dự án đúng profile rồi chọn **Kết nối thiết bị → Bluetooth → KIDO-ESP32**.
4. Kiểm tra **Đã nhận PONG** trong **Nhật ký hoạt động** và dòng `PING/PONG` trên console. Bấm **Gửi PING**, ngắt kết nối rồi chọn lại cùng bo để kiểm tra nối lại.

Phạm vi bản này dừng ở PING/PONG. Lệnh GPIO, Run/Stop và chạy IR qua BLE thuộc E05–E07.

## USB cho firmware KIDO-ESP32

Cùng firmware trả lời qua UART0 ở 115200 baud, 8N1. Dùng cổng USB nối với cầu USB–UART của bo, chẳng hạn CH340. Trong trình lập trình, chọn **Kết nối thiết bị → USB KIDO-ESP32**, sau đó chọn đúng cổng. Chọn **USB MicroPython** để chạy khối trên bo đã cài MicroPython.

Web gửi một dòng `KIDO/1 PING <nonce>`, với nonce gồm 32 ký tự hex viết thường. Firmware trả `KIDO/1 PONG <nonce> <profile>` và kết thúc bằng LF. Log khởi động có thể xuất hiện cùng luồng nối tiếp. Website đợi đúng nonce và profile trước khi báo đã kết nối. Nút **Gửi PING** chạy lại phép thử.

Có thể dùng `idf.py -p COMx monitor` để đối chiếu PING/PONG khi thử Bluetooth. Đóng monitor trước khi kết nối lại USB trên web.

## Lưu chương trình Blockly vào flash qua USB

Trên Windows, mở PowerShell trong thư mục dự án và chạy `npm run dev:esp32`. Nếu đang chạy `npm run dev` ở cùng cổng, dừng phiên đó trước. Mở Kido trên `http://localhost:3000` để tiếp tục dùng các dự án đã lưu trên địa chỉ này.

1. Mở dự án ESP32, kéo thả hoặc sửa các khối cần chạy.
2. Chọn **ESP-IDF 5.5.4** hoặc **PlatformIO (PIO Home)** trong **Trình biên dịch**.
3. Bấm **Nạp chương trình** trên Chrome hoặc Edge rồi chọn cổng của bo nếu được hỏi. Kido tự biên dịch nếu cần. Với cả ESP-IDF và PlatformIO, đợi nhật ký hiện **Đang chờ bootloader**, giữ **BOOT**, bấm rồi thả **EN/RST**, sau đó thả **BOOT**. Kido mở cổng và chờ 15 giây cho thao tác này, rồi kết nối bootloader, ghi và xác minh dữ liệu flash trước khi khởi động lại bo.
4. **Nhật ký hoạt động** hiển thị phần trăm khi ghi flash và báo thành công ở 100% sau khi xác minh. Chương trình tự chạy khi bo khởi động lại. Để xem dữ liệu Serial thông thường, có thể mở Serial Monitor bên ngoài ở 115200 baud sau khi giải phóng cổng USB trong Kido.

Với ESP32, nút BOOT giữ GPIO0 ở mức thấp khi bo khởi động lại. Bấm EN/RST trong lúc giữ BOOT để ROM vào chế độ nạp. [Tài liệu Espressif về bootloader](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)

Nếu nhật ký báo **0x13**, ESP32 đã khởi động từ flash. Tắt nguồn ngoài và, nếu bo tháo được, thử cắm USB trực tiếp vào riêng bo ESP32 để kiểm tra ảnh hưởng của mạch đế. Nếu vẫn gặp 0x13, kiểm tra mạch tự reset và mức GPIO0 khi nhả EN.

Nếu bỏ lỡ thời gian chờ hoặc bo vẫn khởi động từ flash, bấm **Nạp lại với nút BOOT** để mở lại lượt chờ. Nếu đã sửa khối, đợi build hoàn tất trước khi thao tác BOOT.

### Nạp từ PowerShell

Trong dự án ESP32, mở mẫu **Đèn LED nhấp nháy** hoặc tạo chương trình, rồi bấm **Xuất mã nguồn**. Phần mở rộng `.esp-idf.cpp` hoặc `.platformio.cpp` cho biết trình biên dịch đã chọn. Firmware sau khi nạp sẽ chạy khối **khi bắt đầu** một lần và thực thi khối **lặp mãi** sau mỗi lần bật nguồn hoặc bấm RST. USB KIDO-ESP32 và Bluetooth vẫn hỗ trợ PING/PONG.

Chạy lệnh sau từ thư mục dự án trong PowerShell. Nếu chưa kích hoạt ESP-IDF, script tìm bản 5.5.x và môi trường Python trong `C:\Espressif`. Có thể truyền `-EspressifRoot` nếu đã cài ở thư mục khác.

```powershell
.\scripts\build-esp32-program.ps1 -Source "$env:USERPROFILE\Downloads\Đèn LED nhấp nháy.esp-idf.cpp"
```

Để nạp firmware vào bo, sao lưu chương trình cũ nếu cần, ngắt phiên USB trong Kido và thêm `-Port` với cổng USB của bo. Nếu đã phải giữ **BOOT**, bấm rồi thả **RST** và thả **BOOT** để vào bootloader, dùng thêm `-ManualBoot`. Lệnh bên dưới dùng chế độ đó và cổng COM6 làm ví dụ.

```powershell
.\scripts\build-esp32-program.ps1 -Source "$env:USERPROFILE\Downloads\Đèn LED nhấp nháy.esp-idf.cpp" -Port COM6 -ManualBoot
```

Script mặc định dùng target `esp32` cho ESP32 DevKit V1. Dùng `-Target esp32s3` hoặc `-Target esp32c3` nếu đã chọn profile tương ứng trong dự án. Mở Serial Monitor ở 115200 baud để xem dòng `Starting Blockly program`. Với mẫu LED, kết nối LED phù hợp vào GPIO2. Bấm RST để kiểm tra chương trình tự chạy lại, kể cả khi đóng trình duyệt.

Để biên dịch mã đã xuất bằng PlatformIO, chạy lệnh sau từ `kido_code_blockly`. Thay `-Target` bằng cấu hình bo tương ứng. Bootloader, bảng phân vùng, firmware và `kido-flash.json` nằm trong thư mục `.pio/build/<env>` của dự án PIO.

```powershell
.\scripts\build-esp32-pio.ps1 -Source "$env:USERPROFILE\Downloads\Chương trình.platformio.cpp" -Target esp32s3
```

Hai môi trường hỗ trợ GPIO số, cảm biến ánh sáng qua ADC, đợi, vòng lặp, điều kiện, biến, toán, logic và in nhật ký. Các khối PWM, servo, động cơ, Wi-Fi và IoT báo lỗi lúc sinh mã. Bluetooth của firmware hỗ trợ phép thử PING/PONG.

### Thử mẫu Đèn tự động

- Mở dự án từ mẫu **Đèn tự động** trong trang **Mô phỏng**, bấm **Chạy khối** và kéo thanh **Ánh sáng ảo**. LED ngoài ảo ở GPIO2 bật dưới 35% và tắt từ 35% trở lên.
- Trên ESP32 DevKit V1, nối ngõ analog **AO** của cảm biến vào **GPIO34** và nối GND chung. Dùng cảm biến hỗ trợ nguồn 3,3 V với tín hiệu AO trong khoảng 0–3,3 V. Với ESP32-S3 hoặc ESP32-C3, mẫu dùng **GPIO4** để đọc ADC. [Trình điều khiển ADC của Espressif](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/peripherals/adc_oneshot.html)
- Đổi cả ba ô GPIO điều khiển đèn sang chân LED thật, chẳng hạn GPIO26, rồi bấm **Nạp chương trình**. Che cảm biến rồi chiếu sáng để thử ngưỡng 35%. Có thể thêm khối in giá trị ánh sáng để xem phần trăm ADC trong Serial Monitor và chỉnh ngưỡng theo cảm biến.

- [ESP-IDF 5.5 — Get Started](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/get-started/index.html)
- [Ví dụ ESP-NimBLE của Espressif](https://github.com/espressif/esp-idf/tree/v5.5.2/examples/bluetooth/nimble/bleprph)
- [Web Bluetooth — `requestDevice()`](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice)

## Bluetooth cho Yolo:Bit Rover

Trong dự án **Yolo:Bit Rover**, chọn **Kết nối thiết bị → Bluetooth**, rồi chọn đúng tên của bo. Nếu bo đã đổi tên và không xuất hiện, bật **Tìm cả bo đã đổi tên** trước khi bấm Bluetooth. Dùng Edge hoặc Chrome trên HTTPS hay localhost. Nếu bo đang kết nối với OhStem App, hãy ngắt kết nối bên đó trước.

Kido dùng dịch vụ Nordic UART `6e400001-b5a3-f393-e0a9-e50e24dcca9e`, ghi vào đặc tính `6e400002-b5a3-f393-e0a9-e50e24dcca9e` và nhận thông báo từ `6e400003-b5a3-f393-e0a9-e50e24dcca9e`. Lệnh gửi tuần tự, tối đa 20 byte mỗi gói, ưu tiên Write With Response và dùng Write Without Response nếu đặc tính chỉ hỗ trợ chế độ đó.

- **B01** hoàn tất khi đã kết nối GATT, tìm đúng hai đặc tính UART và bật Notification.
- **B02–B04** tự chạy theo thứ tự. Kido chờ kết quả `123456`, hai mốc `KIDO_START` và `KIDO_END`, rồi kiểm tra thư viện Rover có `forward` và `stop`.
- **B05** là bài thử động cơ riêng đã trả về `KIDO_DONE` trên bo thật. Khi kết nối, Kido chỉ tự chạy các bước xác minh và lệnh dừng ở trạng thái chờ.
- **B06** xác minh Rover trả mã xác nhận sau khi gọi `rover.stop()`. Khi bấm **Dừng** giữa chương trình, Kido hủy lần gửi đang chạy, gửi Ctrl+C rồi gọi lệnh dọn dẹp của chương trình. Kido chờ mã mới từ bo trước khi báo đã dừng.
- **B07** dùng cùng nút **Chạy khối** để gửi MicroPython do Blockly sinh. Giới hạn lệnh mã hóa là 4 KB. Chương trình vượt giới hạn có thể chạy qua USB.

Với tên quảng bá `ohstem-yolobit…`, mỗi phép thử gửi `0x12` để mở phiên lập trình và `0x13` để đóng phiên theo luồng của OhStem App.

Nhật ký hoạt động ghi giờ địa phương cho cảnh báo, lỗi và kết quả thành công. Thu gọn hoặc mở lại bảng bằng nút mũi tên. Chọn **Sao chép nhật ký** nếu cần gửi kết quả trên bo thật.

Sau khi Rover báo sẵn sàng, **Chạy khối** và **Dừng** điều khiển bo đang kết nối. Sau khi ngắt kết nối thiết bị, **Chạy khối** chuyển về mô phỏng. Bluetooth Rover dùng firmware Yolo:Bit. [Hướng dẫn Rover của OhStem](https://wiki.ohstem.vn/robot_rover/rover-orc-junior/lap-trinh) · [Mã nguồn BLE UART và REPL](https://github.com/AITT-VN/yolobit_bluetooth).

Nếu nhật ký chỉ có TX và bo đang chạy chương trình, mở lại **Kết nối thiết bị** và chọn **Dừng chương trình trên bo và kết nối lại**. Tùy chọn này gửi Ctrl+C để ngắt chương trình trước khi thử B02. Nếu mất BLE, Kido báo trạng thái động cơ chưa xác định. [Tài liệu MicroPython REPL](https://docs.micropython.org/en/latest/reference/repl.html).
