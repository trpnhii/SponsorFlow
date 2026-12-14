# Graph Lab qua Docker và Tailscale Funnel

Web được công khai. Chat knowledge base và dữ liệu demo đọc/ghi qua SQLite; OCR, xác nhận, graph quản trị, MCP và LLM vẫn yêu cầu Bearer key admin.
Tài khoản demo trong frontend chỉ điều khiển giao diện, không phải xác thực backend.
MCP hiện chạy stdio nội bộ; `/api/graph/mcp` là API của demo, không phải endpoint MCP Streamable HTTP cho client ngoài.

## Xem giao diện local

```powershell
npm ci
$env:PORT='5180'
npm run demo:graph
```

- Mở `http://127.0.0.1:5180/#/graph-lab`, đăng nhập demo `admin@greenhope.vn` / `demo123`, nhập khóa trong `.sponsorflow-local/admin-key.txt`. Để trống backend HTTPS nếu dùng địa chỉ local này.
- Admin xem toàn bộ knowledge base: thống kê, graph Cytoscape kéo/zoom/chọn nút, lọc chứng từ/loại nút, danh sách phân trang, chi tiết giá trị và provenance, xuất JSON. Endpoint `GET /api/graph/knowledge` không cắt ở 20 chứng từ. Nút nhà cung cấp/bên mua dùng chung được gộp theo ID; document inspector vẫn giữ facts/provenance riêng nếu có khác biệt giữa các bản OCR.
- Khối OCR bên dưới dùng JPG/PNG tối đa 12 MB, cần xác nhận trước khi lưu vào kho. Không tự đưa các dòng mock ở dashboard cũ vào graph.
- Mở `http://127.0.0.1:5180/#/knowledge-chat` với tài khoản demo bất kỳ. Trang tự kết nối knowledge base, không cần điền Funnel hay khóa. Chat đọc chứng từ đã seed trong SQLite (`.sponsorflow-local/sponsorflow.sqlite`).
- Chế độ mặc định là **Tra cứu qua MCP**, chưa dùng LLM. Thử `Liệt kê chứng từ`, `0001235`, tên nhà cung cấp. Kết quả có thẻ nguồn và tool trace. Truy vấn tìm kiếm giới hạn 20 kết quả/lượt; hãy thu hẹp từ khóa. Không giả lập suy luận tự do khi chưa có LLM.
- Khóa reader chỉ gọi được status và chat, không được OCR/confirm/knowledge/MCP quản trị. Hiện reader đọc mọi chứng từ đã xác nhận của kho demo chung, chưa có phạm vi theo tổ chức hoặc từng người. Không cấp khóa này cho dữ liệu ngoài phạm vi người dùng được phép xem.
- Hội thoại và khóa chỉ ở bộ nhớ tab; thao tác đăng xuất xóa chúng. Lịch sử hiển thị khi chuyển trang trong cùng phiên, không lưu xuống server hoặc localStorage. LLM mode khi được cấu hình có thể nhận tối đa 10 tin nhắn gần nhất; chế độ tra cứu MCP không diễn giải câu hỏi tiếp nối.

UI graph dùng Cytoscape.js được vendor tại `web/assets/vendor/cytoscape/` kèm giấy phép MIT để chạy cùng GitHub Pages. Bố cục chat tham khảo https://www.assistant-ui.com/components (thread, composer, source cards/tool trace), triển khai bằng JS/CSS hiện có, không cài React/assistant-ui.

Kiểm tra: `npm run test:graph` bao gồm OCR thật → confirm → MCP; quyền reader; chat dẫn nguồn; snapshot đủ 25 chứng từ và gộp vendor; CORS và quota.

Để dùng reader ở public mode, cấu hình `SPONSORFLOW_READER_KEY_FILE` bằng secret file riêng tối thiểu 32 ký tự, khác admin (hoặc `SPONSORFLOW_READER_KEY` ở môi trường backend). Không cấu hình thì reader bị tắt ở public mode. Compose mount riêng hai file `secrets/graph-admin-key.txt` và `secrets/graph-reader-key.txt`.

## Chuẩn bị và chạy trên Windows

1. Khởi động Docker Desktop (Linux containers). Tailscale phải đăng nhập và kết nối thành công.
2. Sao chép `.env.example` thành `.env`, đặt `SPONSORFLOW_PUBLIC_ORIGIN` bằng origin HTTPS thật của máy Tailscale (không thêm `/` cuối). Có thể xem hostname bằng `tailscale status --json` → `Self.DNSName`, bỏ dấu chấm cuối.
3. Tạo khóa ngẫu nhiên trên máy, không đưa vào chat, Git hoặc frontend:

