# Kido ESP32 BLE v1

## GATT và định dạng gói

Thiết bị quảng cáo `KIDO-ESP32`. Gói advertising chứa UUID service và scan response chứa tên đầy đủ.

| GATT | UUID | Thuộc tính |
| --- | --- | --- |
| Kido | `7da10001-4db8-4662-b149-2f6bec462f7e` | Primary Service |
| RX (bo nhận) | `7da10002-4db8-4662-b149-2f6bec462f7e` | Write With Response, bắt buộc mã hóa và ghép đôi xác thực |
| TX (bo gửi) | `7da10003-4db8-4662-b149-2f6bec462f7e` | Notify |

Mỗi lần ghi hoặc notification là một gói tối đa 20 byte. Header dài 8 byte. Số nguyên 16 bit dùng little-endian.

| Vị trí | Trường |
| --- | --- |
| 0 | Phiên bản `1` |
| 1 | Opcode |
| 2–3 | Message ID từ 1 đến 65535 |
| 4–5 | Tổng số byte payload, tối đa 256 |
| 6–7 | Offset tính theo byte, bắt đầu từ 0 |
| 8–19 | Tối đa 12 byte payload |

Mỗi kết nối có một yêu cầu đang chờ. Các gói cùng yêu cầu có chung phiên bản, opcode, ID và tổng độ dài. Offset phải bằng số byte đã nhận. Firmware bỏ phần yêu cầu dở sau 3 giây giữa hai gói hoặc khi ngắt kết nối. Write With Response xác nhận từng lần ghi GATT. Opcode `0x02` là ACK ở tầng ứng dụng cho `PING`. Lần kết nối đầu dành tối đa 45 giây sau khi chọn bo, gồm ghép đôi và PING/PONG. Nút gửi lại PING chờ tối đa 5 giây.

| Opcode | Payload |
| --- | --- |
| `0x01` PING | 16 byte nonce ngẫu nhiên |
| `0x02` PONG | Cùng nonce, sau đó 1 byte profile (`1` ESP32 DevKit V1, `2` ESP32-S3, `3` ESP32-C3) |
| `0x7f` NACK | 1 byte mã lỗi (`1` sai phiên bản, `2` độ dài hoặc offset không hợp lệ, `3` opcode chưa hỗ trợ) |

Website chỉ hiện **Đã kết nối** sau khi xác minh phiên bản, ID, nonce và profile trong PONG nhận từ notification thật. Firmware giới hạn một kết nối, yêu cầu LE Secure Connections có passkey xác thực và in passkey ngẫu nhiên sáu chữ số trên console của bo. Website không lưu passkey. Firmware chỉ phản hồi qua kết nối đã mã hóa và xác thực. Passkey xác nhận bo đang ghép đôi; kết quả này không phải chứng nhận danh tính thiết bị bằng chứng chỉ.

## Thử E01–E04 trên bo thật

1. Mở terminal ESP-IDF **5.5.x**, vào `firmware/esp32`. Chọn một target bằng `idf.py set-target esp32`, `idf.py set-target esp32s3` hoặc `idf.py set-target esp32c3`, rồi chạy `idf.py build`.
2. Khi đã xác nhận thay firmware trên bo thử nghiệm, dùng `idf.py -p COMx flash monitor` với cổng thật. Giữ console mở để đọc passkey. Firmware này là ứng dụng ESP-IDF riêng, thao tác flash sẽ thay chương trình đang chạy trên bo.
3. Dùng Chrome hoặc Edge có Web Bluetooth trên HTTPS hoặc localhost. Tạo dự án đúng profile rồi chọn **Kết nối thiết bị → Bluetooth → KIDO-ESP32**. Nhập passkey nếu hệ điều hành yêu cầu.
4. Kiểm tra **Đã nhận PONG** trên web, gói TX/RX trong **Nhật ký BLE** và dòng `PING/PONG` trên console. Bấm **Gửi PING** để lặp lại, sau đó thử ngắt kết nối.

Phạm vi bản này dừng ở PING/PONG. Lệnh GPIO, Run/Stop và chạy IR qua BLE thuộc E05–E07.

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

Với tên quảng bá `ohstem-yolobit…`, mỗi phép thử gửi `0x12` để mở phiên lập trình và `0x13` để đóng phiên theo luồng của OhStem App. Nhật ký ghi cả hai byte để đối chiếu trên bo thật.

Nhật ký ghi giờ UTC, UUID, byte, chữ, hex, chế độ ghi, kết quả và lỗi. Thu gọn hoặc mở lại bảng bằng mũi tên cạnh bảng. Chọn **Sao chép nhật ký** nếu cần gửi kết quả trên bo thật.

Sau khi Rover báo sẵn sàng, **Chạy khối** và **Dừng** điều khiển bo đang kết nối. Sau khi ngắt kết nối thiết bị, **Chạy khối** chuyển về mô phỏng. Bluetooth Rover dùng firmware Yolo:Bit. [Hướng dẫn Rover của OhStem](https://wiki.ohstem.vn/robot_rover/rover-orc-junior/lap-trinh) · [Mã nguồn BLE UART và REPL](https://github.com/AITT-VN/yolobit_bluetooth).

Nếu nhật ký chỉ có TX và bo đang chạy chương trình, mở lại **Kết nối thiết bị** và chọn **Dừng chương trình trên bo và kết nối lại**. Tùy chọn này gửi Ctrl+C để ngắt chương trình trước khi thử B02. Nếu mất BLE, Kido báo trạng thái động cơ chưa xác định. [Tài liệu MicroPython REPL](https://docs.micropython.org/en/latest/reference/repl.html).
