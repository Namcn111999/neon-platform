# 01. Kiến trúc hệ thống

Phiên bản 0.1, ngày 2026-12-10. Căn cứ: `docs/01-analysis/*` (mã FR, BR, NFR được tham chiếu bên dưới).

## 1. Nguyên tắc thiết kế
1. **Đơn giản trước, tách sau.** Modular monolith có ranh giới rõ; chỉ tách dịch vụ khi số đo cho thấy cần.
2. **Đọc nhiều, ghi quan trọng.** Đẩy lưu lượng đọc công khai ra CDN/cache; dồn sự cẩn trọng cho đường ghi (thanh toán, nộp bài, cấp quyền).
3. **Đúng đắn hơn nhanh ở đường tiền và điểm.** Giao dịch DB, idempotent, bất biến, có kiểm toán.
4. **Phần nặng chạy nền.** Hàng đợi + worker, người dùng không đợi.
5. **Máy chủ là nguồn sự thật** cho giờ làm bài, quyền truy cập, giá, điểm. Trình duyệt chỉ hiển thị.
6. **Thiết kế để đo được.** Mọi đường quan trọng có log, số đo, truy vết.

## 2. Bối cảnh hệ thống
```mermaid
flowchart LR
  U[Học sinh / Phụ huynh / Giáo viên] -->|HTTPS| CF[Cloudflare: DNS, CDN, WAF]
  A[Quản trị / Kế toán / Biên tập] -->|HTTPS| CF
  CF --> WEB[Web: Next.js]
  CF --> API[API: NestJS]
  WEB --> API
  API --> PG[(PostgreSQL)]
  API --> RD[(Redis)]
  API --> OBJ[(Kho đối tượng S3)]
  API --> VID[Dịch vụ video: Bunny/Cloudflare Stream]
  API --> SRCH[Meilisearch]
  WRK[Worker: BullMQ] --> PG
  WRK --> RD
  WRK --> OBJ
  WRK --> SRCH
  WRK --> MAIL[Email provider]
  PAY[VNPay / MoMo / PayOS] -->|webhook/IPN| CF
  API -->|tạo giao dịch, truy vấn, hoàn tiền| PAY
  U -->|phát video có token| VID
```

## 3. Thành phần
| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| Edge | Cloudflare | DNS, CDN, WAF, chống bot, cache trang công khai và tài nguyên tĩnh |
| Web | Next.js (React, TypeScript) | Giao diện, SSR/ISR cho SEO, SPA cho khu vực học; không giữ logic nghiệp vụ nhạy cảm |
| API | NestJS (TypeScript) | Toàn bộ nghiệp vụ, xác thực, phân quyền, REST + OpenAPI |
| Worker | NestJS + BullMQ | Tác vụ nền: email, chấm nền, chỉ mục, đối soát, báo cáo, chứng nhận |
| CSDL | PostgreSQL | Nguồn dữ liệu chính, giao dịch ACID, phân vùng, FTS dự phòng |
| Cache/Hàng đợi | Redis | Cache, rate limit, khóa phân tán ngắn hạn, hàng đợi BullMQ |
| Kho tệp | S3 tương thích (Cloudflare R2, S3...) | Tài liệu, ảnh, tệp xuất; tải bằng URL ký |
| Video | Bunny Stream hoặc Cloudflare Stream | Mã hóa nhiều chất lượng, HLS, token xác thực phát |
| Tìm kiếm | Meilisearch | Tìm có dấu tiếng Việt, chịu lỗi gõ, lọc theo facet |
| Quan sát | OpenTelemetry + Prometheus/Grafana, Sentry | Log, số đo, truy vết, lỗi |

## 4. Cấu trúc module (backend)
Mỗi module là một thư mục NestJS có **API công khai** (service/interface) và **bảng dữ liệu riêng**. Module khác **không** truy vấn thẳng bảng của module này, chỉ gọi service hoặc nghe sự kiện.

```
apps/api/src/modules/
  identity/      tài khoản, vai trò, phiên, liên kết phụ huynh (ACC)
  catalog/       phân loại, khóa, chương, bài, phiên bản (CAT)
  learning/      ghi danh, tiến độ, ghi chú, chứng nhận (LRN)
  library/       tài liệu và tệp (DOC)
  assessment/    câu hỏi, đề, lượt làm bài, chấm điểm (EXM)
  community/     hỏi đáp, bình luận, kiểm duyệt (COM)
  commerce/      sản phẩm, giỏ, đơn, thanh toán, hoàn tiền (PAY)
  entitlement/   quyền truy cập (cầu nối commerce → nội dung)
  content-seo/   blog, trang công khai, sitemap (SEO)
  notification/  email, trong ứng dụng (NTF)
  search/        chỉ mục và truy vấn (SRC)
  admin/         báo cáo, kiểm toán (ADM)
  platform/      cấu hình, tệp, outbox, idempotency, feature flag
```

