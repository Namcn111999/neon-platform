# 02. Danh sách endpoint (v1)

Cột **Quyền**: `public` công khai; `auth` đã đăng nhập; còn lại là vai trò (`student`, `parent`, `teacher`, `moderator`, `editor`, `finance`, `admin`). **O** = kiểm thêm quan hệ trên đối tượng (chủ sở hữu, đã ghi danh, giáo viên của khóa, phụ huynh đã liên kết). **I** = cần `Idempotency-Key`. Chi tiết quy ước ở `01-conventions.md`. Màn hình tương ứng trong ngoặc.

## Định danh (M1)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `POST /auth/register` | public | Email + mật khẩu; gửi email xác thực. Học sinh dưới ngưỡng tuổi → chờ đồng ý phụ huynh (Auth) |
| `POST /auth/verify-email` | public | Liên kết hết hạn, dùng một lần |
| `POST /auth/login` | public | Giới hạn tốc độ; 2 lớp nếu bật |
| `POST /auth/google` | public | OAuth |
| `POST /auth/refresh`, `POST /auth/logout` | auth | Xoay vòng token |
| `POST /auth/forgot-password`, `POST /auth/reset-password` | public | Không tiết lộ email có tồn tại |
| `GET /me`, `PATCH /me` | auth | Hồ sơ (Profile) |
| `GET /me/sessions`, `DELETE /me/sessions/:id` | auth O | Thiết bị đăng nhập |
| `POST /me/data-export`, `POST /me/delete-request` | auth | ACC-10 |
| `POST /family-links/invite`, `POST /family-links/accept`, `DELETE /family-links/:id` | student/parent O | Mã mời (Profile, Parent) |
| `GET /family/children`, `GET /family/children/:id/progress`, `…/exam-results` | parent O | Chỉ liên kết `active`, theo `visibility` (Parent) |
| `GET /admin/users`, `PATCH /admin/users/:id`, `PUT /admin/users/:id/roles` | admin | Ghi audit (UsersAudit) |

## Danh mục và nội dung công khai (M2, SEO)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /taxonomy` | public | Cây Cấp → Lớp → Chuyên đề → Dạng thi |
| `GET /courses` | public | Lọc `grade`, `topic`, `exam_type`, `q`, sắp xếp; con trỏ (Courses) |
| `GET /courses/:slug` | public | Bản đã xuất bản + mục lục + bài xem thử; dữ liệu SEO/JSON-LD (CourseDetail) |
| `GET /documents`, `GET /documents/:slug` | public/auth | Theo `access_level` (Library) |
| `GET /exams`, `GET /exams/:slug` | public/auth | Kho đề, lọc năm/kỳ/nguồn/dạng (Exams) |
| `GET /search?q=` | public | Meilisearch; gợi ý, chịu lỗi gõ |

## Thương mại (M3)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /cart`, `PUT /cart` | auth | Chọn người thụ hưởng cho từng dòng |
| `POST /coupons/validate` | auth | Kiểm mã trước thanh toán |
| `POST /checkout` | auth **I** | Tạo đơn `pending` + giao dịch cổng; trả URL thanh toán (Checkout) |
| `GET /orders`, `GET /orders/:code` | auth O | Của mình; finance/admin xem tất cả (Profile, Orders) |
| `POST /orders/:id/cancel` | auth O | Chỉ khi `pending` |
| `GET /payments/:orderCode/status` | auth O | Giao diện hỏi lại sau khi quay về từ cổng (PayResult); **kết quả thật chỉ do webhook quyết định** |
| `POST /webhooks/vnpay`, `/momo`, `/payos` | chữ ký | Xem `01-conventions.md` |
| `POST /refunds` | auth **I** | Học sinh/phụ huynh yêu cầu (BR-PAY-11) |
| `GET /admin/refunds`, `POST /admin/refunds/:id/approve|reject` | finance | RefundsCoupons |
| `GET|POST|PATCH /admin/coupons` | finance | |
| `POST /admin/entitlements/grant` | finance/admin **I** | Cấp tay, bắt buộc `reason` (ADM-06) |
| `POST /admin/orders/:id/reconcile` | finance | Khớp đơn thủ công với giao dịch cổng, ghi audit (Orders) |
| `GET /admin/reports/revenue` | finance | Tổng hợp, xuất CSV |

