# Chuyển bảng phân vùng OTA cho ESP32 qua USB

1. Đưa bo vào chế độ nạp bằng **BOOT** và **EN/RST**. Kiểm tra cổng USB bằng `python -m esptool --port COM6 --before no_reset flash_id`. Bố cục này cần Flash tối thiểu 4 MB. Đổi `COM6` theo cổng của bo. [Hướng dẫn chế độ nạp ESP32](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)
2. Nếu cần giữ bản phục hồi, đọc Flash vào một tệp riêng trước khi ghi. Với bo 4 MB, chạy `python -m esptool --port COM6 --before no_reset read_flash 0x0 0x400000 backup.bin`. Giữ tệp sao lưu ở máy local vì có thể chứa cấu hình thiết bị hoặc khóa ghép đôi BLE.
3. Nạp **bộ firmware đầy đủ** bằng USB từ một bản build. Dùng nút **Nạp chương trình** với USB trong Ichi Coder hoặc lệnh `write_flash` với các file rời và offset trong `flasher_args.json` của ESP-IDF hoặc `kido-flash.json` của PlatformIO. Với ESP32, bộ này có bootloader 4 MB tại `0x1000`, bảng phân vùng tại `0x8000`, app tại `0x10000` và `otadata` trống (8 KiB `0xff`) tại `0x390000`. Nếu manifest PlatformIO thiếu `otadata`, Ichi Coder bổ sung phần này từ bảng của bản build. Dùng file rời để giữ vùng trống giữa các đoạn. [Tài liệu esptool](https://docs.espressif.com/projects/esptool/en/latest/esp32/esptool/basic-commands.html)
4. Khởi động lại bo và kiểm tra USB, ghép đôi BLE, rồi thử OTA với firmware từ cùng trình biên dịch đã dùng để nạp bootloader. Hai slot mới bắt đầu ở `0x10000` và `0x1D0000`, mỗi slot `0x1C0000` byte. Firmware chặn cập nhật Bluetooth vào slot cũ. Slot OTA cũ bị chồng lấn bởi bố cục mới, nên bản sao lưu qua USB là đường phục hồi của lần chuyển này.

Các vùng NVS tại `0x9000` (24 KiB) và PHY tại `0xF000` (4 KiB) giữ nguyên offset và kích thước. Lệnh nạp cần tránh ghi vào các vùng đó và tránh `erase_flash`, `--erase-all` hoặc file `.bin` gộp phủ qua chúng. `otadata` cũ tại `0x1F0000` nằm trong slot OTA mới và sẽ được ghi đè trong lần cập nhật vào slot đó.

Khi tái sử dụng thư mục build có `sdkconfig` cũ, hãy sao lưu rồi để công cụ tạo lại cấu hình từ `sdkconfig.defaults`. Kiểm tra cấu hình Flash của bản build ESP32 là `4MB` trước khi nạp.

## Cấu hình Ichi IoT trên bo

1. Nạp firmware và bảng phân vùng OTA mới qua USB. Firmware tự chọn **Education Mode** khi Flash Encryption tắt, lưu vào namespace `ichi_edu` trong NVS thường. Dữ liệu trong chế độ này có thể bị đọc khi truy cập vật lý vào Flash. Khi Flash Encryption đã bật, **Secure Mode** dùng `ichi_nvs` và `ichi_keys`. Hai chế độ dùng cấu hình riêng. Firmware không tự đổi Flash Encryption hay ghi eFuse. [Tài liệu mã hóa NVS của Espressif](https://docs.espressif.com/projects/esp-idf/en/v5.5.1/esp32/api-reference/storage/nvs_encryption.html)
2. Liên kết Device với dự án Blockly, rồi cấp Device Token từ trang thiết bị. Kết nối **USB ESP32** hoặc ghép đôi BLE đã xác thực trong editor. Mở **Cấu hình Ichi IoT**, nhập Wi-Fi, Device Token và địa chỉ MQTT mà ESP32 truy cập được. Dùng `mqtts://` với chứng chỉ được firmware tin cậy. `mqtt://` chỉ dành cho thử nghiệm trên mạng nội bộ tin cậy.
3. **Lưu vào bo** thay thế cấu hình hiện tại. **Xóa cấu hình trên bo** chỉ xóa khóa NVS của cấu hình Ichi đang dùng, giữ cấu hình hệ thống và thông tin ghép đôi BLE. Đây là xóa logic. Dữ liệu Education cũ có thể vẫn còn trong Flash cho đến khi NVS thu hồi vùng lưu. Bo khởi động lại sau khi trả ACK. Nếu cần, nhấn **EN/RST**. Để vô hiệu token cũ, thu hồi token trên trang thiết bị.

## Dự án Blockly mẫu

Trong **Mẫu dự án → IoT**, chọn **ICHI IOT · Đèn LED GPIO25** hoặc **ICHI IOT · Trạm DHT20**. Cả hai dùng ESP32 DevKit V1. Có thể nhập trực tiếp tệp JSON của [LED GPIO25](../src/core/iot/samples/ichi-led-gpio25.json) và [DHT20](../src/core/iot/samples/ichi-dht20.json).

Từ editor, mở **Ichi IoT Dashboard → Thiết lập nhanh**. Mẫu LED tạo công tắc trên V0 Boolean Output. Mẫu DHT20 tạo hai biểu đồ Float Input, với nhiệt độ (°C) trên V0 và độ ẩm (%) trên V1. DHT20 dùng SDA GPIO21 và SCL GPIO22.

Đặt `ICHI_IOT_DEVICE_MQTT_ENDPOINT` ở môi trường server frontend thành địa chỉ MQTT mà ESP32 truy cập được. Trong Blockly, mở **SSID / mật khẩu** ngay trên khối Wi-Fi, nhập thông tin rồi bấm **Nạp chương trình** bằng ESP-IDF hoặc PlatformIO. Editor gửi cấu hình sau khi xác nhận nạp firmware qua USB/BLE. Với thiết bị mới, editor tự cấp token. Nếu bo chưa có token của thiết bị và token đã được cấp trước đó, editor hỏi trước khi đổi. Thông tin Wi-Fi chỉ tồn tại trong phiên editor. Editor báo trạng thái Education hoặc Secure khi provisioning.
