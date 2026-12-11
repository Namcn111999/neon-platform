# 02. Yêu cầu chức năng

Mức ưu tiên: **M** (Must, bắt buộc cho phát hành đó), **S** (Should), **C** (Could). Cột R là đợt phát hành (R1 đến R4, xem `01-vision-scope.md`).

## A. Tài khoản và định danh (ACC)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| ACC-01 | Đăng ký bằng email + mật khẩu, xác thực email | M | R1 |
| ACC-02 | Đăng nhập Google (OAuth); Facebook/Zalo xem xét sau | S | R1 |
| ACC-03 | Quên và đặt lại mật khẩu bằng liên kết hết hạn, dùng một lần | M | R1 |
| ACC-04 | Một người có thể có nhiều vai trò (ví dụ giáo viên và phụ huynh) | M | R1 |
| ACC-05 | Hồ sơ: họ tên, ảnh, lớp, trường (tùy chọn), múi giờ, ngôn ngữ | M | R1 |
| ACC-06 | Liên kết phụ huynh - học sinh bằng mã mời, học sinh hoặc phụ huynh xác nhận | M | R1 |
| ACC-07 | Tài khoản học sinh dưới ngưỡng tuổi cần phụ huynh đồng ý trước khi kích hoạt đầy đủ | M | R1 |
| ACC-08 | Quản lý phiên và thiết bị đăng nhập; thu hồi phiên | S | R1 |
| ACC-09 | Giới hạn số thiết bị xem video đồng thời cho nội dung trả phí | S | R2 |
| ACC-10 | Xuất dữ liệu cá nhân và yêu cầu xóa tài khoản | M | R2 |
| ACC-11 | Xác thực hai lớp cho quản trị, kế toán, giáo viên | S | R2 |

## B. Danh mục và khóa học (CAT)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| CAT-01 | Cây phân loại: Cấp (THCS/THPT/Ôn thi) → Lớp → Chuyên đề; gắn nhãn dạng thi (HSG, vào 10 chuyên, tốt nghiệp...) | M | R1 |
| CAT-02 | Khóa học gồm chương, bài; bài có loại: video, tài liệu, bài tập/quiz, đề thi | M | R1 |
| CAT-03 | Khóa có trạng thái: nháp, chờ duyệt, xuất bản, lưu trữ; chỉ bản xuất bản hiển thị công khai | M | R1 |
| CAT-04 | Bản nháp chỉnh sửa không ảnh hưởng học viên đang học (phiên bản nội dung) | M | R1 |
| CAT-05 | Bài xem thử miễn phí trong khóa trả phí | M | R1 |
| CAT-06 | Điều kiện tiên quyết giữa bài/khóa, mở khóa theo thứ tự hoặc theo ngày | S | R2 |
| CAT-07 | Khóa có nhiều giáo viên, ghi nhận tác giả | S | R1 |
| CAT-08 | Gói combo nhiều khóa, gói đề, thuê bao theo thời gian | M | R1 |
| CAT-09 | Thời hạn truy cập (trọn đời hoặc N ngày kể từ lúc mua) | M | R1 |
| CAT-10 | Đánh giá và nhận xét khóa học (chỉ người đã học một tỉ lệ nhất định) | S | R3 |

## C. Học tập (LRN)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| LRN-01 | Phát video theo thời gian thực thích ứng (HLS), nhớ vị trí xem | M | R1 |
| LRN-02 | Video được bảo vệ: URL ký có hạn, không công khai bằng link trực tiếp | M | R1 |
| LRN-03 | Tiến độ bài (xem đủ ngưỡng, hoàn thành quiz) và tiến độ khóa | M | R1 |
| LRN-04 | Xem tài liệu PDF trong trang, tải về nếu được phép | M | R1 |
| LRN-05 | Ghi chú theo mốc thời gian của video | C | R3 |
| LRN-06 | Chứng nhận hoàn thành khóa (PDF có mã xác minh) | C | R4 |
| LRN-07 | Tốc độ phát, phụ đề, chất lượng tự chọn | S | R1 |
| LRN-08 | Học trên điện thoại (responsive), tiếp tục từ vị trí đang dở trên thiết bị khác | M | R1 |

