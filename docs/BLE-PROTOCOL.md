# Kido ESP32 BLE v1

## GATT và định dạng gói

Thiết bị quảng cáo tên riêng `KIDO-ESP32-<12 chữ số hex>` theo địa chỉ Bluetooth của bo. Gói advertising chứa UUID service và scan response chứa tên đầy đủ. Firmware cũ vẫn có thể quảng cáo `KIDO-ESP32`.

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

### Chạy khối trực tiếp trên ESP32

Chọn **USB KIDO-ESP32** hoặc **Bluetooth**, rồi bấm **Chạy khối**. Browser chạy interpreter cho biến, điều kiện, vòng lặp và delay. GPIO, ADC, PWM, servo và motor do ESP32 thực hiện và xác nhận từng lệnh. Khối ghi nhật ký hiển thị giá trị GPIO/ADC mà bo trả về. Chưa kết nối thì **Chạy khối** mở mô phỏng. Firmware cũ có thể vẫn trả PONG và cần được cập nhật một lần qua **Nạp chương trình** để có Live Runtime. Với Bluetooth, ghép đôi bằng mã bo in ra Serial Monitor nếu hệ điều hành yêu cầu. Nếu Windows đang giữ ghép đôi cũ chỉ có mã hóa, hãy ghép lại bằng mã để mở quyền điều khiển GPIO.

BLE xác minh phiên bản Live Runtime bằng opcode `0x05` và phản hồi `0x06` trên kênh PING. Lệnh `0x03` có byte đánh dấu `0xff` trước header và đi qua characteristic nhận văn bản `7da10012-4db8-4662-b149-2f6bec462f7e` đã được mã hóa và ghép đôi xác thực. Bo trả opcode `0x04` qua Notify của kênh PING với cùng Message ID. USB dùng `KIDO/1 LIVE <id> <payload>` và `KIDO/1 ACK <id> <payload>`, mỗi dòng kết thúc bằng LF, ID gồm 4 chữ số hex và payload được mã hóa hex. Hai đường truyền dùng chung payload 9 byte gồm lệnh, mã phiên 32 bit, GPIO, GPIO chiều ngược, và giá trị có dấu 16 bit tính theo phần trăm hoặc độ nhân 100. Phản hồi có 3 byte gồm trạng thái và giá trị 16 bit. Các số nhiều byte dùng little-endian.

Mã lệnh `1–12` lần lượt là bắt đầu, heartbeat, dừng, đặt lại, cấu hình vào, cấu hình ra, ghi số, đọc số, đọc ADC, PWM, servo và motor. Trạng thái `0–5` lần lượt là thành công, lệnh sai, bo bận, phiên hết hạn, GPIO không hợp lệ và lỗi driver. Browser gửi heartbeat mỗi 500 ms trong khi chạy. Khi ngắt BLE hoặc sau 2,5 giây không có lệnh hợp lệ, firmware ngắt PWM và đưa các GPIO đầu ra đã điều khiển xuống mức thấp. **Dừng**, **Đặt lại** và khi chạy xong cũng tắt các đầu ra. Chương trình đã nạp vẫn khởi chạy khi bo khởi động. Khi Live Runtime giành quyền điều khiển, chương trình đã nạp nhường các GPIO cho đến lần khởi động tiếp theo.

### Cấu hình và phạm vi bảo mật

ESP-IDF và PlatformIO dùng chung runtime NimBLE. PING/PONG chạy trực tiếp qua GATT và xác minh nonce cùng loại bo. OTA dùng BLE Secure Connections Just Works để mã hóa đường truyền. Hệ điều hành và bo có thể giữ bond để nối lại, còn quyền ghi flash cần xác nhận vật lý bằng BOOT trên mỗi phiên. Just Works tự nó không xác thực chống giả mạo trung gian. Kênh trao đổi văn bản giữ chính sách ghép đôi xác thực riêng.

