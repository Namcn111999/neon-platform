# Thiết kế giao diện Neon

Bản xem trước trực tuyến (canvas): https://claude.ai/artifact/EN1iQ2dqvGt4X683pEcehX (chỉ chủ tài khoản mở được).

- `screens/*.dc.html`: 32 màn hình (thiết kế dạng Design Component, mở được trong canvas). `canvas.json` là chỉ mục vị trí.
- `ds.css`: stylesheet dùng chung (biến màu, phông, thành phần). Đây là **nguồn** cho token khi viết giao diện thật (Tailwind/CSS variables).
- `brand/`: logo Neon (SVG, PNG) và biểu tượng ứng dụng.
- Nội dung trong màn hình là **dữ liệu minh họa**, không dùng làm nội dung thật.

## Nhận diện
| Mục | Giá trị |
|---|---|
| Tên | Neon (khẩu hiệu đề xuất: "Học Hóa, sáng từng bài"); tên miền đề xuất `hocneon.vn`, chưa kiểm tra còn trống |
| Màu chính | `#0F7F7C` (xanh), đậm `#0A5C5B`, nhạt `#E4F4F0` |
| Màu nhấn | `#F6B94C` (vàng electron) |
| Nền / chữ | `#F3FAF7` / `#16363A` |
| Chữ tiêu đề | Nunito 700/800; chữ nội dung Be Vietnam Pro 400/500/600 |
| Hình khối | Bo tròn lớn (thẻ 22px, nút dạng viên), bóng mềm |

## Danh sách màn hình và yêu cầu liên quan
| Nhóm | Màn (file) | Yêu cầu chính |
|---|---|---|
| Thương hiệu | Brand | |
| Công khai | Main, Courses, CourseDetail, Library, Exams | CAT, SEO, DOC, EXM-12 |
| Tài khoản, thanh toán | Auth, Checkout, PayResult | ACC, PAY |
| Học sinh | StudentHome, Lesson, ExamTake, ExamResult | LRN, EXM-06/07/11 |
| Cộng đồng, hồ sơ, phụ huynh | Community, Thread, Profile, Parent | COM, ACC-06, FAM |
| Giáo viên | TeacherHome, CourseEditor, LessonEditor, QuestionEditor, ExamBuilder, DocUpload, ExamImport, Grading | CAT, EXM-05/09/14/18/19, DOC-07 |
| Giáo án và AI | LessonPlans, LessonPlanEditor, AIExamGen (giáo viên); AdminAI (quản trị) | LPL, AIA, BR-AI |
| Phụ huynh | Parent, ParentReport | FAM |
| Giá và thanh toán QR | AdminPricing, AdminBankTx, CheckoutQR, MobilePay | PAY-12..16 |
| Vận hành | AdminHome, AdminLibrary, Moderation, Orders, RefundsCoupons, UsersAudit | ADM, PAY, COM |
| Điện thoại | Mobile, MobileStudent2, MobileCompete, MobileParent, MobileTeacher (20 màn) | Web responsive |
| Máy tính bảng | TabletStudent, TabletCompete, TabletTeacher, TabletParent (8 màn) | Web responsive |
| Ôn thi chuyên | ChuyenHub, ChuyenPlan | CHU-01..03 |
| Thách đấu | DuelLobby, DuelRoom, DuelResult | DUE-01..04 |
| Thi 1-1 | LiveBook, LiveRoomStudent, LiveRoomTeacher, LiveFeedback, LiveSchedule | LIV-01..06 |
| Bộ thành phần nền | Base (màu, chữ, nút, ô nhập, bảng, thông báo, trạng thái rỗng/tải/lỗi, điểm ngắt) | Toàn bộ |