## D. Thư viện tài liệu (DOC)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| DOC-01 | Tài liệu có mức truy cập: công khai, cần đăng nhập, theo khóa, trả phí riêng | M | R1 |
| DOC-02 | Lưu tệp ở kho đối tượng, tải bằng URL ký có hạn | M | R1 |
| DOC-03 | Quét virus tệp tải lên; giới hạn loại và dung lượng | M | R1 |
| DOC-04 | Xem trước trang đầu cho tài liệu trả phí (phục vụ SEO) | S | R2 |
| DOC-05 | Nhật ký tải xuống, hạn mức tải mỗi ngày chống thu thập hàng loạt | S | R2 |
| DOC-06 | Dấu mờ (watermark) tên người dùng trên PDF trả phí | C | R4 |
| DOC-07 | Tài liệu giáo viên tải lên phải qua kiểm tự động (virus, trùng) và **duyệt** bởi biên tập/quản trị trước khi hiển thị công khai; khai nguồn và quyền sử dụng | M | R1 |

## E. Ngân hàng câu hỏi và đề thi (EXM)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| EXM-01 | Loại câu: trắc nghiệm một đáp án, nhiều đáp án, đúng/sai theo ý, điền số (có đơn vị, dung sai), điền công thức hóa học, điền phương trình, tự luận | M | R2 |
| EXM-02 | Công thức hiển thị bằng KaTeX + mhchem trong đề, đáp án, lời giải | M | R2 |
| EXM-03 | Câu hỏi có phiên bản; đề đã ra đề chốt phiên bản câu hỏi tại thời điểm xuất bản | M | R2 |
| EXM-04 | Gắn câu hỏi với chuyên đề, độ khó, dạng thi, nguồn, lời giải | M | R2 |
| EXM-05 | Dựng đề thủ công hoặc tự động theo ma trận (số câu mỗi chuyên đề và độ khó) | M | R2 |
| EXM-06 | Làm bài có giờ tính ở máy chủ, tự lưu đáp án, tiếp tục khi mất kết nối | M | R2 |
| EXM-07 | Chế độ: luyện tập (xem đáp án ngay) và thi thử (chỉ xem sau khi nộp/hết hạn) | M | R2 |
| EXM-08 | Xáo trộn thứ tự câu và đáp án theo từng lượt làm bài | S | R2 |
| EXM-09 | Chấm tự động phần khách quan, giáo viên chấm tự luận theo barem | M | R2 |
| EXM-10 | Phúc khảo: chấm lại tạo bản ghi mới, giữ lịch sử | S | R2 |
| EXM-11 | Kết quả: điểm, đáp án đúng/sai, lời giải, thống kê theo chuyên đề, so với mặt bằng | M | R2 |
| EXM-12 | Đề HSG và ôn thi: kho đề theo năm/kỳ/nguồn, gắn nhãn và tìm kiếm | M | R2 |
| EXM-13 | Cân bằng phương trình: kiểm tra đúng bảo toàn nguyên tố và điện tích, chấp nhận hệ số tối giản tương đương | S | R2 |
| EXM-14 | Nhập câu hỏi hàng loạt từ tệp (Word/CSV/LaTeX) có kiểm lỗi trước khi nhập | S | R2 |
| EXM-15 | Sinh đề theo tham số (số liệu thay đổi mỗi lượt) cho bài tính toán | C | R4 |
| EXM-16 | Ôn tập giãn cách, gợi ý câu hỏi theo điểm yếu | C | R4 |
| EXM-17 | Phòng thi theo lịch (mở/đóng giờ), thi chung cho cả lớp, bảng xếp hạng | S | R3 |
| EXM-18 | **Tự tạo đề thi từ tệp** Word/PDF: tách câu, nhận diện loại câu và công thức, khớp đáp án và lời giải, sinh đề **nháp** kèm độ tin cậy; mọi câu phải được người dùng xem lại và chốt trước khi xuất bản (`04-api/03-exam-import.md`) | M | R2 |
| EXM-19 | Hàng xem lại câu nghi ngờ (thiếu đáp án, mâu thuẫn, có hình, công thức chưa chuyển được, trùng ngân hàng) với cờ rõ ràng | M | R2 |