Chạy trang trực tiếp trên Chrome hoặc Edge qua `localhost` hoặc HTTPS. Trình duyệt gọi bộ chọn Bluetooth từ thao tác bấm nút. Vercel cung cấp HTTPS cho trang, còn kết nối GATT diễn ra trên máy người dùng.

## Thử E01–E04 trên bo thật

1. Mở terminal ESP-IDF **5.5.x**, vào `firmware/esp32`. Chọn một target bằng `idf.py set-target esp32`, `idf.py set-target esp32s3` hoặc `idf.py set-target esp32c3`, rồi chạy `idf.py build`.
2. Khi đã xác nhận thay firmware trên bo thử nghiệm, dùng `idf.py -p COMx flash monitor` với cổng thật. Firmware này là ứng dụng ESP-IDF riêng. Thao tác flash sẽ thay chương trình đang chạy trên bo.
3. Dùng Chrome hoặc Edge có Web Bluetooth trên HTTPS hoặc localhost. Tạo dự án đúng profile rồi chọn **Kết nối thiết bị → Bluetooth → KIDO-ESP32**.
4. Kiểm tra **Đã nhận PONG** trong **Nhật ký hoạt động** và dòng `PING/PONG` trên console. Bấm **Gửi PING**, ngắt kết nối rồi chọn lại cùng bo để kiểm tra nối lại.

## USB cho firmware KIDO-ESP32

Cùng firmware trả lời qua UART0 ở 115200 baud, 8N1. Dùng cổng USB nối với cầu USB–UART của bo, chẳng hạn CH340. Trong trình lập trình, chọn **Kết nối thiết bị → USB KIDO-ESP32**, sau đó chọn đúng cổng. Chọn **USB MicroPython** để chạy khối trên bo đã cài MicroPython.

Web gửi một dòng `KIDO/1 PING <nonce>`, với nonce gồm 32 ký tự hex viết thường. Firmware trả `KIDO/1 PONG <nonce> <profile>` và kết thúc bằng LF. Log khởi động có thể xuất hiện cùng luồng nối tiếp. Website đợi đúng nonce và profile trước khi báo đã kết nối. Nút **Gửi PING** chạy lại phép thử.

Có thể dùng `idf.py -p COMx monitor` để đối chiếu PING/PONG khi thử Bluetooth. Đóng monitor trước khi kết nối lại USB trên web.

## Nạp chương trình qua Bluetooth OTA

1. Nếu bo đã có OTA v2, ưu tiên nạp bản mới qua Bluetooth bằng trình biên dịch tương ứng với bootloader đang chạy. Kido dùng quyền đã cấp hoặc quy trình ghép đôi của firmware cũ cho lượt chuyển đổi. Với bo chưa có OTA tương thích, cài firmware nền qua USB một lần theo mục bên dưới.
2. Cấp nguồn cho ESP32, rồi chọn **Kết nối thiết bị → Bluetooth** và đúng tên riêng của bo. Bấm **Nạp chương trình** bằng Chrome hoặc Edge trên Windows, hoặc Chrome hỗ trợ Web Bluetooth trên Android.
3. Khi **Nhật ký hoạt động** báo chờ quyền OTA, giữ **BOOT** khoảng 2 giây rồi thả trong lúc bo đang chạy. Cửa sổ chờ là 45 giây. Không bấm **EN/RST** lúc này. Nếu hệ điều hành hiện hộp đồng ý kết nối Bluetooth, xác nhận hộp đó. Phiên OTA dùng Just Works nên không yêu cầu nhập PIN.
4. Chờ **100% · ESP32 đã khởi động lại và xác nhận đang chạy firmware mới qua Bluetooth**. Sau khi đổi trình duyệt, xóa dữ liệu trang hoặc chuyển sang máy khác, chọn lại bo và xác nhận nút BOOT như thường.