```powershell
node --input-type=module -e "import {mkdirSync,writeFileSync} from 'node:fs'; import {randomBytes} from 'node:crypto'; mkdirSync('secrets',{recursive:true}); writeFileSync('secrets/graph-admin-key.txt',randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});"
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {randomBytes} from 'node:crypto'; writeFileSync('secrets/graph-reader-key.txt',randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});"
docker compose up -d --build
```

Khóa được mount read-only tại `/run/secrets/graph_admin_key`. Compose secrets ở máy local là file mount, không phải kho mã hóa; bảo vệ quyền đọc file trên Windows. Dữ liệu mới dùng volume `graph-data`, không tự sao chép graph local cũ.

Khóa chat read-only được mount tại `/run/secrets/graph_reader_key`; chỉ cấp khóa này cho người dùng thử chat, không cấp khóa admin. Hai khóa public này độc lập với các khóa trong `.sponsorflow-local/` của server Node local.

4. Kiểm tra API qua Docker trước khi mở Funnel (thay hostname cho đúng):

```powershell
curl.exe -i -H "Host: your-machine.your-tailnet.ts.net" -H "Origin: https://trpnhii.github.io" http://127.0.0.1:5175/api/graph/status
```

Phải trả `401` khi chưa có khóa. Thiếu Origin, Origin không đúng Pages hoặc Host khác phải trả `403`.

5. Bật Funnel cho đúng cổng backend:

```powershell
tailscale funnel --bg http://127.0.0.1:5175
tailscale funnel status
```

Nếu CLI báo `Funnel is not enabled on your tailnet`, chủ tài khoản cần mở link `/f/funnel?node=...` do CLI trả về để bật tính năng. Không tắt xác minh TLS để vượt lỗi chứng chỉ relay. Lệnh `--bg` lưu cấu hình Funnel; backend Docker cần chạy và máy cần online để truy cập được. Cấu hình Compose tự restart container khi Docker Engine khởi động lại, nhưng Docker Desktop vẫn phải được khởi động trên Windows.

Mở frontend GitHub Pages tại `https://trpnhii.github.io/SponsorFlow/#/graph-lab`, chọn tài khoản demo admin rồi nhập khóa riêng. Public backend chỉ phục vụ API, không phục vụ frontend/static files. Kiểm tra từ mạng ngoài: không có khóa không thể upload hoặc đọc graph. Không trỏ Funnel vào thư mục repo hoặc static server khác.

## Phạm vi bảo vệ

### Frontend GitHub Pages, backend Funnel

Frontend triển khai tại `https://trpnhii.github.io/SponsorFlow/`; backend vẫn chạy Docker trên máy này.
Đặt `.env`:

```dotenv
SPONSORFLOW_PUBLIC_ORIGIN=https://your-machine.your-tailnet.ts.net
SPONSORFLOW_FRONTEND_ORIGIN=https://trpnhii.github.io
```

CORS dùng origin, nên không thêm `/SponsorFlow/`. Mọi project Pages trên cùng `trpnhii.github.io` chia sẻ origin; CORS không phân quyền theo đường dẫn và không thay thế khóa backend.

Sau khi đổi cấu hình, chạy `docker compose up -d --force-recreate`. Trên GitHub Pages, mở Graph Lab; địa chỉ Funnel đã điền sẵn, chỉ cần nhập khóa truy cập. Địa chỉ chỉ được dùng sau khi bấm Kết nối, không đọc từ query string; khóa chỉ nằm trong bộ nhớ tab, mất khi reload hoặc logout. Không có khóa trong repo/GitHub Actions/frontend.

GitHub Pages điền sẵn URL Funnel `https://precision-7670.tailb127f9.ts.net` từ `FUNNEL_ORIGIN` trong `web/js/graph-connection.js`, nên người dùng chỉ cần nhập khóa. Local vẫn để trống để gọi API cùng origin. Tuyệt đối không điền khóa vào frontend. API URL không phải bí mật. Frontend từ chối HTTP, URL chứa credentials/query/path; không theo redirect khi gửi khóa.

API xử lý OPTIONS không cần khóa cho đúng origin, GET/POST thực tế luôn cần khóa. Chỉ cho phép Authorization, Content-Type, X-Filename; không dùng cookie hoặc CORS wildcard. Origin lạ bị chặn; client ngoài trình duyệt vẫn có thể bỏ/giả Origin nên xác thực Bearer luôn bắt buộc.

Public mode bắt buộc có Origin đúng `SPONSORFLOW_FRONTEND_ORIGIN`: thiếu Origin, `Origin: null`, origin backend, domain khác đều bị từ chối. Origin là header có thể bị script giả mạo, không phải bằng chứng request thực sự đến từ Pages. Request từ trình duyệt xuất phát từ IP người dùng, không phải IP máy chủ GitHub; do đó không dùng allowlist IP GitHub. Local mode vẫn hỗ trợ truy cập cùng địa chỉ và công cụ local.