## Học tập (M4)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /me/enrollments` | student | Khóa đã mở quyền (StudentHome) |
| `GET /courses/:slug/content` | student O | Cây bài của phiên bản đang học; khóa nếu thiếu entitlement |
| `POST /lessons/:id/playback` | student O | Kiểm entitlement + giới hạn thiết bị → URL video ký có hạn (Lesson) |
| `PUT /lessons/:key/progress` | student O | Heartbeat tiến độ, gom nhóm phía client |
| `GET /documents/:id/download` | auth O | Kiểm quyền, hạn mức tải, trả URL ký; ghi `document_downloads` |

## Đề thi (M5, M6)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `POST /exams/:id/attempts` | student O **I** | Tạo lượt làm: kiểm quyền, số lần, `ends_at` do máy chủ, snapshot (ExamTake) |
| `GET /attempts/:id` | student O | Đề đã xáo, **không** có đáp án đúng; trạng thái và giờ còn lại |
| `PUT /attempts/:id/answers/:questionVersionId` | student O | Tự lưu, kèm `seq`; bản cũ hơn bị bỏ qua (BR-EXM-05) |
| `POST /attempts/:id/submit` | student O **I** | Nộp; chấm tự động phần khách quan |
| `GET /attempts/:id/result` | student O / parent O | Chỉ sau khi kết thúc; đáp án, lời giải, thống kê chuyên đề (ExamResult) |
| `POST /attempts/:id/appeal` | student O | Phúc khảo (EXM-10) |
| `GET /teacher/gradings`, `GET /teacher/gradings/:attemptId` | teacher O | Hàng chờ chấm tự luận (Grading) |
| `POST /teacher/gradings/:attemptId/questions/:qv` | teacher O | Chèn `grading_records` (chỉ thêm), không ghi đè |
| `POST /admin/exam-versions/:id/regrade` | editor/admin **I** | Chấm lại hàng loạt khi sửa đáp án (BR-EXM-13) |

## Soạn nội dung (giáo viên, biên tập)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET|POST /teacher/courses`, `GET|PATCH /teacher/courses/:id` | teacher O/editor | Khóa của mình (TeacherHome, CourseEditor) |
| `PUT /teacher/courses/:id/draft` | teacher O | Lưu cây chương/bài của bản nháp (kéo thả sắp xếp) |
| `POST /teacher/courses/:id/submit-review` | teacher O | Kiểm đủ: video xử lý xong, bài kiểm tra không nháp (CourseEditor) |
| `POST /editor/courses/:id/publish|reject` | editor/admin | Xuất bản tạo phiên bản bất biến; audit |
| `POST /teacher/lessons`, `PATCH /teacher/lessons/:id` | teacher O | Tạo/sửa bài giảng: video, nội dung chữ, mục lục, tệp đính kèm (LessonEditor) |
| `POST /teacher/videos/uploads` | teacher | Lấy URL tải video thẳng lên Bunny/Cloudflare; webhook báo xử lý xong |
| `GET|POST /teacher/questions`, `PATCH /teacher/questions/:id` | teacher O/editor | Mỗi lần sửa nội dung tạo phiên bản mới (QuestionEditor) |
| `POST /teacher/questions/preview` | teacher | Kiểm bộ chấm với đáp án mẫu; hiển thị mhchem/KaTeX |
| `GET|POST /teacher/exams`, `PATCH /teacher/exams/:id`, `PUT /teacher/exams/:id/items` | teacher O | Dựng đề thủ công hoặc theo ma trận (ExamBuilder) |
| `POST /teacher/exams/:id/publish-request` | teacher O | Gửi duyệt; editor/admin xuất bản |

## Tài liệu và tự tạo đề từ tệp (M2, M5, M6)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `POST /files/uploads`, `POST /files/:id/complete` | teacher/editor | Xem `01-conventions.md`; quét virus (DocUpload) |
| `POST /teacher/documents`, `PATCH /teacher/documents/:id` | teacher O | Loại `study` hoặc `exam_source`; khai nguồn/quyền sử dụng |
| `POST /teacher/documents/:id/submit` | teacher O | Gửi duyệt |
| `GET /admin/documents?status=pending_review`, `POST /admin/documents/:id/approve|reject|remove` | editor/admin | Kèm kết quả kiểm tự động, lý do bắt buộc; audit (AdminLibrary) |
| `POST /import-jobs` | teacher/editor | Từ tệp đã `clean`; `kind = exam|questions`; chạy nền (DocUpload → ExamImport) |
| `GET /import-jobs/:id` | teacher O | Trạng thái, thống kê khớp/xem lại/lỗi |
| `GET /import-jobs/:id/items`, `GET …/items/:itemId` | teacher O | Danh sách và chi tiết từng câu (ExamImport) |
| `PATCH /import-jobs/:id/items/:itemId` | teacher O | Sửa nháp câu, đáp án, điểm, loại; `accept` / `reject` |
| `POST /import-jobs/:id/items/accept-matched` | teacher O | Chấp nhận mọi câu `matched` |
| `POST /import-jobs/:id/reparse` | teacher O | Tách lại với cài đặt khác |
| `POST /import-jobs/:id/commit` | teacher O **I** | Chốt thành đề nháp theo `03-exam-import.md` mục 7 |
| `DELETE /import-jobs/:id` | teacher O | Hủy; chỉ khi chưa chốt |