**Quy tắc phụ thuộc** (kiểm tra tự động bằng công cụ như `dependency-cruiser`):
- `commerce` → phát sự kiện `OrderPaid`; `entitlement` lắng nghe và cấp quyền. `commerce` không biết cấu trúc khóa học.
- `learning`, `library`, `assessment`, `community` hỏi `entitlement.canAccess(user, resource)`, không tự tính quyền.
- `platform` không phụ thuộc module nghiệp vụ.

## 5. Giao tiếp giữa module và tính nhất quán
- **Đồng bộ** trong cùng tiến trình qua service interface cho truy vấn cần ngay.
- **Bất đồng bộ** qua **Transactional Outbox**: sự kiện miền ghi vào bảng `outbox_events` **trong cùng giao dịch** với thay đổi dữ liệu; một relay đọc và đưa sang BullMQ. Đảm bảo "ghi dữ liệu và phát sự kiện" không bao giờ lệch nhau.
- Người nhận sự kiện phải **idempotent** (lưu `event_id` đã xử lý).
- Thất bại có thử lại với backoff, quá số lần chuyển **dead-letter queue** và cảnh báo.

Sự kiện chính: `UserRegistered`, `OrderCreated`, `OrderPaid`, `OrderRefunded`, `EntitlementGranted`, `EntitlementRevoked`, `LessonCompleted`, `AttemptSubmitted`, `AttemptGraded`, `PostCreated`, `ContentPublished`.

## 6. Luồng quan trọng

### 6.1 Thanh toán (BR-PAY-*)
```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant API as API (commerce)
  participant GW as Cổng thanh toán
  participant DB as PostgreSQL
  participant W as Worker
  B->>API: POST /v1/checkout (Idempotency-Key)
  API->>DB: tạo order pending + dòng đơn (giá chốt), giữ lượt mã giảm giá
  API->>GW: tạo giao dịch (số tiền, orderRef)
  API-->>B: URL thanh toán
  B->>GW: thanh toán
  GW-->>API: webhook/IPN (chữ ký)
  API->>API: kiểm chữ ký, khớp số tiền (BR-PAY-05..07)
  API->>DB: một giao dịch DB gồm ghi payment (unique provider+txn), order=paid, outbox OrderPaid
  API-->>GW: phản hồi xác nhận
  W->>DB: nhận OrderPaid, cấp entitlement (idempotent)
  W->>B: email biên nhận
  B->>API: quay về trang kết quả (chỉ hiển thị trạng thái, không cấp quyền)
```
- Webhook xử lý được cả khi đến **trước** trang quay về, hoặc **không bao giờ** quay về.
- Job **đối soát** hằng ngày và job **hỏi lại trạng thái** các đơn `pending` quá N phút để bắt webhook bị mất.
- Lớp `PaymentProvider` thống nhất giao diện: `createPayment`, `verifyWebhook`, `queryTransaction`, `refund`. Mỗi cổng (VNPay, MoMo, PayOS) là một adapter. Chi tiết chữ ký và tham số theo **tài liệu chính thức tại thời điểm tích hợp**.

### 6.2 Làm bài thi (BR-EXM-*)
```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant API as API (assessment)
  participant DB as PostgreSQL
  participant W as Worker
  B->>API: POST /v1/exams/{id}/attempts
  API->>DB: kiểm quyền, giới hạn lượt, tạo attempt (started_at, ends_at) và bản chụp đề (seed, thứ tự)
  API-->>B: đề (không kèm đáp án) + ends_at (giờ máy chủ)
  loop mỗi ~10 giây hoặc khi đổi câu
    B->>API: PUT /v1/attempts/{id}/answers (seq tăng dần)
    API->>DB: upsert đáp án nếu seq mới hơn
  end
  B->>API: POST /v1/attempts/{id}/submit (Idempotency-Key)
  API->>DB: khóa lượt, chốt thời gian, chấm khách quan, ghi grading_record
  API->>W: job chấm tự luận, phân tích, thông báo
  API-->>B: kết quả (hoặc "đang chấm" nếu cần)
```
- Hết giờ mà chưa nộp: **worker tự nộp** theo `ends_at` (job trễ có hạn) để không phụ thuộc trình duyệt.
- Đỉnh nộp bài: chấm khách quan là phép tính nhẹ; nếu cần, chuyển sang worker và trình duyệt nhận kết quả qua SSE/polling.