Giới hạn bổ sung áp dụng toàn process, không thể né bằng đổi IP hoặc giả X-Forwarded-For:

| Lớp | Burst tối đa | Tốc độ hồi token |
| --- | --- | --- |
| Toàn bộ API, kể cả request sai Origin/khóa và OPTIONS; mọi path ở public mode | 60 | 120/phút |
| OCR đã xác thực | 2 | 10/phút |
| Chat/ask đã xác thực, dùng chung quota | 5 | 30/phút |
| MCP trực tiếp đã xác thực | 10 | 60/phút |

Token bucket cho phép burst đến mức nêu trên, sau đó hồi dần; đây không phải giới hạn cứng trong mọi cửa sổ 60 giây. Quota là tổng cho demo chung, không riêng từng user. Request vượt giới hạn nhận HTTP 429 và `Retry-After` (CORS expose cho frontend). Request 401/403/429 đóng kết nối để không giữ upload chưa được chấp nhận. Quota reset khi process restart. Không tin các header forwarding và không giữ map IP tăng vô hạn. Lớp này bảo vệ công việc OCR/MCP, không ngăn được DDoS làm nghẽn đường truyền hoặc số kết nối trước khi đến ứng dụng; muốn bảo vệ máy local ở mức mạng cần gateway/tunnel riêng như phương án đã thảo luận.

Ảnh mẫu tải từ Pages, ảnh được chọn gửi trực tiếp từ trình duyệt đến Funnel sau xác thực; GitHub Pages không nhận/lưu chứng từ. Khi máy backend tắt, giao diện tĩnh vẫn xem được nhưng Graph Lab không kết nối được.

- Knowledge base và toàn bộ dữ liệu demo (ngân sách, dự án, thành viên, chỉ số, duyệt chứng từ) lưu trong SQLite volume `graph-data` tại `/app/.sponsorflow-local/sponsorflow.sqlite`. Lần chạy đầu seed hóa đơn mẫu và workspace demo.
- Repo public chỉ chứa mã nguồn/cấu hình mẫu. `.env*` (trừ `.env.example`), `secrets/`, `.sponsorflow-local/` được ignore; Docker build context chỉ cho phép package files, server và web.
- Chỉ publish container trên loopback Windows `127.0.0.1:5175`. Không mount Docker socket, không mở cổng MCP/Ollama.
- Public mode yêu cầu khóa cấu hình dài ít nhất 32 ký tự, origin HTTPS chính xác; không tin `X-Forwarded-*` để quyết định quyền truy cập.
- Khóa frontend chỉ ở bộ nhớ, không lưu localStorage và không đi qua URL. API không có CORS mở, không cache dữ liệu trả về.
- Tối đa 120 API calls hợp lệ/phút cho toàn server, trả 429 sau 30 yêu cầu sai khóa/phút, tối đa 2 API requests đang xử lý và 1 OCR. Đây là giới hạn cho demo, không phải chống DDoS. Không dùng IP forwarding để tránh giả mạo và quota state không tăng theo số IP.
- Container chạy user `node`, filesystem read-only trừ volume và tmpfs, bỏ capabilities, giới hạn 2 CPU/2 GB RAM/128 PIDs. OCR xử lý ảnh trong memory; dữ liệu xác nhận và evidence lưu trong volume.
- Đây là khóa admin dùng chung cho demo: người giữ khóa có thể đọc và cập nhật toàn bộ graph. Chưa có tài khoản riêng, MFA, audit theo người dùng hay phân quyền theo tổ chức. Chỉ dùng dữ liệu demo đã loại thông tin nhạy cảm cho bản public này.
- Compose này chưa bật LLM: Ollama trên host không thể truy cập bằng loopback của container. Cần cấu hình kết nối LLM riêng trước khi demo hỏi bằng model; OCR và MCP nội bộ hoạt động độc lập.

## Thu hồi và lưu dữ liệu

Tắt endpoint công khai:

```powershell
tailscale funnel --https=443 off
```

Đổi khóa: thay nội dung `secrets/graph-admin-key.txt` bằng khóa ngẫu nhiên mới, rồi `docker compose up -d --force-recreate`. Khóa cũ hết hiệu lực khi process cũ dừng. `docker compose down` giữ volume; không dùng `down -v` nếu muốn giữ chứng từ.

Không commit ảnh chứng từ thật vào `web/assets`: mọi thứ dưới `web` được phục vụ công khai. `.gitignore` không xóa bí mật đã từng commit; nếu từng lộ khóa phải thu hồi/đổi khóa, không chỉ xóa file ở commit mới.

Tài liệu Tailscale: https://tailscale.com/docs/reference/tailscale-cli/funnel
