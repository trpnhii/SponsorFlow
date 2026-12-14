# SponsorFlow — Phương án OCR, Security, Blockchain và Edge

## 1. Kết luận kiến trúc

SponsorFlow nên triển khai OCR theo mô hình **hybrid, human-in-the-loop**:

```text
Ảnh/PDF
  -> kiểm tra file + malware scan + hash
  -> tiền xử lý ảnh và phát hiện vùng chữ
  -> nhận dạng chữ (OCR)
  -> trích xuất field chứng từ (KIE)
  -> chuẩn hoá + kiểm tra nghiệp vụ
  -> người dùng xác nhận/sửa
  -> validation F06
  -> reviewer approve/reject F07
  -> actual/report chỉ dùng dữ liệu approved
```

OCR chỉ tạo ra `suggestion`. Nó không được tự gán nhãn hóa đơn hợp lệ, không tự biến thành khoản chi approved, và không thay thế reviewer. Đây là nguyên tắc đã có trong F05/F06/F07 và cần được giữ xuyên suốt cả API, UI, audit log và báo cáo.

### Đề xuất cho MVP

- OCR engine: PaddleOCR có model tiếng Việt; dùng bản đã pin version, đóng gói self-hosted.
- KIE: bắt đầu bằng rule + layout-aware extraction cho `vendor`, `date`, `amount`, `currency`, `invoice_number`, `category_hint`.
- Hậu xử lý: chuẩn hoá ngày, tiền, dấu phân cách hàng nghìn/thập phân, mã tiền tệ và tên nhà bán.
- Human review: field nào confidence thấp hoặc mâu thuẫn với rule thì highlight; người dùng phải xác nhận trước khi submit.
- Lưu bản gốc bất biến, kết quả OCR theo version, giá trị người dùng sửa và lịch sử thay đổi riêng biệt.
- Chưa đưa blockchain vào critical path của MVP. Dùng hash/audit log trong database trước; blockchain là phase 2 cho liên tổ chức.