## F. Cộng đồng (COM)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| COM-01 | Đặt câu hỏi gắn với bài học hoặc chuyên đề, đính kèm ảnh và công thức | M | R3 |
| COM-02 | Trả lời, bình luận lồng nhau (giới hạn độ sâu), chọn câu trả lời được chấp nhận | M | R3 |
| COM-03 | Huy hiệu giáo viên/trợ giảng, bình chọn hữu ích | S | R3 |
| COM-04 | Báo cáo vi phạm, hàng đợi kiểm duyệt, ẩn/xóa/khóa chủ đề, nhật ký kiểm duyệt | M | R3 |
| COM-05 | Lọc từ khóa, giới hạn tần suất, phát hiện trùng lặp; chặn chia sẻ thông tin liên hệ cá nhân của trẻ | M | R3 |
| COM-06 | Theo dõi chủ đề, thông báo khi có trả lời | S | R3 |
| COM-07 | Chỉ người đã ghi danh mới hỏi trong khóa trả phí; khách chỉ đọc phần công khai | M | R3 |
| COM-08 | Hỏi riêng giáo viên (tin nhắn một-một) | C | R4 |

## G. Thương mại (PAY)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| PAY-01 | Sản phẩm: khóa, combo, gói đề, tài liệu, thuê bao; giá niêm yết và giá khuyến mãi theo thời gian | M | R1 |
| PAY-02 | Giỏ hàng và thanh toán cho chính mình hoặc mua tặng/mua cho con (phụ huynh) | M | R1 |
| PAY-03 | Cổng thanh toán: VNPay, MoMo, PayOS/VietQR qua một lớp trừu tượng chung | M | R1 |
| PAY-04 | Xác nhận thanh toán bằng webhook/IPN có kiểm chữ ký, idempotent; chỉ cấp quyền sau khi xác nhận | M | R1 |
| PAY-05 | Mã giảm giá: phần trăm/số tiền, giới hạn lượt, thời hạn, sản phẩm áp dụng, mỗi người một lần | M | R1 |
| PAY-06 | Đối soát tự động với báo cáo cổng thanh toán, cảnh báo chênh lệch | M | R1 |
| PAY-07 | Hoàn tiền (toàn phần/một phần) có lý do, thu hồi quyền truy cập tương ứng | M | R1 |
| PAY-08 | Hóa đơn/biên nhận điện tử gửi email; hóa đơn VAT theo yêu cầu (tích hợp nhà cung cấp hóa đơn điện tử, để sau) | S | R2 |
| PAY-09 | Đơn treo (chờ thanh toán) tự hết hạn và hủy; khôi phục nếu tiền về muộn | M | R1 |
| PAY-10 | Thuê bao định kỳ và gia hạn | C | R4 |
| PAY-11 | Chia sẻ doanh thu cho giáo viên, bảng kê và kỳ thanh toán | C | R4 |
| PAY-12 | Quản trị và tài chính đặt giá mọi thứ cần thu tiền (khóa, tài liệu, gói đề, buổi thi 1-1, thuê bao); giáo viên chỉ đề nghị bán, không đặt giá; sản phẩm không có giá thì không bán được | M | R1 |
| PAY-13 | Lịch sử giá, giá khuyến mãi theo thời gian, đổi giá chỉ áp cho đơn mới, đổi giá trên 30% cần xác thực lại | M | R1 |
| PAY-14 | Thanh toán chuyển khoản: hệ thống sinh **mã QR VietQR** kèm số tiền và **nội dung chuyển khoản tự sinh theo nội dung mua** (mã đơn và tên ngắn của sản phẩm), có đồng hồ hết hạn và tự cập nhật khi tiền về | M | R1 |
| PAY-15 | Tự khớp giao dịch ngân hàng với đơn theo mã đơn; xử lý thiếu tiền, thừa tiền, sai nội dung, đến muộn | M | R1 |
| PAY-16 | Màn quản trị giao dịch ngân hàng: danh sách cần xử lý, khớp tay có lý do và audit; cấu hình tài khoản nhận tiền | M | R1 |