Nếu chương trình cần cấu hình Ichi IoT, chỉ giữ **BOOT** một lần cho cả lượt nạp và gửi cấu hình khi cả firmware cũ và mới hỗ trợ tính năng này. Lần nâng cấp từ firmware cũ có thể vẫn cần xác nhận lần hai. Khi bỏ qua nạp vì firmware trùng khớp, bo vẫn cần một lần xác nhận để ghi cấu hình. Xóa cấu hình luôn yêu cầu xác nhận riêng.

Chỉ một thiết bị có thể kết nối với mỗi bo cùng lúc. Quyền sau khi xác nhận hết hạn sau 15 giây nếu chưa bắt đầu ghi. Phiên đang ghi bị hủy khi mất kết nối, bất động 20 giây hoặc quá 10 phút. Dành riêng chân BOOT khi cần nạp Bluetooth. Bo từ chối mở quyền nếu chương trình đang cấu hình chân này làm đầu ra.

### Dùng trên tablet

Mở frontend HTTPS trên trình duyệt hỗ trợ Web Bluetooth của tablet, sau đó chọn bo Bluetooth. Đặt URL HTTPS của dịch vụ biên dịch vào `NEXT_PUBLIC_KIDO_FIRMWARE_API_URL` của frontend và thêm origin frontend vào `CORS_ORIGINS` của dịch vụ.

Nạp qua Bluetooth dùng dịch vụ GATT `7da10021-4db8-4662-b149-2f6bec462f7e`. Runtime luôn được liên kết vào firmware từ cả hai trình biên dịch. Dịch vụ browser chỉ gửi application `.bin`. ESP32 ghi vào slot OTA không chạy, xác minh CRC16 từng sector, SHA-256 toàn ảnh và định dạng ESP-IDF trước khi chọn slot mới. Nhật ký ghi riêng thời gian sinh mã, build, kết nối GATT, kết nối OTA, truyền, xác minh và khởi động lại.

Nếu kết nối mất giữa chừng, firmware hủy phiên ghi dở. Kết nối lại và bấm **Nạp chương trình** để truyền lại từ đầu. ESP32 xác nhận slot mới sau khi runtime và quảng bá BLE sẵn sàng. Nếu kiểm tra khởi động thất bại và slot trước còn hợp lệ, bootloader có thể quay về slot đó. Nếu trình duyệt không kết nối lại được sau reboot, Kido báo chưa xác nhận. Nếu cả hai slot không còn chạy được, nạp lại firmware nền qua USB.