## Cộng đồng (M7)
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /threads`, `GET /threads/:id` | public/auth O | Theo phạm vi; nội dung ẩn chỉ moderator và tác giả (Community, Thread) |
| `POST /threads`, `POST /threads/:id/posts` | student/teacher O | Giới hạn tốc độ; bộ lọc thông tin liên hệ (BR-COM) |
| `POST /posts/:id/vote`, `DELETE /posts/:id/vote` | auth O | |
| `POST /threads/:id/accept/:postId` | tác giả/teacher O | Chọn câu trả lời |
| `POST /posts/:id/report` | auth O | |
| `GET /mod/reports`, `POST /mod/posts/:id/hide|restore`, `POST /mod/users/:id/mute` | moderator | Mọi hành động ghi `moderation_actions` + audit (Moderation) |

## Nền tảng và quản trị
| Method + đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /notifications`, `POST /notifications/:id/read` | auth O | |
| `GET /admin/overview` | admin/finance | Chỉ số, sức khỏe cổng thanh toán (AdminHome) |
| `GET /admin/audit-logs` | admin (finance: phần thanh toán) | Chỉ đọc (UsersAudit) |
| `GET|PATCH /admin/settings` | admin | Ngưỡng tuổi, cửa sổ hoàn tiền... có lịch sử |
| `GET /health`, `GET /ready` | nội bộ | Giám sát |

## Tác vụ nền (không phải endpoint)
`critical`: cấp entitlement sau thanh toán, tự nộp bài hết giờ. `default`: email, chỉ mục tìm kiếm, tổng hợp tiến độ. `bulk`: **tách đề từ tệp**, chấm lại hàng loạt, xuất dữ liệu. `scheduled`: đối soát, hết hạn đơn, nhắc gia hạn, dọn dữ liệu.