### 6.3 Phát video (LRN-02, BR-ACC-06)
1. Trình duyệt gọi `GET /v1/lessons/{id}/playback`.
2. API kiểm `entitlement.canAccess`, kiểm giới hạn thiết bị, rồi **ký token** ngắn hạn (theo cơ chế của Bunny/Cloudflare Stream) gắn người dùng.
3. Trình duyệt phát HLS trực tiếp từ nhà cung cấp video; **API không chuyển tiếp dữ liệu video**.
4. Trình phát gửi tiến độ theo lô về API.

## 7. Dữ liệu
- **PostgreSQL** là nguồn sự thật. Quy ước: khóa chính UUID (v7, sắp theo thời gian để chỉ mục hiệu quả), `timestamptz` UTC, tiền `bigint` VND, trạng thái dạng text + ràng buộc CHECK, xóa mềm ở nơi cần.
- **Dữ liệu linh hoạt** (nội dung câu hỏi theo loại, cấu hình) dùng `jsonb`, **luôn kiểm bằng schema** (Zod) ở tầng ứng dụng; trường dùng để lọc/chấm trích ra cột riêng có chỉ mục.
- **Phân vùng bảng** theo thời gian (và băm khi cần) cho: `attempt_answers`, `lesson_events`, `audit_logs`, `outbox_events` (lưu có thời hạn), `payment_events`.
- **Chỉ mục** thiết kế từ truy vấn thực; thêm vào migration kèm lý do; theo dõi truy vấn chậm bằng `pg_stat_statements`.
- **Migration** bằng công cụ có phiên bản; chiến lược mở rộng - thu hẹp (expand/contract) để triển khai không gián đoạn.
- **Replica đọc** cho báo cáo, tìm kiếm, bảng điều khiển; đường ghi và đọc-ngay-sau-ghi luôn dùng primary.
- **Sao lưu**: WAL liên tục + bản đầy hằng ngày, lưu ngoài máy chủ; thử khôi phục hằng quý (NFR mục 4).

## 8. Chiến lược cache
| Dữ liệu | Nơi | TTL / làm mới |
|---|---|---|
| Trang khóa, blog, đề công khai | CDN + ISR | Làm mới theo yêu cầu khi nội dung đổi (revalidate qua webhook nội bộ), TTL dài |
| Cây phân loại, danh sách khóa | Redis | Xóa khi xuất bản |
| Entitlement của người dùng | Redis | Ngắn (vài phút) + xóa ngay khi cấp/thu hồi |
| Kết quả xếp hạng, thống kê | Redis | Tính bởi worker, làm mới định kỳ |
| Phản hồi API riêng tư | Không cache ở CDN (`Cache-Control: private`) | |
- Chống "cache stampede" bằng khóa ngắn hạn và làm mới ngầm (stale-while-revalidate).
- Mọi cache phải có **cách vô hiệu hóa** rõ ràng khi dữ liệu nguồn đổi.

## 9. Tìm kiếm
- **Meilisearch** cho khóa, bài, tài liệu, câu hỏi, thảo luận: xử lý tiếng Việt có dấu và không dấu, chịu lỗi gõ, facet.
- Chỉ mục được nuôi bởi worker qua sự kiện outbox; **quyền được lọc ở truy vấn** (không đưa nội dung trả phí/riêng tư vào kết quả của người không có quyền).
- Phương án dự phòng: PostgreSQL `unaccent` + `pg_trgm` cho giai đoạn đầu nếu muốn bớt một thành phần.

## 10. API
- REST + OpenAPI, tiền tố `/v1`; JSON; lỗi theo một định dạng chung (mã lỗi máy đọc được, thông điệp, `requestId`).
- Phân trang theo **con trỏ (cursor)** cho danh sách lớn.
- Header `Idempotency-Key` cho các thao tác ghi có hệ quả tiền/điểm (tạo đơn, nộp bài).
- Rate limit theo IP và người dùng, mức riêng cho đăng nhập, thanh toán, đăng bài cộng đồng.
- Xác thực: **access token ngắn hạn** + **refresh token xoay vòng** trong cookie `HttpOnly; Secure; SameSite`, web và API dùng chung tên miền gốc (ví dụ `www.` và `api.`). Phát hiện tái sử dụng refresh token (BR-SEC-03).
- Phân quyền: guard theo vai trò + policy theo đối tượng (`03-roles-permissions.md`).

