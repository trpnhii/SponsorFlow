# SponsorFlow

Demo giao diện **SponsorFlow** — nền tảng minh bạch tài trợ / chứng từ / tác động cho dự án cộng đồng.

Dựa trên mockup sản phẩm và `SponsorFlow_Proposal.pdf`. Luồng Tải chứng từ trên web tĩnh chạy model **PE-Core Tiny ONNX** để kiểm tra tính nguyên bản trong trình duyệt. Màn trích xuất của luồng đó dùng dữ liệu mẫu. Graph Lab local có một luồng OCR thật riêng cho admin.

## Graph Lab local

Yêu cầu Node.js 20 trở lên. Từ thư mục gốc của repository:

```powershell
npm ci
npm run demo:graph
```

1. Mở `http://127.0.0.1:5174/#/login`, chọn **Admin tổ chức**, đăng nhập rồi vào **Graph Lab chứng từ**.
2. Dán khóa từ tệp `.sponsorflow-local/admin-key.txt`. Có thể đặt `SPONSORFLOW_ADMIN_KEY` trước khi chạy server để dùng khóa riêng.
3. Tải ảnh JPG/PNG (tối đa 12 MB) hoặc chọn **Thử ảnh hóa đơn mẫu**. OCR đọc tiếng Việt và tiếng Anh. Đối chiếu nhà cung cấp, mã số thuế bên bán, bên mua, số, ngày và tổng VND với ảnh gốc. Có thể sửa trường sai hoặc để trống trường thiếu.
4. Chọn **Xác nhận và lưu graph**. Bản ghi được lưu theo SHA-256 của ảnh. Mỗi trường giữ dấu vết nguồn OCR hoặc trạng thái đã sửa thủ công. Ảnh gốc và toàn bộ văn bản OCR không được ghi vào kho graph. Dữ liệu đã xác nhận nằm trong `.sponsorflow-local/graph.json`.
5. Thử **Xem MCP tools** hoặc tìm `0001235` với nút **Gọi MCP**. Màn admin dùng MCP client thật để gọi server stdio trong tiến trình riêng.

Ví dụ mẫu có số `0001235`, ngày `2026-08-05` và tổng `2700000` VND. Luồng local hiện hỗ trợ trường cấp hóa đơn, chưa bóc từng dòng hàng và chưa nhận PDF. Điểm nhận dạng chữ là chỉ số OCR toàn ảnh. Xác nhận tạo graph chỉ ghi nhận dữ liệu đã rà soát, còn quy trình phê duyệt chi phí nằm ở mục Phê duyệt. Graph Lab dùng API loopback có khóa và tài khoản admin demo, nên GitHub Pages tĩnh chỉ có thể hiển thị giao diện.

### Kết nối MCP host

Thêm cấu hình stdio theo định dạng của MCP host. Với host dùng `mcpServers`, thay đường dẫn dưới đây bằng đường dẫn tuyệt đối đến checkout:

```json
{
  "mcpServers": {
    "sponsorflow": {
      "command": "node",
      "args": ["E:/Code/build-profile-2026/server/mcp.mjs"]
    }
  }
}
```

Host có thể gọi `search_documents` để tìm số hóa đơn, nhà cung cấp hoặc ngày ISO rồi gọi `get_document_graph` với ID trả về. Ví dụ hỏi “Hóa đơn 0001235 có tổng thanh toán bao nhiêu? Dẫn tên tệp và dòng OCR.” Cả hai tool chỉ đọc kho graph local. Nếu dùng host hoặc model đám mây, dữ liệu tool trả về có thể được chuyển cho nhà cung cấp đó.

### Hỏi LLM ngay trên trang admin

Với Ollama đang chạy tại `127.0.0.1:11434` và một model đã tải có tool calling, đặt tên model trước khi khởi động server:

```powershell
$env:SPONSORFLOW_OLLAMA_MODEL = "qwen3"
npm run demo:graph
```

Nút **Hỏi LLM** hiển thị tên model và lịch sử tool call. Khi chưa cấu hình model, dùng MCP host bên ngoài hoặc kiểm tra tool trực tiếp trong Graph Lab.

Kiểm thử tích hợp: `npm run test:graph`.

## Chạy demo

Cần một HTTP server tĩnh (module ES không mở trực tiếp bằng `file://`).

```bash
# Python
cd web
python -m http.server 5173

# Node (nếu có)
npx serve web
```

Mở: http://localhost:5173

## Các màn hình

| Route | Mô tả |
|-------|--------|
| `#/overview` | Tổng quan ngân sách + việc cần xử lý + trạng thái knowledge graph (luồng Tải lên/OCR → Rà soát → Xác nhận → Graph → Truy vấn, bấm từng chứng từ để xem cạnh và nguồn gốc trường). Đọc `GET /api/graph/overview`, không cần khóa, tự làm mới mỗi 15 giây |
| `#/documents` | Danh sách chứng từ |
| `#/upload` | Tải chứng từ lên |
| `#/analyzing` | Model ONNX phân tích ảnh trên thiết bị |
| `#/extract` | Điểm AI/metadata/JPEG, flag và người duyệt |
| `#/duplicate` | Cảnh báo chứng từ trùng |
| `#/link-impact` | Liên kết khoản chi → hoạt động → tác động |
| `#/budget` | Ngân sách chi tiết |
| `#/activity` | Hoạt động |
| `#/impact` | Chỉ số tác động |
| `#/reports` | Báo cáo nhà tài trợ |
| `#/sponsor` | Góc nhìn nhà tài trợ |

## Hướng dẫn demo theo tính năng

Script đầy đủ F01–F11: [`design/demos/`](../design/demos/)

Bắt đầu tại `#/login`. Tài khoản nhanh: `admin@greenhope.vn` / `demo123`.

## Luồng demo nhanh (sau khi đã login)

1. **Tổng quan** → bấm “Tải chứng từ lên”
2. **Upload** → chọn JPG/PNG của bạn, “Hóa đơn mẫu” hoặc “Ảnh AI mẫu” → “Phân tích bằng AI”
3. **Analyzing** chạy model thật và tự chuyển → **Kết quả trích xuất** → Reviewer/Admin xác minh nếu bị flag
4. **Liên kết tác động** → “Lưu” → **Góc nhìn nhà tài trợ**
5. Thử alert “hóa đơn trùng” trên Tổng quan → màn **Duplicate**
6. **Báo cáo** để xem báo cáo tự động

## Cấu trúc

```
web/
  index.html
  css/app.css
  js/app.js
  js/authenticity-model.js
  assets/logo.jpg
  assets/models/imdet-pe-tiny/
  assets/vendor/onnxruntime/
```

## Model tính nguyên bản

- Runtime: ONNX Runtime Web 1.23.2, WASM một luồng.
- Model: PE-Core Tiny, 12,5 MB, input `1×3×256×256`, output `fake/real` logits.
- Xử lý cục bộ: ảnh không rời trình duyệt.
- Điểm model được kết hợp với metadata và bất thường khối JPEG để tạo `riskScore`.
- Nút “Ảnh AI mẫu” có provenance khai báo nên luôn bị flag; xác suất model vẫn được hiển thị riêng. Ảnh người dùng không có shortcut này.
- Điểm số chỉ là tín hiệu hỗ trợ. Chứng từ mức medium/high bị cách ly và cần Reviewer/Admin quyết định.
- Model card và giấy phép được lưu cùng model trong `assets/models/imdet-pe-tiny/`.