## H. Nội dung công khai và SEO (SEO)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| SEO-01 | Trang khóa, chuyên đề, đề thi công khai, blog được render phía máy chủ/ISR | M | R1 |
| SEO-02 | URL thân thiện, canonical, thẻ meta/Open Graph, sitemap tự cập nhật, robots.txt | M | R1 |
| SEO-03 | Dữ liệu có cấu trúc JSON-LD: Course, FAQPage, Article, BreadcrumbList, Quiz/Question khi phù hợp | M | R1 |
| SEO-04 | Hiệu năng Core Web Vitals đạt ngưỡng "tốt" | M | R1 |
| SEO-05 | Blog/kiến thức Hóa với công cụ biên soạn, hẹn giờ đăng, chuyên mục | S | R2 |
| SEO-06 | Nội dung trả phí không lộ toàn văn cho bot; chỉ hiện phần giới thiệu | M | R1 |
| SEO-07 | hreflang cho bản Việt/Anh nếu có nội dung song ngữ | C | R2 |

## I. Thông báo (NTF)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| NTF-01 | Email giao dịch (xác thực, đơn hàng, đặt lại mật khẩu) qua hàng đợi, có thử lại | M | R1 |
| NTF-02 | Thông báo trong ứng dụng, đánh dấu đã đọc | S | R3 |
| NTF-03 | Tùy chọn nhận thông báo theo loại | S | R3 |
| NTF-04 | Bản tin tóm tắt tuần cho phụ huynh | C | R3 |

## J. Quản trị và báo cáo (ADM)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| ADM-01 | Quản lý người dùng, vai trò, khóa/mở tài khoản | M | R1 |
| ADM-02 | Quản lý khóa học, duyệt xuất bản | M | R1 |
| ADM-03 | Báo cáo doanh thu, đơn hàng, hoàn tiền, mã giảm giá | M | R1 |
| ADM-04 | Báo cáo học tập: số ghi danh, tỷ lệ hoàn thành, điểm đề | S | R2 |
| ADM-05 | Nhật ký thao tác (audit log) cho hành động nhạy cảm | M | R1 |
| ADM-06 | Cấp quyền truy cập thủ công (tặng khóa) có lý do | M | R1 |
| ADM-07 | Quản lý kiểm duyệt và nhân sự cộng đồng | S | R3 |
| ADM-08 | Quản lý tài liệu và đề thi chờ duyệt, gỡ nội dung có lý do, xem kết quả kiểm tự động | M | R1 |

## K. Tìm kiếm (SRC)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| SRC-01 | Tìm khóa học, bài, tài liệu theo từ khóa, bỏ qua dấu và chịu lỗi gõ | M | R1 |
| SRC-02 | Lọc theo cấp, lớp, chuyên đề, dạng thi, giá, giáo viên | M | R1 |
| SRC-03 | Tìm câu hỏi và thảo luận (chỉ nội dung người dùng có quyền xem) | S | R2 |