PaddleOCR hiện công bố hỗ trợ nhận dạng tiếng Việt và có các pipeline OCR/structure parsing phù hợp để làm baseline. Cần benchmark trên chứng từ Việt Nam thật trước khi chốt model production, không suy ra độ chính xác của dữ liệu benchmark quốc tế thành độ chính xác tiếng Việt. [PaddleOCR OCR documentation](https://www.paddleocr.ai/main/en/version3.x/pipeline_usage/OCR.html)

## 2. Phạm vi field và dữ liệu đầu ra

### Field bắt buộc trước khi gửi expense

| Field | Nguồn | Quy tắc |
|---|---|---|
| `vendor_name` | OCR hoặc user | Không để trống |
| `document_date` | OCR hoặc user | ISO `YYYY-MM-DD`; phải nằm trong policy kỳ dự án |
| `amount` | OCR hoặc user | Số dương; lưu số nguyên VND ở MVP |
| `currency` | OCR hoặc user | MVP chỉ `VND` |
| `budget_line_id` | User/system | Phải thuộc project và budget approved |
| `funding_source_id` | User/system | Phải có quyền phân bổ và đủ số dư theo rule |
| `activity_id` | User, optional | Có thể bổ sung sau khi expense được tạo |

### Schema OCR đề xuất

```json
{
  "document_id": "doc_123",
  "ocr_version": "ppocr-vX.Y",
  "model_digest": "sha256:...",
  "status": "completed",
  "raw_text_ref": "private://ocr/doc_123/raw.json",
  "fields": {
    "vendor_name": {
      "value": "...",
      "confidence": 0.94,
      "bbox": [x0, y0, x1, y1],
      "source": "ocr",
      "user_confirmed": false
    },
    "document_date": {
      "value": "2026-10-18",
      "confidence": 0.82,
      "source": "ocr",
      "user_confirmed": true
    }
  },
  "warnings": ["AMOUNT_MISMATCH"],
  "created_at": "..."
}
```

`model_digest`, `ocr_version`, confidence, bounding box và source giúp giải thích kết quả. `source=user` chỉ được ghi khi có thao tác sửa/xác nhận thật; không ghi đè kết quả OCR gốc.

## 3. Pipeline kỹ thuật chi tiết

### 3.1 Upload và tiền xử lý

1. API nhận `pdf`, `jpg`, `jpeg`, `png`, `webp`, giới hạn 10 MB/file ở MVP.
2. Kiểm tra MIME bằng magic bytes, không tin extension.
3. Decode trong sandbox; giới hạn số trang, kích thước ảnh, thời gian xử lý và bộ nhớ.
4. Malware scan/quarantine trước khi đưa vào worker OCR.
5. Tính SHA-256 của file gốc; lưu object private theo random key, không dùng tên file người dùng.
6. Với PDF, rasterize từng trang thành ảnh giới hạn DPI; không chạy macro, JavaScript hoặc external link trong PDF.
7. Tiền xử lý tùy chất lượng: orientation, deskew, crop, deblur nhẹ, contrast và adaptive threshold. Giữ cả ảnh gốc và ảnh đã xử lý.

### 3.2 OCR và field extraction

```text
Document detector/orientation
  -> text detector
  -> text recognizer tiếng Việt/Latin
  -> line grouping + reading order
  -> field extractor
  -> normalizer
  -> business validator
```

Không nên dùng LLM/VLM cho mọi hóa đơn trong MVP. LLM/VLM có thể được dùng ở fallback để gợi ý field từ layout khó, nhưng output phải bắt buộc theo JSON Schema, kèm bbox/source và luôn đi qua rule validation + human review. Không cho model gọi approve, publish, thay đổi funding hoặc ghi trực tiếp vào actual.

### 3.3 Confidence và routing

Confidence của model không phải xác suất đúng tuyệt đối. Nên hiệu chuẩn theo field trên validation set nội bộ:

| Trạng thái | Điều kiện đề xuất | Hành động |
|---|---|---|
| Green | field confidence >= 0.90 và rule pass | Hiển thị đã nhận diện; vẫn cho sửa |
| Amber | 0.70–0.90 hoặc format/amount mismatch | Bắt buộc người dùng xem field |
| Red | < 0.70, thiếu field hoặc ảnh lỗi | Manual fallback; không block việc lưu chứng từ gốc |

Ngưỡng chỉ là default phải được tune theo precision/recall và chi phí review. Với `amount`, `currency`, `date`, nên đặt tiêu chuẩn cao hơn `category_hint`.

### 3.4 Validation nối với F06

OCR output phải đi qua các rule hiện có:

- `REQ_FIELDS`, `CURRENCY`, `ALLOC_SUM` là blocker.
- `DUP_POTENTIAL`, `OVER_BUDGET_LINE`, `OVER_FUNDING`, `AMOUNT_MISMATCH` là warning có thể giải trình nếu policy cho phép.
- Không kết luận fraud từ duplicate; chỉ ghi “potential duplicate”.
- Khi user sửa một field liên quan, chạy lại rule và xoá override cũ nếu nó không còn phù hợp.
- Snapshot validation tại thời điểm submit để reviewer thấy đúng dữ liệu đã được gửi.

## 4. Public dataset có thể sử dụng

Không có public dataset nào đủ đại diện cho hóa đơn Việt Nam của SponsorFlow. Vì vậy nên dùng public data để pretrain/benchmark, sau đó fine-tune bằng dữ liệu Việt Nam được thu thập có consent và được ẩn danh.

| Dataset | Dùng cho | Điểm mạnh | License/cảnh báo |
|---|---|---|---|
| [ICDAR 2019 SROIE](https://rrc.cvc.uab.es/?ch=13) | receipt text detection, recognition, key fields | Receipt thực, có words/bboxes và company/date/address/total | Bản công bố thường được ghi nhận CC-BY-4.0; kiểm tra điều khoản của bản tải chính thức trước khi dùng thương mại |
| [CORD](https://github.com/clovaai/cord) | receipt parsing, line/item/entity extraction | Receipt Indonesia, annotation OCR và semantic labels; repo ghi CC-BY-4.0 | Không phải tiếng Việt; khác layout/tiền tệ; không dùng để đại diện accuracy VN |
| [FUNSD](https://guillaumejaume.github.io/FUNSD/) | noisy scans, form layout, entity/linking | 199 form có annotation chi tiết | Điều khoản ghi rõ research/non-commercial; không dùng production/commercial nếu chưa có quyền phù hợp |
| [XFUND](https://github.com/doc-analysis/XFUND) | multilingual key-value/layout understanding | Form 7 ngôn ngữ, hỗ trợ nghiên cứu cross-lingual | Không có tiếng Việt; phải kiểm tra license/terms của release cụ thể |
| [WildReceipt](https://github.com/open-mmlab/mmocr/blob/main/configs/kie/_base_/datasets/wildreceipt.py) | receipt KIE/layout | Dữ liệu receipt in-the-wild, phù hợp thử layout/entity | License dữ liệu cần kiểm tra trực tiếp từ nguồn phát hành trước khi commercialize |
| [DocVQA](https://www.docvqa.org/) | document QA/evaluation, không phải receipt OCR chính | Kiểm tra khả năng trả lời từ document | Terms của benchmark/RRC có thể giới hạn commercial use; chỉ dùng theo điều khoản gốc |

### Dataset plan đề xuất

**Giai đoạn 1 — public baseline:** SROIE + CORD để kiểm tra text detection/recognition/KIE; FUNSD/XFUND để thử layout/linking; không trộn license một cách máy móc vào dataset thương mại.

**Giai đoạn 2 — synthetic Vietnamese:** sinh hóa đơn giả với template Việt Nam, tên nhà cung cấp giả, số tiền và ngày giả; render font tiếng Việt, blur, skew, glare, low light, crop, stamp, handwriting và ảnh chụp màn hình. Synthetic data không thay thế test set thực.

**Giai đoạn 3 — dữ liệu nội bộ có consent:** thu thập hóa đơn thật từ pilot; redact tên, địa chỉ, mã số thuế, số tài khoản và thông tin người hưởng lợi; tách train/validation/test theo vendor/template, không random theo ảnh để tránh leakage.

### Annotation tối thiểu

Mỗi document nên có: ảnh gốc, trang, words, bbox, line id, field label, normalized value, currency, source document type, quality flags và link giữa field với expense/budget line nếu có. Người gán nhãn thứ hai kiểm tra một phần mẫu; lưu inter-annotator agreement cho field quan trọng.

## 5. Security và privacy

### Threat model

| Vùng rủi ro | Ví dụ | Kiểm soát chính |
|---|---|---|
| File upload | polyglot file, zip bomb, PDF exploit, storage exhaustion | MIME/magic-byte check, size/page limits, AV scan, sandbox, rate limit, quarantine |
| Tenant/API | đoán `document_id`, signed URL bị lộ, sponsor xem nhầm chứng từ | server-side RBAC + project scope, deny-by-default, object ACL, URL ngắn hạn, 404 cross-tenant |
| OCR worker | parser crash, SSRF từ PDF, command injection | worker không có quyền mạng ngoài, container profile, seccomp, timeout, resource quota |
| Model | poisoning, model theft, input manipulation, output integrity | dataset provenance, signed model artifact, registry allow-list, adversarial test, checksum, drift monitoring |
| Dữ liệu | PII trong receipt, log leak, backup leak | encryption at rest/in transit, field-level redaction, secret manager, retention/deletion policy |
| Workflow | OCR bị coi là verified, self-approval, sửa sau publish | source/confidence/audit, anti-self-approve, immutable report snapshot, approval API policy |

Nên dùng OWASP ASVS cho web/API/file upload và OWASP Machine Learning Security Top 10 cho pipeline model. ASVS có yêu cầu cụ thể về loại file, kích thước, xử lý file phía server và chống path traversal/zip slip; OWASP ML Security Top 10 bao gồm input manipulation, data poisoning, model theft và output integrity. [OWASP ASVS file handling](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x14-V5-File-Handling.md), [OWASP ML Security Top 10](https://owasp.github.io/www-project-machine-learning-security-top-10/)

### Controls bắt buộc cho production

- File gốc private; frontend chỉ nhận signed URL theo record đã authorize.
- Tách `document`, `ocr_result`, `expense_field_value`, `audit_event`; không overwrite bản gốc.
- Mã hóa TLS, storage encryption, backup encryption; key trong KMS/secret manager.
- Log không chứa raw OCR text hoặc ảnh; log `document_id`, actor, action, model version và result code.
- Worker OCR chạy queue riêng, account/database role riêng, không được approve expense.
- Model và tokenizer pin bằng digest; CI kiểm tra dependency/license/SBOM; artifact được ký trước deploy.
- Dữ liệu training tách khỏi production; mọi sample đưa vào training có consent, retention và provenance.
- Red-team các case: hóa đơn giả chèn chữ chỉ dẫn, QR/link độc, số tiền đổi dấu chấm/phẩy, Unicode homoglyph, ảnh đảo màu, ảnh rất lớn, PDF nhiều trang.
- Áp dụng NIST AI RMF cho governance, đo lường, quản lý rủi ro và giám sát sau triển khai. [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework)

## 6. Blockchain: nên dùng ở đâu và không nên dùng ở đâu

### Khuyến nghị

Blockchain **không cần cho MVP**. Với một tổ chức và một database, append-only audit log + hash chain + backup bất biến thường đơn giản, rẻ và dễ sửa lỗi hơn.

Blockchain có giá trị khi SponsorFlow cần nhiều tổ chức độc lập cùng chứng minh rằng một sự kiện không bị sửa sau khi phát hành: sponsor, tổ chức nhận tài trợ, auditor hoặc platform operator.

### Thiết kế phase 2

Lưu off-chain:

- ảnh/PDF gốc;
- OCR text và bbox;
- PII, amount chi tiết, thông tin người hưởng lợi;
- dữ liệu có yêu cầu xóa/sửa.

Neo on-chain:

```text
event_id
org_id/project_id pseudonymous
record_type
record_id
content_hash = SHA-256(canonical JSON hoặc file snapshot)
previous_event_hash
event_type = uploaded | ocr_completed | submitted | approved | published
model_digest / schema_version
actor_id hoặc actor certificate
timestamp
```

Smart contract chỉ kiểm tra schema, quyền phát hành và trạng thái chuyển tiếp; không nên đưa logic OCR, số liệu nhạy cảm hoặc file vào chain. Khi sponsor tải report, hệ thống có thể tính lại hash của report snapshot và kiểm tra hash neo trên ledger.

Nếu sau này có consortium thật, Hyperledger Fabric phù hợp hơn public chain vì permissioned identity, policy và private data collections. Fabric cho phép một tập tổ chức được quyền endorse/commit/query dữ liệu riêng, trong khi hash có thể dùng để chứng minh dữ liệu private tồn tại và không đổi. [Fabric security model](https://github.com/hyperledger/fabric/blob/main/docs/source/security_model.md), [Fabric private data](https://hyperledger-fabric.readthedocs.io/en/release-2.2/private-data/private-data.html)

### Rủi ro blockchain

- Hash chứng minh nội dung không đổi, không chứng minh hóa đơn là thật.
- Ledger bất biến có thể giữ metadata nhạy cảm vĩnh viễn; không ghi PII hay raw receipt.
- Sai dữ liệu vẫn có thể được neo; cần correction event chứ không xóa lịch sử.
- Vận hành node, certificate, endorsement policy và disaster recovery tạo chi phí đáng kể.
- Đừng dùng token/cryptocurrency cho quy trình tài trợ MVP nếu không có yêu cầu nghiệp vụ và pháp lý rõ ràng.

## 7. Phân tích Edge OCR

### Phân vùng xử lý đề xuất

| Thành phần | Edge/device | Server/private cloud |
|---|---|---|
| Camera capture, resize, orientation | Có | Không bắt buộc |
| Blur/glare/quality check | Có | Có để re-check |
| Text detection/recognition nhỏ | Có, optional | Có, primary |
| KIE + business rules | Chỉ rule nhẹ/offline | Có |
| Lưu receipt, audit, approval | Không | Bắt buộc |
| Model update/monitoring | Nhận model đã ký | Quản lý tập trung |

Edge phù hợp khi nhân viên tài chính chụp chứng từ tại hiện trường, mạng yếu hoặc receipt chứa dữ liệu không nên gửi raw image lên cloud. ONNX Runtime hỗ trợ inference trên server, edge, mobile và browser; TensorFlow Lite tối ưu cho latency, privacy, connectivity, model size và power. [ONNX Runtime inference](https://onnxruntime.ai/inference), [TensorFlow Lite guide](https://github.com/tensorflow/tensorflow/blob/master/tensorflow/lite/g3doc/guide/index.md)

### Hai profile triển khai

**Mobile/web edge:** quality check + crop + OCR tiny trên điện thoại/browser, trả field gợi ý ngay cả khi offline. Khi có mạng, upload encrypted original và result envelope lên server; server re-run OCR cho authoritative result.

**Site edge gateway:** mini PC/Jetson/Intel edge box chạy container OCR, phù hợp tổ chức có nhiều receipt và mạng chập chờn. Gateway giữ queue encrypted, đồng bộ idempotent khi online; không giữ quyền approve/publish.

### Security riêng cho edge

- Secure boot/full-disk encryption nếu phần cứng hỗ trợ.
- Device identity riêng, mTLS, key trong keystore/TPM; revoke khi mất máy.
- Model package ký số; chỉ chạy model digest allow-list.
- Không lưu ảnh lâu hơn retention; cache mã hóa và tự xóa sau sync.
- Offline mode chỉ được tạo `draft`; không được approve, publish hoặc đổi policy.
- Chống replay bằng `device_id + monotonic counter + nonce`; sync server idempotent.
- Theo dõi model drift theo device/site, nhưng không tự học từ dữ liệu chưa được review.

### Quyết định

MVP nên chạy OCR server-side để dễ audit và cập nhật model. Edge OCR là profile bổ sung sau pilot, bắt đầu với quality check + OCR nhẹ, còn KIE quan trọng và validation vẫn authoritative ở server. Không nên để edge kết quả cuối cùng tự đi vào actual.

## 8. Đo lường và acceptance

Không chỉ đo character accuracy. Cần đo theo field và theo workflow:

- field exact match: vendor/date/amount/currency/invoice number;
- normalized amount accuracy và date accuracy;
- detection recall cho vùng field;
- tỷ lệ document cần sửa tay;
- false accept rate của field quan trọng;
- duplicate/over-budget warning precision và recall;
- p50/p95 latency, chi phí/document, failure/timeout rate;
- tỷ lệ người dùng hoàn thành từ upload đến submit;
- tỷ lệ reviewer trả lại do OCR/normalization;
- độ lệch theo vendor, loại máy ảnh, ánh sáng, giấy nhiệt, ngôn ngữ và địa điểm.

Acceptance đề xuất cho pilot:

1. 100% file đều có bản gốc và hash; không có file private nào truy cập được qua URL của tenant khác.
2. 100% expense approved có field bắt buộc được user-confirmed hoặc nhập tay; OCR không tự approve.
3. Test set Việt Nam được khóa trước khi tuning; không trộn cùng vendor/template giữa train và test.
4. Mọi override warning có actor, reason, timestamp và hiện trong approval history.
5. Report published tạo snapshot/hash; thay đổi dữ liệu sau đó không đổi report cũ.
6. Nếu bật edge, mất mạng không thể làm phát sinh approve/publish và sync lại không tạo duplicate.

## 9. Lộ trình triển khai

### Phase 0 — 1–2 tuần

- Chốt schema, retention, threat model, license register.
- Benchmark PaddleOCR baseline trên test set mẫu.
- Viết annotation guideline và tạo 100–300 mẫu synthetic/consented.

### Phase 1 — MVP OCR server-side

- Upload private + AV/quarantine + SHA-256.
- OCR async queue, retry/idempotency, status machine `uploaded/processing/completed/failed`.
- Field review với bbox/confidence/source.
- F06 validation, F07 approval, audit event.
- Metrics dashboard và model/version registry.

### Phase 2 — hardening và edge pilot

- Fine-tune theo dữ liệu Việt Nam có consent.
- Quantize/export ONNX hoặc TFLite; thử mobile/site gateway.
- Signed model update, device identity, encrypted offline queue.
- Red-team upload/model pipeline và external security review.

### Phase 3 — consortium integrity

- Chỉ khi có nhu cầu nhiều tổ chức độc lập.
- Anchor report/document event hash lên permissioned ledger.
- Fabric private collections nếu cần chia sẻ có kiểm soát; otherwise dùng transparency log/audit store đơn giản.
- Xây verification endpoint để sponsor/auditor kiểm tra snapshot hash.

## 10. Quyết định cần chốt

- Chứng từ MVP chỉ VND hay hỗ trợ đa tiền tệ từ đầu?
- Hóa đơn điện tử XML/PDF có nằm trong scope hay chỉ ảnh/PDF scan?
- Có được phép lưu bản gốc tại cloud ngoài Việt Nam không?
- Dữ liệu pilot nào có consent để training, và retention bao lâu?
- Ngưỡng confidence nào bắt buộc manual review theo từng field?
- Edge là mobile app, browser PWA hay gateway tại văn phòng?
- Blockchain có đối tác độc lập nào thực sự cần verify, hay audit log là đủ?
- Ai là owner của model registry, incident response, license compliance và data deletion?