ESP-IDF và PlatformIO hiện dùng hai phiên bản ESP-IDF chính khác nhau. Khi đổi trình biên dịch, hãy nạp USB một lần để đồng bộ bootloader với application mới. [Tài liệu về tương thích bootloader](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-guides/bootloader.html#bootloader-compatibility)

OTA v2 áp dụng cơ chế sector 4 KiB, số thứ tự gói và CRC-16/XMODEM của mẫu Espressif trên các UUID Kido. Web Bluetooth đọc ACK sau mỗi sector. Các trường nhiều byte dùng little-endian. Bo công bố kích thước gói theo ATT MTU đã thương lượng, tối đa 244 byte. Khi đặc tính hỗ trợ, trình duyệt dùng Write Without Response xen kẽ các lần ghi có phản hồi. Sau NACK hoặc timeout, Kido đọc offset đã lưu và thử lại sector tối đa hai lần bằng Write With Response.

| UUID bắt đầu bằng | Thao tác | Dữ liệu |
| --- | --- | --- |
| `7da10022` | Ghi trong phiên được cấp quyền | `01` + kích thước application (4 byte) + mã bo (1 byte) để bắt đầu. `02` và `03` gửi hai nửa SHA-256, mỗi nửa 16 byte. `04` xác minh, `05` kích hoạt, `06` hủy. Mỗi lệnh kết thúc bằng CRC16. |
| `7da10023` | Ghi trong phiên được cấp quyền | Chỉ số sector (2 byte), số thứ tự gói (1 byte) và payload. Gói `0xff` kết thúc sector, mang CRC16 của payload sector. Bo cập nhật ACK sau khi kiểm tra và ghi sector. |
| `7da10024` | Đọc ACK | Phiên bản (1 byte), trạng thái (1 byte), giới hạn gói (2 byte), số byte đã ghi (4 byte), dung lượng slot (4 byte), cờ mã hóa (1 byte), phiên bản chính của bootloader (1 byte), chỉ số slot đích (1 byte) và CRC16 (2 byte). |
| `7da10025` | Đọc qua liên kết đã mã hóa | Phiên bản (1 byte), trạng thái kiểm tra ảnh khi boot (1 byte), chỉ số slot đang chạy (1 byte), 16 byte đầu của SHA-256 ELF trong descriptor ứng dụng. |
| `7da10028` | Ghi và đọc | Ghi `01` để yêu cầu xác nhận BOOT, `00` để hủy yêu cầu, `02` để mã hóa kết nối đọc xác nhận sau reboot. Đọc một byte gồm chờ BOOT `01`, đang mã hóa `02`, đã cấp quyền `03`, hết hạn `04`, hoặc không khả dụng `05`. |

Khi bo ở trạng thái chờ, bit `0x40` của byte 12 trong phản hồi trạng thái cho biết bo hỗ trợ tiếp tục cấu hình sau OTA. Trình duyệt gửi 16 byte ngẫu nhiên kèm lệnh kích hoạt `05` qua BLE đã mã hóa. Bo lưu mã băm gắn với ảnh và phân vùng đích trong NVS rồi xóa bản ghi khi khởi động. Sau khi xác minh firmware mới, trình duyệt gửi `05` cùng 16 byte này đến `7da10028` qua liên kết đã mã hóa trong 60 giây đầu. Mã chỉ dùng một lần để cấp quyền ghi cấu hình trong tối đa 60 giây. Nếu mã hết hạn hoặc không hợp lệ, trình duyệt yêu cầu BOOT.

Các đặc tính `7da10026` và `7da10027` thuộc luồng khóa trên firmware cũ. Trình duyệt còn đọc được khóa đã lưu để hỗ trợ một lượt chuyển đổi OTA. Lượt nạp sau khi chuyển sang cấp quyền theo phiên chỉ dùng đặc tính `7da10028`.

Tham khảo [mẫu BLE OTA Espressif](https://github.com/espressif/esp-iot-solution/blob/master/examples/bluetooth/ble_ota/README.md), [NimBLE ESP-IDF 5.5.4](https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32/api-reference/bluetooth/nimble/index.html) và [API OTA và rollback ESP-IDF 5.5.4](https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32/api-reference/system/ota.html).

Để nghiệm thu trên bo thật, lặp lại quy trình USB rồi BLE với từng trình biên dịch. Sửa khối và nạp BLE hai lần liên tiếp. Thử ngắt nguồn hoặc ngắt Bluetooth khi đang truyền và kiểm tra ứng dụng cũ vẫn khởi động. Với firmware sai dòng chip hoặc sai phiên bản bootloader, kiểm tra Kido từ chối và bo vẫn chạy bản trước. Dùng nhật ký UART và xác nhận GATT sau khởi động để đối chiếu.

## Lưu chương trình Blockly vào flash qua USB

### Trao đổi văn bản bằng khối Bluetooth LE

1. Tạo dự án ESP32 DevKit V1, ESP32-S3 hoặc ESP32-C3. Trong nhóm **Bluetooth LE**, đặt **bật trao đổi Bluetooth LE** vào **khi bắt đầu**.
2. Đặt **nếu có tin nhắn BLE** vào **lặp mãi**. Bên trong, có thể so sánh **văn bản BLE nhận được** với `ON` để bật GPIO26 trên ESP32 DevKit V1, hoặc dùng **gửi văn bản BLE** để trả về trạng thái. Nhánh nhận đọc tối đa một tin đang chờ trong mỗi lượt vòng lặp.
3. Bấm **Nạp chương trình** qua USB bằng ESP-IDF hoặc PlatformIO. Chương trình tự chạy khi ESP32 khởi động lại.
4. Nếu thanh công cụ vẫn hiện **Đã chọn cổng USB nạp**, bấm nút đó để bỏ chọn cổng. Mở Serial Monitor bên ngoài ở 115200 baud. Trên Chrome hoặc Edge dùng **Kết nối thiết bị → Bluetooth** và chọn `KIDO-ESP32`.
5. Khi hệ điều hành hỏi mã ghép đôi, đọc mã sáu chữ số mới nhất từ Serial Monitor và nhập vào hộp thoại hệ điều hành. Sau đó nhập văn bản vào **Nhật ký hoạt động** và bấm **Gửi BLE**. Mỗi tin giới hạn 20 byte UTF-8.

GATT service chương trình có UUID `7da10011-4db8-4662-b149-2f6bec462f7e`. Kênh ghi có UUID `7da10012-4db8-4662-b149-2f6bec462f7e` và yêu cầu link đã mã hóa, xác thực bằng mã ghép đôi. Kênh Notify có UUID `7da10013-4db8-4662-b149-2f6bec462f7e`. Khi đọc kênh Notify, một byte cho biết chương trình đã bật trao đổi hay chưa. Chương trình chỉ trao đổi sau khi bật bằng khối lệnh, thiết bị đã ghép đôi và đăng ký Notify. BLE lưu tối đa bốn tin nhận đang chờ. Bo lưu khóa ghép đôi trong NVS.

Dịch vụ PING/PONG vẫn dùng UUID cũ để nhận diện bo. ESP32 tiếp tục chạy firmware đã nạp khi trình duyệt ngắt kết nối. Trong mô phỏng, trạng thái BLE luôn chưa sẵn sàng và trình chạy sẽ nhắc dùng bo thật khi gặp khối bật BLE.

### Quy trình nạp qua USB

Mở frontend Kido bằng Chrome hoặc Edge sau khi triển khai dịch vụ biên dịch. Xem [cấu hình API biên dịch](../README.md#cấu-hình-api-biên-dịch).

1. Mở dự án ESP32, kéo thả hoặc sửa các khối cần chạy.
2. Chọn **ESP-IDF 5.5.4** hoặc **PlatformIO (PIO Home)** trong **Trình biên dịch**.
3. Trên Chrome hoặc Edge, chọn cổng của bo qua **Kết nối thiết bị → Chọn cổng USB để nạp**, rồi bấm **Nạp chương trình**. Bạn cũng có thể bấm **Nạp chương trình** trước và chọn cổng khi trình duyệt hỏi. Khi firmware sẵn sàng, Kido mở cổng, thử đưa bo vào bootloader qua DTR/RTS và chuyển sang thao tác tay nếu cần. Khi nhật ký hiện **Đang chờ bootloader**, giữ **BOOT**, bấm rồi thả **EN/RST**, sau đó thả **BOOT**.
4. Kido đồng bộ và so sánh các ảnh flash ở 115200 baud. Với BOOT thủ công, Kido ghi ở 115200 baud để giữ nguyên kết nối. Với bo tự reset được, Kido thử tốc độ cao và giảm baud nếu đường truyền mất ổn định. Các ảnh bootloader và bảng phân vùng đã khớp được bỏ qua. Kido chỉ ghi các vùng application đã thay đổi, rồi xác minh lại toàn bộ ảnh đã cập nhật. Serial Monitor dùng 115200 baud.

Trên máy chạy backend, ESP-IDF giữ thư mục `firmware/esp32/build/studio-<target>`, dùng Ninja cho các lượt build tăng dần và bật ccache nếu tìm thấy công cụ. PlatformIO giữ `.pio/build` và dùng thư mục cache object `.pio/kido-object-cache` của dự án PlatformIO. Cache ảnh firmware nằm ở `firmware/esp32/build/firmware-cache-v1`.

Với ESP32, nút BOOT giữ GPIO0 ở mức thấp khi bo khởi động lại. Bấm EN/RST trong lúc giữ BOOT để ROM vào chế độ nạp. [Tài liệu Espressif về bootloader](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)

Nếu nhật ký báo **0x13**, ESP32 đã khởi động từ flash. Tắt nguồn ngoài và, nếu bo tháo được, thử cắm USB trực tiếp vào riêng bo ESP32 để kiểm tra ảnh hưởng của mạch đế. Nếu vẫn gặp 0x13, kiểm tra mạch tự reset và mức GPIO0 khi nhả EN.

Nếu bỏ lỡ thời gian chờ hoặc bo vẫn khởi động từ flash, bấm **Nạp lại với nút BOOT** để mở lại lượt chờ. Nếu đã sửa khối, đợi build hoàn tất trước khi thao tác BOOT.

### Đo hiệu năng luồng nạp

Các lượt đo dưới đây dùng toolchain đã cài trên Windows, profile ESP32 DevKit V1 và chương trình ghi GPIO26. Lượt sửa một khối đổi giá trị chờ từ 471 thành 479 ms. Lượt build đầu dùng thư mục build mới. Các số thời gian này kết thúc khi dịch vụ trả về firmware.

| Ca đo | ESP-IDF trước → sau | PlatformIO trước → sau |
| --- | ---: | ---: |
| Build với thư mục mới | 93,2 → 109,3 giây | 137,1 → 112,9 giây |
| Sửa một khối khi build đã có | 20,7 → 4,6 giây | 12,0 → 11,4 giây |
| Gửi lại cùng mã qua dịch vụ local | 7,87 → khoảng 0,06 giây | 7,78 → khoảng 0,05 giây |

Trước khi tách mã Blockly ra khỏi thư viện component, hồ sơ Ninja ghi khoảng 12 giây để tạo lại `sections.ld` trong một lượt chỉ đổi khối. Sau khi tách, lượt đo tăng dần chỉ biên dịch tệp được sinh rồi liên kết và tạo binary. Lượt đầu sau khi đổi cấu hình build có thể cần cấu hình lại một lần.

So sánh hai firmware thật cho thấy bootloader và bảng phân vùng vẫn khớp. Lượt sửa một khối chỉ đổi 3/30 vùng application trên ESP-IDF và 2/30 trên PlatformIO. Lượng dữ liệu sau khi nén, tính trên các vùng cần gửi, lần lượt giảm từ khoảng 292 KB xuống 23 KB và từ 297 KB xuống 10 KB. Đây là số byte tính từ binary, chưa bao gồm thời gian giao thức, thao tác BOOT/RST, ghi flash hay xác minh trên bo thật.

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

Hai môi trường hỗ trợ GPIO số, ADC, PWM, servo, động cơ, đợi, vòng lặp, điều kiện, biến, toán, logic, in nhật ký và trao đổi văn bản BLE. Các khối Wi-Fi và IoT mẫu báo lỗi lúc sinh mã ESP-IDF.

### Thử mẫu Đèn tự động

- Mở dự án từ mẫu **Đèn tự động** trong trang **Mô phỏng**, bấm **Chạy khối** và kéo thanh **Ánh sáng ảo**. LED ngoài ảo ở GPIO2 bật dưới 35% và tắt từ 35% trở lên.
- Trên ESP32 DevKit V1, nối ngõ analog **AO** của cảm biến vào **GPIO34** và nối GND chung. Dùng cảm biến hỗ trợ nguồn 3,3 V với tín hiệu AO trong khoảng 0–3,3 V. Với ESP32-S3 hoặc ESP32-C3, mẫu dùng **GPIO4** để đọc ADC. [Trình điều khiển ADC của Espressif](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/peripherals/adc_oneshot.html)
- Đổi cả ba ô GPIO điều khiển đèn sang chân LED thật, chẳng hạn GPIO26, rồi bấm **Nạp chương trình**. Che cảm biến rồi chiếu sáng để thử ngưỡng 35%. Có thể thêm khối in giá trị ánh sáng để xem phần trăm ADC trong Serial Monitor và chỉnh ngưỡng theo cảm biến.

- [ESP-IDF 5.5 — Get Started](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/get-started/index.html)
- [Ví dụ ESP-NimBLE của Espressif](https://github.com/espressif/esp-idf/tree/v5.5.2/examples/bluetooth/nimble/bleprph)
- [Web Bluetooth — `requestDevice()`](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice)

## Bluetooth cho Yolo:Bit

Trong dự án **Yolo:Bit**, chọn **Kết nối thiết bị → Bluetooth**. Danh sách của trình duyệt hiển thị cả bo đã đổi tên và thiết bị Bluetooth khác ở gần. Chọn đúng bo Yolo:Bit để Kido kiểm tra dịch vụ UART và MicroPython. Dùng Edge hoặc Chrome trên HTTPS hay localhost. Nếu bo đang kết nối với OhStem App, hãy ngắt kết nối bên đó trước.

Kido dùng dịch vụ Nordic UART `6e400001-b5a3-f393-e0a9-e50e24dcca9e`, ghi vào đặc tính `6e400002-b5a3-f393-e0a9-e50e24dcca9e` và nhận thông báo từ `6e400003-b5a3-f393-e0a9-e50e24dcca9e`. Lệnh gửi tuần tự, tối đa 20 byte mỗi gói, ưu tiên Write With Response và dùng Write Without Response nếu đặc tính chỉ hỗ trợ chế độ đó.

- **B01** hoàn tất khi đã kết nối GATT, tìm đúng hai đặc tính UART và bật Notification.
- **B02–B03** kiểm tra phản hồi MicroPython và module `yolobit` trước khi bật nút chạy và nạp. Khi chạy hoặc nạp chương trình Rover, Kido kiểm tra thêm `forward` và `stop` ở **B04**.
- **B05** là bài thử động cơ riêng đã trả về `KIDO_DONE` trên bo thật. Khi kết nối, Kido chỉ tự chạy các bước xác minh và lệnh dừng ở trạng thái chờ.
- **B06** xác minh Rover trả mã xác nhận sau khi gọi `rover.stop()`. Khi bấm **Dừng** giữa chương trình, Kido hủy lần gửi đang chạy, gửi Ctrl+C rồi gọi lệnh dọn dẹp của chương trình. Kido chờ mã mới từ bo trước khi báo đã dừng.
- **Chạy khối** gửi MicroPython do Blockly sinh, với giới hạn 4 KB cho chạy thử Bluetooth. Có thể dùng USB hoặc **Nạp chương trình** cho mã lớn hơn.

Kido gửi `0x12` để mở phiên lập trình và `0x13` để đóng phiên theo luồng của OhStem App. Kido tự gửi Ctrl+C và ưu tiên Raw REPL. Nếu bo chỉ trả lời Friendly REPL, Kido sẽ gửi phím Enter riêng sau mỗi lệnh.

**Nạp chương trình** lưu mã MicroPython vào `main.py` qua Bluetooth. Nếu chưa kết nối, nút này mở danh sách thiết bị của trình duyệt và tự nạp sau khi bo được chọn và xác minh. Kido ghi từng phần tại vị trí xác định trong tệp tạm rồi đọc lại để đối chiếu dữ liệu. Mỗi phần có tối đa ba lần gửi nếu phản hồi quá hạn hoặc dữ liệu đọc lại bị thiếu. Kido kiểm tra độ dài và thay `main.py` sau khi các phần đều được xác nhận. Thao tác nạp không cần dùng nút trên bo. Chọn **Chạy khối** để chạy thử ngay hoặc để bo chạy `main.py` trong lần khởi động tiếp theo.

Với Raw REPL và Write With Response, Kido gửi phần tệp tối đa 192 byte và rút khoảng cách giữa các gói dữ liệu xuống 20 ms. Nếu quá hạn, dữ liệu đọc lại sai hoặc REPL báo lỗi cú pháp khi truyền nhanh, Kido thử lại cùng vị trí với phần tệp 64 byte và khoảng cách 45 ms. Write Without Response và Friendly REPL dùng nhịp này ngay từ đầu.

Nhật ký hoạt động ghi giờ địa phương cho cảnh báo, lỗi và kết quả thành công. Thu gọn hoặc mở lại bảng bằng nút mũi tên. Chọn **Sao chép nhật ký** nếu cần gửi kết quả trên bo thật.

Sau khi Rover báo sẵn sàng, **Chạy khối** và **Dừng** điều khiển bo đang kết nối. Sau khi ngắt kết nối thiết bị, **Chạy khối** chuyển về mô phỏng. Bluetooth Rover dùng firmware Yolo:Bit. [Hướng dẫn Rover của OhStem](https://wiki.ohstem.vn/robot_rover/rover-orc-junior/lap-trinh) · [Mã nguồn BLE UART và REPL](https://github.com/AITT-VN/yolobit_bluetooth).

Nếu mất BLE, Kido báo trạng thái động cơ chưa xác định. [Tài liệu MicroPython REPL](https://docs.micropython.org/en/latest/reference/repl.html).

## Nạp chương trình Yolo:Bit qua USB

Trong dự án **Yolo:Bit**, cắm cáp USB dữ liệu, chọn **Kết nối thiết bị → USB MicroPython** rồi chọn cổng của bo. Khi bo đã được xác minh, bấm **Nạp chương trình** để lưu mã Blockly vào `main.py`. Kido ghi từng phần vào tệp tạm, kiểm tra độ dài và thay tệp khởi động sau khi ghi xong. Không cần bấm BOOT hay RESET để nạp.

Bo chạy `main.py` vào lần khởi động tiếp theo. Để chạy thử ngay trong phiên USB, chọn **Chạy khối**.

## Thư viện HOME:BIT V3

1. Trong dự án Yolo:Bit, mở **Khối lệnh mở rộng → HOME:BIT V3 → Thêm khối**.
2. Kết nối **USB MicroPython** rồi chọn **Cài driver .py**. Chọn các tệp cần dùng từ bản thư viện HOME:BIT V3 mà bạn có. Kido kiểm tra tệp và các API trên bo sau khi ghi. [Repo HOME:BIT V3 đã đối chiếu](https://github.com/AITT-VN/yolobit_homebit_v3/tree/b49263e19542257f9164def9856b8123332674d0)
3. Chọn **Chạy khối** hoặc **Nạp chương trình**. Sau khi cài driver bằng USB, có thể dùng Bluetooth để gửi chương trình. Khi bấm **Bỏ**, các khối đã đặt và các tệp driver đã cài vẫn được giữ để dự án cũ tiếp tục hoạt động.

| Nhóm khối | Driver |
| --- | --- |
| DHT20 | `homebit3_dht20.py` |
| LCD1602 | `homebit3_lcd1602.py` |
| Mắt nhận hồng ngoại | `homebit3_ir_receiver.py` |
| LED RGB bốn bóng | `homebit3_rgbled.py` |

Quạt, còi, cảm biến lửa, chuyển động và ánh sáng dùng API firmware Yolo:Bit. DHT20 và LCD dùng I²C trên P19/P20 theo driver upstream. Mỗi chương trình dùng được một mắt nhận hồng ngoại vì driver HOME:BIT V3 và Rover đều dùng `Timer(3)`. Các khối HOME:BIT V3 cần thiết bị thật. Bản upstream đã đối chiếu không có giấy phép chung. Kido cung cấp block và generator viết riêng, còn driver được chọn từ tệp cục bộ.

Để tích hợp Home:Bit V2, City:Bit hoặc bộ kit khác, thêm manifest, block, toolbox, bộ tạo mã và danh sách module/API vào danh mục `src/core/extensions/yolobit-kits.ts`. Bộ tạo mã khai báo các driver cần theo từng khối. Quy trình xác minh, truyền USB/BLE và lưu `main.py` dùng chung.