## 11. Hàng đợi và tác vụ nền
| Hàng đợi | Tác vụ | Ghi chú |
|---|---|---|
| `critical` | Cấp entitlement sau thanh toán, tự nộp bài hết giờ | Ưu tiên cao, worker riêng |
| `default` | Email giao dịch, chỉ mục tìm kiếm, cập nhật tiến độ tổng hợp | Thử lại có backoff |
| `bulk` | **Tách đề từ tệp** (cần LibreOffice/OCR trong container worker riêng), chấm lại hàng loạt, nhập câu hỏi, báo cáo, xuất dữ liệu | Giới hạn tốc độ để không ảnh hưởng tải chính |
| `scheduled` | Đối soát, hết hạn đơn pending, nhắc gia hạn, dọn dữ liệu tạm | Cron có khóa chống chạy trùng |
Tách hàng đợi để tác vụ nặng không chặn tác vụ sống còn.

## 12. Hạ tầng triển khai và lời khuyên chọn
Bạn chưa rõ loại hạ tầng, nên đây là khuyến nghị theo giai đoạn. **Không chọn hosting cPanel/PHP** cho kiến trúc này; cần máy chủ chạy được Docker.

**Giai đoạn A: ra mắt (R1)**
- Cloudflare phía trước (DNS, CDN, WAF).
- 1 máy chủ ứng dụng (khoảng 4 vCPU, 8 đến 16 GB RAM) chạy Docker Compose: web, api, worker, redis, meilisearch, reverse proxy.
- **PostgreSQL do dịch vụ quản lý** (ưu tiên, có sao lưu và khôi phục theo thời điểm) hoặc máy chủ riêng cho DB nếu tự vận hành, kèm WAL-G/pgBackRest.
- Kho tệp S3 tương thích; video ở Bunny/Cloudflare Stream.
- Phù hợp 500 đến vài nghìn người dùng đồng thời nếu cache tốt.

**Giai đoạn B: tăng trưởng**
- 2 đến 3 node ứng dụng sau bộ cân bằng tải; Redis và Meilisearch tách máy; DB có replica đọc; worker riêng theo hàng đợi.
- Hàng chờ (waiting room) cho ngày mở bán và thi chung lớn.

**Giai đoạn C: quy mô lớn (chỉ khi số đo đòi hỏi)**
- Điều phối container (Kubernetes/ECS), tự mở rộng theo hàng đợi và CPU, DB phân vùng/cụm.

**Vị trí đặt máy chủ**: người dùng ở Việt Nam, độ trễ thấp nhất khi đặt ở Việt Nam hoặc Singapore. Lựa chọn giữa nhà cung cấp trong nước (Viettel IDC, VNG Cloud, FPT Cloud, CMC...) và quốc tế (AWS/GCP vùng Singapore...) phụ thuộc vào **yêu cầu pháp lý về lưu trữ dữ liệu** (cần tư vấn), ngân sách và kỹ năng đội vận hành. Kiến trúc đóng gói bằng Docker nên chuyển nhà cung cấp tương đối dễ.

**Chi phí và việc vận hành**: càng dùng dịch vụ quản lý (DB, video, kho tệp), càng ít công vận hành nhưng chi phí cố định cao hơn; càng tự vận hành thì rẻ hơn nhưng cần người trực. Mình khuyến nghị **tự vận hành phần ứng dụng, quản lý phần dữ liệu quan trọng (DB, video)** ở giai đoạn đầu.

## 13. Bảo mật theo lớp (tóm tắt, chi tiết ở NFR)
Edge (WAF, rate limit) → ứng dụng (xác thực, guard, policy, kiểm đầu vào) → dữ liệu (tham số hóa, mã hóa ở trạng thái nghỉ, quyền DB tối thiểu) → vận hành (bí mật, audit, phát hiện bất thường).