## L. Ôn thi chuyên và thi thời gian thực (CHU, DUE, LIV)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| CHU-01 | Trung tâm ôn thi vào lớp 10 chuyên: lộ trình 5 giai đoạn, đề theo trường, chủ đề yếu | M | R5 |
| CHU-02 | Học sinh đặt trường mục tiêu và ngày thi; hệ thống gợi ý kế hoạch học theo tuần, tick hoàn thành | S | R5 |
| CHU-03 | Kho đề chuyên lọc theo trường và năm, dùng chung cơ chế đề thi hiện có | M | R5 |
| DUE-01 | Học sinh thách đấu học sinh khác (chọn chủ đề, số câu, thời gian mỗi câu); người kia nhận hoặc từ chối trong hạn | M | R5 |
| DUE-02 | Hai người cùng làm một bộ câu, hiện tiến độ của nhau nhưng không lộ đáp án; điểm tính theo đúng và nhanh | M | R5 |
| DUE-03 | Bảng xếp hạng tuần, chỉ tính trận hợp lệ | S | R5 |
| DUE-04 | Mất kết nối được nối lại; bỏ cuộc hoặc mất kết nối quá 30 giây thì xử thua | M | R5 |
| LIV-01 | Học sinh đặt buổi thi 1-1 (vấn đáp hoặc làm đề có giám sát) vào khung giờ rảnh của giáo viên, có thể phải thanh toán | M | R5 |
| LIV-02 | Giáo viên khai báo khung giờ rảnh, nhận hoặc đề nghị giờ khác | M | R5 |
| LIV-03 | Phòng video hai chiều, đẩy câu hỏi, đồng hồ, chấm theo barem và nhận xét trong buổi | M | R5 |
| LIV-04 | Ghi hình chỉ khi học sinh và phụ huynh (nếu dưới tuổi) đều đồng ý; tự xóa sau thời hạn | M | R5 |
| LIV-05 | Phụ huynh đồng ý hoặc từ chối buổi thi của con; nhận kết quả | M | R5 |
| LIV-06 | Hủy, vắng mặt và hoàn tiền theo quy tắc rõ ràng | M | R5 |

## M. Giáo án và trợ lý AI (LPL, AIA)
| ID | Yêu cầu | Ưu | R |
|---|---|---|---|
| LPL-01 | Giáo viên soạn giáo án theo lớp và chuyên đề: mục tiêu, chuẩn bị, khởi động, hình thành kiến thức, luyện tập, vận dụng, đánh giá, bài về nhà | M | R3 |
| LPL-02 | Phiên bản giáo án: lưu lịch sử, xem lại, khôi phục | S | R3 |
| LPL-03 | Duyệt giáo án (tổ trưởng hoặc biên tập viên), chỉ giáo án đã duyệt mới dùng chung cho cả trung tâm | S | R3 |
| LPL-04 | Danh sách giáo án lọc theo lớp, chuyên đề, trạng thái; thống kê độ phủ chương trình, gợi ý chuyên đề còn thiếu | M | R3 |
| LPL-05 | Gắn giáo án với bài giảng và đề thi cùng chuyên đề | C | R3 |
| AIA-01 | AI hỗ trợ soạn giáo án: gợi ý mục tiêu, hoạt động khởi động, bài tập phân hóa, thí nghiệm an toàn, sơ đồ tóm tắt; giáo viên chèn, sửa hoặc bỏ | M | R3 |
| AIA-02 | AI tạo đề nháp theo lớp, chuyên đề, ma trận mức độ, dạng câu, thời gian; ưu tiên câu có sẵn trong ngân hàng, câu AI viết mới đánh dấu rõ | M | R3 |
| AIA-03 | Mọi câu do AI viết phải được giáo viên duyệt đáp án trước khi xuất bản đề | M | R3 |
| AIA-04 | AI gợi ý điểm và nhận xét cho tự luận; giáo viên là người chốt (nối với Grading) | S | R4 |
| AIA-05 | Hạn mức AI theo vai trò và ngân sách tháng, thấy ở màn quản trị; nhật ký sử dụng và bộ lọc an toàn | M | R3 |
| AIA-06 | Học sinh nhờ AI giải thích đáp án sau khi nộp bài (tắt mặc định, phụ huynh bật cho trẻ nhỏ) | C | R4 |
| FAM-05 | Phụ huynh xem báo cáo tuần, mức nắm vững theo chuyên đề, nhận xét giáo viên, tải PDF | M | R2 |
