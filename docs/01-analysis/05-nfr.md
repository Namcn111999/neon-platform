# 05. Yêu cầu phi chức năng (NFR)

**Các con số dưới đây là giả định để thiết kế và cần chủ dự án xác nhận.** Chúng sẽ được kiểm chứng bằng load test; nếu thực tế khác, ta chỉnh tỉ lệ hạ tầng, không phải kiến trúc.

## 1. Giả định quy mô
| Chỉ số | R1 (ra mắt) | Mục tiêu 12 tháng | Tải đỉnh thiết kế |
|---|---|---|---|
| Người dùng đã đăng ký | 10 nghìn | 200 nghìn | 1 triệu |
| Người dùng hoạt động đồng thời | 500 | 5 nghìn | 20 nghìn (mùa ôn thi, ngày mở bán) |
| Lượt làm bài nộp cùng lúc (thi chung) | 200 | 2 nghìn | 10 nghìn trong 1 phút |
| Yêu cầu API/giây (trung bình đỉnh) | 100 | 1 nghìn | 5 nghìn |
| Đơn hàng/ngày | vài trăm | vài nghìn | 50 nghìn (ngày khuyến mãi) |

Hệ quả thiết kế: phần lớn lưu lượng là **đọc nội dung công khai** (cache được), phần khó nhất là **cụm tải đột biến**: thi chung nộp bài cùng lúc, ngày mở bán thanh toán dồn dập, video giờ cao điểm.

## 2. Hiệu năng
| Chỉ số | Mục tiêu |
|---|---|
| Trang công khai (khóa, blog, đề) | LCP < 2,5 s ở 75% người dùng (Core Web Vitals "tốt"), TTFB < 300 ms khi trúng cache |
| Tương tác (INP) | < 200 ms |
| API đọc thông thường | p95 < 200 ms |
| API ghi thông thường | p95 < 400 ms |
| Lưu đáp án tự động | p95 < 150 ms |
| Nộp bài | p95 < 1 s (chấm khách quan đồng bộ nhanh; phần nặng chạy nền) |
| Khởi động phát video | < 2 s |
| Thông báo xác nhận thanh toán đến quyền truy cập | < 10 s kể từ khi cổng gọi webhook |

## 3. Khả năng mở rộng
- **Tầng ứng dụng phi trạng thái**, nhân bản ngang sau bộ cân bằng tải.
- **Phần nặng tách khỏi đường người dùng** bằng hàng đợi và worker (email, báo cáo, chấm nền, chỉ mục tìm kiếm, tạo chứng nhận, đối soát).
- **Cơ sở dữ liệu**: khóa chính hợp lý, chỉ mục theo truy vấn thực, connection pooling, replica đọc cho báo cáo, **phân vùng bảng** cho dữ liệu tăng nhanh (lượt làm bài, đáp án, sự kiện học, log).
- **Cache nhiều tầng**: CDN (trang công khai, tài nguyên tĩnh) → cache ứng dụng (Redis) → cơ sở dữ liệu.
- **Chặn quá tải có chủ đích**: rate limit, hàng đợi hàng chờ (waiting room) cho sự kiện mở bán, suy giảm êm (tắt tính năng phụ trước khi tính năng lõi).
- Mở rộng theo 3 mốc, tránh làm quá sớm: (1) một máy chủ mạnh + dịch vụ quản lý, (2) tách web/API/worker nhiều node, (3) tách riêng dịch vụ nặng nếu số đo cho thấy cần.

## 4. Sẵn sàng và phục hồi
| Chỉ số | Mục tiêu |
|---|---|
| Độ sẵn sàng | 99,9% mỗi tháng cho đường lõi (xem, học, thanh toán), tương đương khoảng 43 phút gián đoạn/tháng |
| RPO (mất dữ liệu tối đa) | ≤ 5 phút (sao lưu liên tục WAL, khôi phục về thời điểm) |
| RTO (thời gian khôi phục) | ≤ 1 giờ cho sự cố máy chủ cơ sở dữ liệu |
| Sao lưu | Hằng ngày + liên tục; **thử khôi phục định kỳ hằng quý** |
| Triển khai | Không gián đoạn (rolling), có thể quay lui nhanh; migration cơ sở dữ liệu tương thích ngược |

Không có điểm lỗi đơn (single point of failure) ở đường **đọc nội dung** nhờ CDN. Ở R1 chấp nhận một số điểm đơn ở tầng DB nhưng phải có sao lưu và quy trình khôi phục đã thử.