## 14. Bản ghi quyết định kiến trúc (ADR)
| # | Quyết định | Lý do | Đánh đổi |
|---|---|---|---|
| ADR-01 | Modular monolith, không microservices | Đội nhỏ, vận hành đơn giản, vẫn tách được qua ranh giới module | Phải giữ kỷ luật phụ thuộc bằng công cụ |
| ADR-02 | Tách Next.js (web) và NestJS (API) | SEO bằng SSR/ISR, API tái dùng cho di động sau này, mở rộng độc lập | Hai ứng dụng để triển khai |
| ADR-03 | PostgreSQL làm nguồn sự thật | ACID cho tiền và điểm, phân vùng, jsonb, hệ sinh thái | Mở rộng ghi cần thiết kế (phân vùng, replica) |
| ADR-04 | Transactional Outbox cho sự kiện | Không lệch giữa dữ liệu và sự kiện | Thêm bảng và relay |
| ADR-05 | Dịch vụ video chuyên dụng | Phát nhanh, ít công vận hành, chống tải lậu cơ bản | Phụ thuộc nhà cung cấp, chi phí theo băng thông/phút |
| ADR-06 | Giờ thi do máy chủ quyết định | Chống gian lận đồng hồ, tái hiện được | Cần tự nộp bằng worker |
| ADR-07 | Nội dung bất biến theo phiên bản | Điểm và đề cũ không bị đổi khi sửa | Tốn lưu trữ, cần quản lý phiên bản |
| ADR-08 | Lớp trừu tượng cổng thanh toán | Thêm/đổi cổng không đụng nghiệp vụ | Mất chút đặc thù từng cổng |
| ADR-09 | Meilisearch cho tìm kiếm | Tiếng Việt, chịu lỗi gõ, dễ vận hành | Thêm một dịch vụ để đồng bộ |
| ADR-10 | Entitlement tách khỏi đơn hàng | Cấp tay, tặng, hoàn tiền, hạn sử dụng linh hoạt | Thêm một khái niệm cần giải thích |
| ADR-11 | Cookie HttpOnly + token xoay vòng, cùng tên miền gốc | Giảm rủi ro XSS đánh cắp token | Cần cấu hình CORS/cookie cẩn thận |
| ADR-12 | Đề tạo từ tệp luôn là nháp, người duyệt chốt | Đáp án sai gây hại trực tiếp; tách tệp không thể hoàn hảo | Thêm bước xem lại; bù bằng hàng chờ có độ tin cậy và cờ |
| ADR-13 | Xử lý tệp (đề, OCR) ở worker biệt lập, không chạy trong API | Tệp không tin cậy, tốn CPU/RAM, rủi ro bảo mật | Thêm một image và hàng đợi riêng |
| ADR-14 | Cổng WebSocket (NestJS + Redis adapter) cho thách đấu và trạng thái phòng 1-1; trạng thái trận giữ ở Redis, kết quả ghi PostgreSQL khi kết thúc | Độ trễ thấp, mở rộng ngang, đồng hồ do máy chủ | Phải xử lý nối lại và khóa phân tán; cần kiểm thử tải riêng |
| ADR-15 | Video 1-1 qua nhà cung cấp WebRTC được quản lý (ứng viên: LiveKit Cloud, Daily, Agora), không tự dựng máy chủ media | Tránh vận hành TURN/SFU; ghi hình có sẵn | Chi phí theo phút, phụ thuộc nhà cung cấp; chọn ở C16 |
| ADR-16 | Mọi lời gọi AI đi qua một **cổng AI** trong API (module riêng): kiểm quyền và hạn mức, che dữ liệu cá nhân, lọc đầu vào và đầu ra, ghi nhật ký, chạy ở hàng đợi `bulk`/`default`, hết thời gian 60 giây; nhà cung cấp mô hình đặt sau giao diện thay được | Kiểm soát chi phí, an toàn và truy vết ở một chỗ; không phụ thuộc một nhà cung cấp | Thêm một lớp; cần bộ đề kiểm thử chất lượng lời nhắc |
| ADR-17 | Thanh toán chuyển khoản dùng **QR VietQR tự sinh** từ tài khoản nhận tiền của trung tâm; tiền về được nhận qua **webhook ngân hàng của đơn vị trung gian** (PayOS, SePay hoặc Casso), khớp theo mã đơn trong nội dung | Chủ dự án yêu cầu QR kèm nội dung theo từng đơn; nội dung dài hơn giới hạn 25 ký tự của link PayOS; không cần merchant riêng cho từng cổng | Phụ thuộc đơn vị trung gian để nhận biến động số dư; phải xử lý người dùng gõ sai nội dung (BR-PAY-19, 21) |
