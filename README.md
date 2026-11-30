# Kido Code Platform

Kido Code Studio là môi trường lập trình STEM, Robotics và IoT bằng tiếng Việt. Giai đoạn 1 chạy trên web và lưu dữ liệu trong trình duyệt bằng IndexedDB.

## Khởi chạy

Yêu cầu Node.js 24 và npm. Bản kiểm tra dùng Node.js 24.16.0 với npm 11.13.0.

```bash
npm ci
npm run dev
```

Mở [Kido Code tại localhost](http://localhost:3000). Trong **Mẫu dự án**, chọn **Đèn LED nhấp nháy** hoặc **Đèn tự động**, sau đó chọn **Chạy khối**. Các bản nháp JavaScript, Python và C++ được lưu riêng theo ngôn ngữ. Các dự án và tệp sao lưu có thể xuất sang JSON.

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

Nhập kho mã nguồn vào Vercel, chọn preset **Next.js**, để thư mục gốc trỏ tới thư mục chứa `package.json` và chọn Node.js 24. Vercel cài phụ thuộc, chạy script `postinstall` để sao chép tài nguyên Blockly và chạy `npm run build`. Ứng dụng dùng bundle và worker cùng nguồn, dữ liệu IndexedDB được lưu riêng theo origin. [Tài liệu Next.js trên Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs) và [cấu hình phiên bản Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## Phạm vi Giai đoạn 1

- Bộ mô phỏng thực thi IR tạo từ Blockly trong Web Worker. Mạch ảo hỗ trợ GPIO số, LED ngoài GPIO2 và đầu vào ánh sáng. PWM, servo và động cơ có thể sinh mã nhưng mạch ảo chưa mô phỏng các đầu ra này.
- Chỉ hai mẫu LED và đèn tự động có chương trình chạy được. Trạm thời tiết, servo, robot tránh vật cản và nhà thông minh có thẻ mẫu đang chuẩn bị. Bảng IoT Nhà thông minh và Robot Car có dữ liệu mẫu tương tác riêng.
- Bản nháp tự nhập được lưu dưới dạng văn bản. Chạy mô phỏng dựa trên chương trình khối. Mã sinh cho MicroPython và Arduino ESP32 cần được kiểm tra trên bo mạch và toolchain phù hợp trước khi sử dụng.
- Wi-Fi và IoT dùng dữ liệu mô phỏng cục bộ. Kết nối thiết bị thật, firmware, Web Serial, MQTT và triển khai dịch vụ là các giai đoạn sau. Bản sao lưu có thể chứa nội dung mã người dùng đã nhập, nên cần giữ tệp ở nơi phù hợp.