## 5. Bảo mật
- Theo **OWASP ASVS** mức 2 cho các phần xác thực, quản lý phiên, kiểm soát truy cập, thanh toán.
- TLS mọi nơi, HSTS; WAF và chống bot (Cloudflare hoặc tương đương); rate limit theo IP và theo người dùng.
- Bí mật (khóa API cổng thanh toán, DB) trong kho bí mật/biến môi trường, không trong mã; xoay vòng được.
- Chữ ký webhook luôn kiểm; danh sách IP cho phép khi cổng cung cấp.
- Chống CSRF, XSS (CSP chặt, escape đầu ra, làm sạch HTML của người dùng), SQL injection (truy vấn tham số hóa), SSRF, tải tệp độc hại, IDOR (kiểm quyền trên từng đối tượng).
- Nhật ký truy cập quản trị; cảnh báo hành vi bất thường (đăng nhập lạ, tải hàng loạt tài liệu).
- Rà soát phụ thuộc (SCA), quét bí mật trong mã, kiểm thử bảo mật định kỳ và trước phát hành lớn.

## 6. Quyền riêng tư và pháp lý
- Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân: thông báo xử lý, sự đồng ý, quyền truy cập/xóa, đánh giá tác động khi cần.
- Dữ liệu trẻ em: xem `03-roles-permissions.md` mục 6.
- Lưu trữ dữ liệu người dùng Việt Nam: **cần tư vấn pháp lý** về yêu cầu lưu trữ trong nước (Luật An ninh mạng 2018 và nghị định hướng dẫn) để chọn vùng đặt máy chủ.
- Hóa đơn và lưu chứng từ thanh toán theo quy định thuế hiện hành (cần tư vấn kế toán).
- Điều khoản sử dụng, chính sách bảo mật, chính sách hoàn tiền là **tài liệu pháp lý do chủ dự án phê duyệt**, không do hệ thống tự sinh.

## 7. SEO
- Render phía máy chủ/ISR cho mọi trang công khai; HTML đầy đủ nội dung ngay từ phản hồi đầu.
- Sitemap chia nhỏ tự cập nhật; `robots.txt`; canonical; phân trang chuẩn; xử lý trang lọc để không sinh trùng lặp.
- JSON-LD theo loại trang; breadcrumb; Open Graph/Twitter card.
- Tốc độ: ảnh WebP/AVIF, `srcset`, lazy-load, phông tự host, giảm JS phía client.
- Nội dung trả phí chỉ lộ phần giới thiệu và mục lục cho bot (xem BR và SEO-06).
- URL ổn định và có chuyển hướng 301 khi đổi.
- Theo dõi bằng Search Console và Core Web Vitals thực tế (RUM).

## 8. Khả năng quan sát và vận hành
- Log có cấu trúc kèm mã yêu cầu (request id) đi xuyên web → API → worker.
- Số đo (RED: rate, errors, duration) theo endpoint, hàng đợi (độ dài, thời gian chờ), cơ sở dữ liệu (chậm, khóa), cổng thanh toán (tỉ lệ lỗi, độ trễ).
- Theo dõi lỗi (Sentry hoặc tương đương), truy vết phân tán cho luồng thanh toán và nộp bài.
- Cảnh báo theo ngưỡng người dùng cảm nhận (SLO), không chỉ theo CPU.
- Bảng điều khiển vận hành: sức khỏe cổng thanh toán, hàng đợi, đối soát lệch.
- Runbook cho sự cố thường gặp: cổng thanh toán lỗi, hàng đợi đầy, DB chậm, phát video lỗi.

## 9. Khả năng bảo trì và chất lượng
- TypeScript chế độ nghiêm ngặt; lint, format, kiểm kiểu trong CI.
- Kiểm thử: đơn vị (đặc biệt bộ chấm điểm, thanh toán, quyền), tích hợp (API + DB thật qua container), E2E (luồng mua, học, làm bài), tải (k6), bảo mật.
- Quy tắc nghiệp vụ trong `04-business-rules.md` ánh xạ sang test theo mã BR-*.
- Ranh giới module rõ, kiểm tra tự động không cho module truy cập trực tiếp bảng của module khác.
- Tài liệu API (OpenAPI) sinh từ mã; kiểm tra thay đổi phá vỡ khi review.

## 10. Khả năng truy cập và địa phương hóa
- Giao diện đạt WCAG 2.1 AA ở các luồng chính: đọc được, bàn phím, tương phản, nhãn form.
- i18n sẵn sàng (Việt, Anh); ngày giờ múi giờ người dùng, lưu UTC; số theo định dạng địa phương.
- Công thức Hóa có văn bản thay thế cho trình đọc màn hình.
