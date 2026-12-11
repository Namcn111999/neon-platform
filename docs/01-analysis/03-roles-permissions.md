# 03. Vai trò và phân quyền

## 1. Mô hình
- **RBAC** (theo vai trò) cho quyền chức năng, kết hợp **kiểm tra theo quan hệ** (ABAC) cho quyền trên từng đối tượng: chủ sở hữu, đã ghi danh, giáo viên của khóa, phụ huynh đã liên kết.
- Một người có thể giữ nhiều vai trò. Quyền là **hợp** của các vai trò, nhưng quyền trên đối tượng vẫn phải qua kiểm tra quan hệ.
- Kiểm tra quyền thực hiện ở **backend (guard + policy)** cho mọi API. Giao diện chỉ ẩn nút, không phải lớp bảo vệ.
- Mặc định **từ chối** (deny by default).

## 2. Vai trò
`guest`, `student`, `parent`, `teacher`, `moderator` (trợ giảng/điều hành), `editor` (biên tập nội dung), `finance`, `admin`.

## 3. Ma trận quyền chức năng
Ký hiệu: ✔ có; ◐ có điều kiện (xem chú thích); ✖ không.

| Chức năng | guest | student | parent | teacher | moderator | editor | finance | admin |
|---|---|---|---|---|---|---|---|---|
| Xem trang công khai, xem thử | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Mua sản phẩm | ✖ | ◐1 | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Học khóa đã ghi danh | ✖ | ✔ | ✖ | ✔ | ✔ | ✔ | ✖ | ✔ |
| Làm đề thi | ✖ | ✔ | ✖ | ✔ | ✖ | ✖ | ✖ | ✔ |
| Xem tiến độ/kết quả của một học sinh | ✖ | ◐2 | ◐3 | ◐4 | ✖ | ✖ | ✖ | ✔ |
| Hỏi/trả lời trong cộng đồng | ✖ | ◐5 | ✖ | ✔ | ✔ | ✖ | ✖ | ✔ |
| Kiểm duyệt cộng đồng | ✖ | ✖ | ✖ | ◐6 | ✔ | ✖ | ✖ | ✔ |
| Tạo/sửa khóa học | ✖ | ✖ | ✖ | ◐7 | ✖ | ✔ | ✖ | ✔ |
| Xuất bản khóa học | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✔ |
| Tạo/sửa câu hỏi và đề | ✖ | ✖ | ✖ | ◐7 | ✖ | ✔ | ✖ | ✔ |
| Chấm tự luận, phúc khảo | ✖ | ✖ | ✖ | ◐4 | ✖ | ✖ | ✖ | ✔ |
| Quản lý tài liệu | ✖ | ✖ | ✖ | ◐7 | ✖ | ✔ | ✖ | ✔ |
| Xem doanh thu, đơn hàng | ✖ | ◐8 | ◐8 | ◐9 | ✖ | ✖ | ✔ | ✔ |
| Đặt giá, đổi giá, cấu hình tài khoản nhận tiền | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✔ |
| Khớp tay giao dịch ngân hàng | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✔ |
| Hoàn tiền, tạo mã giảm giá | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✔ |
| Tặng quyền truy cập thủ công | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✔ |
| Quản lý người dùng và vai trò | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ |
| Xem nhật ký thao tác | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ◐10 | ✔ |
| Cấu hình hệ thống | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ |

**Chú thích điều kiện**
1. Học sinh dưới ngưỡng tuổi chỉ mua khi phụ huynh liên kết đã đồng ý (hoặc phụ huynh mua hộ).
2. Chỉ xem dữ liệu của chính mình.
3. Chỉ xem học sinh đã **liên kết và xác nhận**, và tùy cài đặt riêng tư của học sinh (học sinh từ ngưỡng tuổi nhất định có thể giới hạn nội dung phụ huynh xem, ví dụ không xem nội dung hỏi đáp).
4. Chỉ học sinh trong khóa/đề do mình phụ trách.
5. Chỉ trong khóa đã ghi danh hoặc khu thảo luận chung; có thể bị hạn chế/cấm nếu vi phạm.
6. Chỉ trong khóa của mình, với quyền hẹp (ẩn bài, không khóa tài khoản).
7. Chỉ khóa/đề do mình là tác giả hoặc được giao; xuất bản cần editor/admin duyệt.
8. Chỉ đơn của chính mình.
9. Chỉ số liệu tổng hợp của khóa mình (chia sẻ doanh thu, R4), không xem thông tin cá nhân người mua.
10. Chỉ nhật ký liên quan thanh toán.

## 4. Quy tắc quyền trên đối tượng (ABAC)
| Đối tượng | Ai truy cập được |
|---|---|
| Bài học trả phí | Người có **entitlement** còn hiệu lực cho khóa chứa bài, hoặc bài được đánh dấu xem thử, hoặc nhân sự nội dung có quyền |
| Video | Chỉ qua URL ký có hạn do API cấp sau khi kiểm entitlement; URL gắn với người dùng/phiên |
| Tài liệu | Theo mức truy cập của tài liệu (công khai / đăng nhập / theo khóa / trả phí riêng) |
| Lượt làm bài | Chủ lượt làm; giáo viên phụ trách bài; phụ huynh đã liên kết (kết quả sau khi nộp); admin |
| Đáp án và lời giải đề | Chỉ sau khi lượt làm kết thúc hoặc theo chế độ luyện tập; không bao giờ gửi kèm đề khi đang làm |
| Đơn hàng, thanh toán | Chủ đơn, người trả tiền, finance, admin |
| Bài thảo luận | Theo khóa/khu vực; nội dung bị ẩn chỉ moderator/admin và tác giả thấy |

## 5. Quyền nhạy cảm cần nhật ký (audit)
Đổi vai trò, tặng/thu hồi quyền truy cập, hoàn tiền, đổi giá, tạo/sửa mã giảm giá, xuất bản/gỡ khóa, xóa người dùng hoặc nội dung, chấm lại điểm, truy cập dữ liệu học sinh bởi nhân sự, đổi cấu hình hệ thống.

## 6. Bảo vệ trẻ em
- Tài khoản dưới ngưỡng tuổi: cần đồng ý của phụ huynh trước khi kích hoạt đầy đủ; thu thập dữ liệu ở mức tối thiểu.
- Ngưỡng tuổi và quy trình đồng ý chính xác cần **tư vấn pháp lý** theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân và quy định liên quan. Hệ thống để ngưỡng là **cấu hình**, không cứng trong mã.
- Không hiển thị họ tên đầy đủ, trường, ảnh của học sinh dưới ngưỡng tuổi cho người dùng khác. Dùng biệt danh trong cộng đồng.
- Nội dung cộng đồng có bộ lọc thông tin liên hệ (số điện thoại, mạng xã hội) và liên kết ngoài.
