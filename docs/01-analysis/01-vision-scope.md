# 01. Tầm nhìn và phạm vi

Phiên bản 0.1, ngày 2026-12-10. Trạng thái: **bản nháp chờ chủ dự án duyệt**.

## 1. Tầm nhìn
Nền tảng học Hóa học trực tuyến chuyên biệt: học sinh học qua khóa video, đọc tài liệu, luyện đề (kể cả đề học sinh giỏi, ôn thi), hỏi đáp thảo luận với bạn và giáo viên. Phụ huynh theo dõi tiến độ. Giáo viên tạo nội dung và chấm bài. Doanh thu từ bán khóa học, gói đề, tài liệu.

"Chuyên biệt về Hóa" nghĩa là hệ thống hiểu nội dung Hóa, không chỉ là LMS chung:
- Công thức và phương trình hiển thị chuẩn (KaTeX + mhchem, ví dụ `\ce{2H2 + O2 -> 2H2O}`).
- Câu hỏi có đáp án là công thức hóa học, phương trình, số liệu có đơn vị và chữ số có nghĩa.
- Kiểm tra cân bằng phương trình tự động.
- Bảng tuần hoàn, tra cứu chất, tính mol/nồng độ như công cụ hỗ trợ.
- Phân loại nội dung theo chương trình Việt Nam (cấp, lớp, chuyên đề) và theo dạng thi (HSG, vào lớp 10 chuyên, tốt nghiệp THPT).

## 2. Đối tượng người dùng (persona)
| Persona | Mục tiêu chính | Ghi chú |
|---|---|---|
| Học sinh | Học khóa, luyện đề, hỏi bài, xem tiến độ | Có thể dưới 16 tuổi, cần quy trình đồng ý của phụ huynh |
| Phụ huynh | Mua khóa cho con, xem tiến độ và kết quả, thanh toán | Liên kết với tài khoản con có xác minh |
| Giáo viên | Tạo khóa, bài giảng, đề; chấm tự luận; trả lời hỏi đáp | Có thể là giáo viên của trung tâm hoặc cộng tác viên |
| Trợ giảng / Điều hành cộng đồng | Trả lời, duyệt bài, xử lý báo cáo vi phạm | Quyền hẹp hơn giáo viên |
| Biên tập nội dung | Nhập, kiểm duyệt ngân hàng câu hỏi, tài liệu | Không có quyền tài chính |
| Quản trị | Cấu hình hệ thống, người dùng, báo cáo | Quyền cao nhất, có nhật ký |
| Kế toán / Vận hành bán hàng | Đối soát, hoàn tiền, mã giảm giá | Quyền tài chính, không sửa nội dung |
| Khách (chưa đăng nhập) | Xem trang công khai, xem thử | Quan trọng cho SEO |

## 3. Phân hệ (module)
1. **Tài khoản và định danh**: đăng ký, đăng nhập, vai trò, liên kết phụ huynh - học sinh.
2. **Danh mục và khóa học**: cây chương trình, khóa, chương, bài, phiên bản nội dung.
3. **Học tập**: video, tài liệu, tiến độ, ghi chú, chứng nhận.
4. **Thư viện tài liệu**: tệp miễn phí/trả phí, tải xuống có kiểm soát.
5. **Ngân hàng câu hỏi và đề thi**: câu hỏi có phiên bản, đề tự dựng, làm bài có giờ, chấm tự động và thủ công, đề HSG và ôn thi.
6. **Cộng đồng**: hỏi đáp theo bài/chuyên đề, bình luận, bình chọn, kiểm duyệt, thông báo.
7. **Thương mại**: sản phẩm, giá, giỏ hàng, mã giảm giá, đơn hàng, thanh toán (VNPay, MoMo, PayOS/VietQR), hoàn tiền, hóa đơn.
8. **Nội dung công khai và SEO**: trang khóa, blog, trang đề thi, sitemap, dữ liệu có cấu trúc.
9. **Thông báo**: email, trong ứng dụng, (sau này) đẩy di động.
10. **Quản trị và báo cáo**: người dùng, doanh thu, tiến độ, kiểm duyệt, nhật ký.
11. **Tìm kiếm**: tìm khóa, tài liệu, câu hỏi, thảo luận (có dấu tiếng Việt).

## 4. Phân kỳ phát hành
| Giai đoạn | Nội dung | Mục tiêu |
|---|---|---|
| MVP (R1) | Tài khoản và vai trò, danh mục, khóa học + video + tài liệu, tiến độ, thương mại (ít nhất 2 cổng), trang công khai SEO, quản trị cơ bản | Bán và học được khóa đầu tiên |
| R2 | Ngân hàng câu hỏi, đề thi, làm bài có giờ, chấm tự động, kết quả và phân tích | Luyện đề, ôn thi |
| R3 | Cộng đồng hỏi đáp, kiểm duyệt, thông báo đầy đủ, bảng điều khiển phụ huynh | Giữ chân người học |
| R4 | Học thích ứng, ôn tập giãn cách, bảng xếp hạng, chứng nhận, công cụ Hóa (bảng tuần hoàn, cân bằng phương trình), chia sẻ doanh thu giáo viên, ứng dụng di động | Khác biệt hóa |

Thứ tự R2 trước R3 vì đề thi tạo giá trị trực tiếp và cần nền tảng chấm điểm chuẩn xác; cộng đồng cần kiểm duyệt nên làm sau khi có đội vận hành.

## 5. Ngoài phạm vi (hiện tại)
- Lớp học trực tuyến trực tiếp (livestream tương tác). Có thể nhúng liên kết Zoom/Meet ở R4.
- Ứng dụng di động riêng (web responsive trước).
- Chứng chỉ có giá trị pháp lý.
- Thi cử có giám sát nghiêm ngặt (proctoring bằng camera).

## 6. Giả định cần xác nhận
1. Nội dung do trung tâm sở hữu, giáo viên là tác giả được trả công riêng (chia sẻ doanh thu để R4).
2. Thị trường chính là học sinh Việt Nam; hỗ trợ song ngữ Việt - Anh ở lớp giao diện (i18n), nội dung khóa ban đầu bằng tiếng Việt.
3. Bán bằng VND, chưa cần nhiều loại tiền.
4. Một thương hiệu, chưa cần nhiều trung tâm (multi-tenant) trên cùng hệ thống.
5. Chưa có tên thương hiệu, tên miền, tài khoản merchant của các cổng thanh toán.