## Ôn thi chuyên và thi thời gian thực
| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /chuyen/schools`, `GET /chuyen/schools/:slug/exams` | công khai | Trường và đề theo năm (ChuyenHub), phân trang |
| `GET|POST /me/study-plan`, `PATCH /me/study-plan/items/:id` | học sinh | Kế hoạch theo tuần (ChuyenPlan) |
| `POST /duels`, `GET /duels?status=`, `GET /duels/:id` | học sinh | Tạo, xem; mỗi người tối đa 5 lời mời chờ |
| `POST /duels/:id/accept|decline|forfeit` | học sinh | |
| `GET /duels/leaderboard?week=` | học sinh | Cache 60 giây, tối đa 100 dòng |
| `GET /live/teachers/:id/slots?from&to` | học sinh | Cửa sổ tối đa 14 ngày |
| `POST /live/sessions`, `GET /live/sessions` | học sinh, giáo viên | Đặt lịch; kèm Idempotency-Key và đơn hàng nếu có phí |
| `POST /live/sessions/:id/confirm|decline|cancel` | giáo viên, học sinh | Theo BR-RTM-10 |
| `POST /live/sessions/:id/guardian-consent` | phụ huynh | Kèm lựa chọn ghi hình |
| `POST /live/sessions/:id/join` | tham gia | Trả token phòng ngắn hạn của nhà cung cấp video |
| `PUT /live/sessions/:id/scores`, `POST /live/sessions/:id/finish` | giáo viên | Chấm barem, kết thúc |
| `GET|PUT /me/live-availability` | giáo viên | Khung giờ rảnh hằng tuần |

### Sự kiện WebSocket (namespace `/rt`)
Máy khách gửi: `duel:answer {duelId, position, answer}`, `duel:ready`, `live:question:next`, `live:chat`. Máy chủ phát: `duel:question {position, deadlineAt}`, `duel:progress {self, opponent}` (không kèm đáp án), `duel:result`, `duel:opponent-disconnected {graceUntil}`, `live:state`, `live:timer`. Mọi sự kiện kèm `serverTime` để đồng bộ đồng hồ; mỗi kết nối xác thực bằng cookie, mỗi người tối đa 3 kết nối.

## Giáo án và trợ lý AI
| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /lesson-plans?grade&topic&status&cursor` | giáo viên, biên tập | Chỉ giáo án của mình và giáo án đã duyệt |
| `POST /lesson-plans`, `GET|PATCH /lesson-plans/:id` | giáo viên | Tạo, sửa; mỗi lần lưu tự động ghi bản nháp, lưu phiên bản khi người dùng bấm |
| `GET /lesson-plans/:id/versions`, `POST /lesson-plans/:id/restore` | giáo viên | Lịch sử và khôi phục |
| `POST /lesson-plans/:id/submit`, `POST /lesson-plans/:id/approve` | giáo viên; biên tập | Gửi duyệt, duyệt |
| `GET /curriculum/coverage` | giáo viên, admin | Độ phủ giáo án theo lớp và chuyên đề |
| `POST /ai/lesson-plan/suggest` | giáo viên | `{planId, section, action}` trả `jobId` (bất đồng bộ), kết quả qua `GET /ai/jobs/:id` hoặc sự kiện |
| `POST /ai/exams/generate` | giáo viên | `{grade, topics[], matrix, types[], source, durationMin}` tạo đề nháp và câu nháp |
| `POST /ai/grading/hint` | giáo viên | Gợi ý điểm cho một bài tự luận |
| `POST /ai/jobs/:id/outcome` | người gọi | `used/edited/discarded` để đo chất lượng |
| `GET /ai/quota` | đã đăng nhập | Số lượt còn lại hôm nay |
| `GET /admin/ai/usage`, `GET|PUT /admin/ai/settings`, `GET /admin/ai/jobs` | admin | Hạn mức, ngân sách, bộ lọc an toàn, nhật ký (không có nội dung lời nhắc quá 30 ngày) |
| `GET /parents/children/:id/report?week=` | phụ huynh | Báo cáo tuần (ParentReport); `.pdf` để tải |
Mọi endpoint AI: Idempotency-Key, giới hạn 60 lượt mỗi ngày mỗi giáo viên, trả `429` kèm thời điểm được dùng lại khi hết hạn mức, `503` khi AI tạm ngưng (các chức năng thủ công không bị ảnh hưởng).

## Bảng giá và thanh toán chuyển khoản QR
| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /admin/pricing?type&status&cursor` | admin, finance | Danh sách sản phẩm kèm giá hiện hành; cờ thiếu giá |
| `PUT /admin/products/:id/price` | admin, finance | `{amount, listAmount, startsAt, endsAt, reason}`; đóng kỳ giá cũ, thêm kỳ mới; đổi trên 30% cần xác thực lại; ghi audit |
| `GET /admin/products/:id/price-history` | admin, finance | Lịch sử giá |
| `POST /teacher/products/:id/sale-request` | giáo viên | Đề nghị bán một khóa, tài liệu, đề; không có trường giá |
| `POST /orders` | đã đăng nhập | Idempotency-Key; từ chối nếu sản phẩm không có giá. Với `method: "bank_qr"` trả `{orderCode, amount, expiresAt, bank:{name, accountNo, accountName}, transferContent, qrPayload, qrImageUrl}` |
| `GET /orders/:code/payment` | chủ đơn | Trạng thái `pending/paid/short/expired`, phần còn thiếu; client hỏi mỗi 3 giây tối đa 10 phút rồi chuyển sang sự kiện `order:paid` qua WebSocket |
| `POST /webhooks/bank/:provider` | trung gian | Xác thực khóa và chữ ký; idempotent theo mã giao dịch; trả `200` nhanh, xử lý khớp ở hàng đợi `critical` |
| `GET /admin/bank-transactions?status=&cursor` | admin, finance | Giao dịch cần xử lý; khoảng ngày tối đa 90 ngày |
| `POST /admin/bank-transactions/:id/match` | admin, finance | `{orderCode, reason}`; ghi audit, kiểm số tiền |
| `GET|PUT /admin/bank-accounts` | admin | Tài khoản nhận tiền (xác thực lại, chỉ một tài khoản hoạt động) |
