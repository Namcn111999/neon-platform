# 04. Kiểm soát tăng trưởng dữ liệu và chống "chết trang"

Mục tiêu: dữ liệu càng nhiều thì trang vẫn nhanh và không sập. Nguyên tắc: **mọi thứ có giới hạn, mọi truy vấn có ngân sách, mọi bảng lớn có vòng đời**. Con số quy mô lấy từ `05-nfr.md` mục 1 (giả định, sẽ chỉnh sau load test). Các hàm và chỉ mục nêu ở đây đã có trong `db/schema.sql` và được kiểm bằng `db/tests/invariants.sql`.

## 1. Bảng nào lớn nhanh nhất
Ước lượng cho mục tiêu 12 tháng (200 nghìn người dùng); là điểm khởi đầu để lập kế hoạch, không phải số đo.
| Bảng | Vì sao lớn | Cách kiểm soát |
|---|---|---|
| `lesson_progress` | người học × bài (hàng chục triệu dòng) | Phân vùng băm theo `user_id` (16); ghi gom theo lô, chỉ ghi khi đổi đáng kể (không ghi mỗi giây); khóa chính `(user_id, lesson_key)` nên truy vấn theo người học chỉ chạm một phân vùng |
| `attempt_answers` | mỗi lượt × mỗi câu, tăng vọt khi thi chung | Phân vùng băm theo `attempt_id`; upsert một dòng mỗi câu (không chèn dòng mới mỗi lần lưu); sau khi chấm xong, nén đáp án vào `attempts.snapshot` và lưu trữ lượt cũ (mục 4) |
| `outbox_events` | một dòng cho mỗi sự kiện nghiệp vụ | Phân vùng theo **ngày**; xóa phân vùng sau 14 ngày bằng `drop_old_partitions`, không `DELETE` |
| `audit_logs` | mọi hành động nhạy cảm | Phân vùng theo tháng; giữ theo chính sách pháp lý; phân vùng cũ chuyển sang kho lạnh trước khi gỡ |
| `notifications` | một dòng mỗi người mỗi sự kiện | Phân vùng theo tháng, giữ 12 tháng; chỉ mục riêng cho "chưa đọc" |
| `document_downloads` | mỗi lượt tải | Phân vùng theo tháng, giữ 6 tháng; hạn mức tải mỗi ngày đọc từ Redis, bảng này chỉ để kiểm toán |
| `payment_events` | webhook thô, có thể gửi lại nhiều lần | Không phân vùng (cần `UNIQUE (provider, event_key)` toàn cục); sau 180 ngày **xóa cột `raw`** (đặt `raw_purged_at`), giữ khóa chống trùng |
| `idempotency_keys`, `processed_events` | khóa tạm | Xóa theo tuổi mỗi giờ (chỉ mục `created_at`/`processed_at`), xóa theo lô nhỏ |
| `posts`, `votes` | cộng đồng lớn dần | Chỉ mục theo `(thread_id, created_at)`; phân trang con trỏ; đếm `vote_count` lưu sẵn; khi quá lớn thì phân vùng theo `thread_id` băm |

Lịch bảo trì (tác vụ `scheduled`, khóa chống chạy trùng): hằng ngày `create_day_partitions('outbox_events', hôm nay, 7)` và `create_month_partitions(...)` cho các bảng theo tháng, nhìn trước 3 tháng; xóa phân vùng quá hạn; dọn khóa tạm; cảnh báo nếu phân vùng DEFAULT có dữ liệu (nghĩa là quên tạo phân vùng).

## 2. Mọi truy vấn có ngân sách
1. **Không có truy vấn không giới hạn.** Mọi endpoint danh sách có `limit` mặc định 20, tối đa 100; vượt thì cắt về 100. Phân trang **con trỏ** (khóa sắp xếp ổn định + `id`), không dùng `OFFSET` lớn. Danh sách quản trị dùng `page` nhưng tối đa 1.000 trang và bắt buộc có bộ lọc.
2. **Khoảng thời gian bắt buộc** cho danh sách lớn theo thời gian (đơn hàng, nhật ký, lượt làm bài): mặc định 30 ngày (nhật ký 7 ngày), tối đa 90 ngày một lần. Muốn rộng hơn thì **xuất báo cáo chạy nền** (hàng đợi `bulk`), không tải trực tiếp.
3. **Giới hạn thời gian truy vấn**: `statement_timeout` 5 giây cho API người dùng, 30 giây cho báo cáo (chạy trên bản sao đọc). Vượt thì hủy và trả lỗi 503 có `Retry-After`, không để một truy vấn nặng giữ kết nối.
4. **Không `COUNT(*)` trực tiếp trên bảng lớn** để hiện tổng. Dùng số lưu sẵn, số ước lượng, hoặc "20+ kết quả"; bảng điều khiển đọc từ bảng tổng hợp cập nhật nền.
5. **Không N+1.** Lấy dữ liệu liên quan bằng truy vấn gộp hoặc batch; có test đếm số truy vấn cho các endpoint nóng (trang khóa học, làm bài, bảng điều khiển).
6. **Mỗi chỉ mục có lý do** (truy vấn mục tiêu ghi cạnh chỉ mục). Truy vấn nóng phải có kế hoạch `EXPLAIN` trong repo và test hồi quy: không `Seq Scan` trên bảng lớn.
7. **Kết nối DB có giới hạn**: pool nhỏ có hạng, PgBouncer ở chế độ transaction; hàng đợi chờ có thời gian chờ tối đa thay vì xếp vô hạn.

## 3. Giữ cho đường nóng nhẹ
- **Trang công khai không chạm DB mỗi lượt xem**: Next.js ISR + cache CDN; thay đổi nội dung làm mất hiệu lực cache có chủ đích (`purge by tag`).
- **Làm bài**: đáp án tự lưu qua Redis hoặc upsert nhẹ; hết giờ và nộp bài là tác vụ `critical`; **thi chung** dùng hàng đợi có tốc độ xử lý được kiểm soát và phản hồi "đã nhận bài" ngay, chấm hoàn tất sau (BR-EXM, NFR).
- **Tiến độ video** gom ở client mỗi 15 đến 30 giây, gộp ở máy chủ, ghi theo lô; không ghi từng giây.
- **Tìm kiếm** ở Meilisearch, không `LIKE '%...%'` trên bảng lớn.
- **Webhook thanh toán** chỉ ghi nhận rồi đưa vào hàng đợi, trả 200 nhanh; không xử lý nặng trong request.

## 4. Vòng đời dữ liệu (giữ bao lâu, rồi làm gì)
| Dữ liệu | Nóng (trong DB chính) | Sau đó |
|---|---|---|
| Lượt làm bài và đáp án | 24 tháng | Chuyển sang lưu trữ (Parquet/JSON nén trên kho đối tượng), giữ tổng điểm và điểm theo chuyên đề trong `attempts`; học sinh vẫn xem được kết quả tổng |
| Đơn hàng, thanh toán, hoàn tiền, nhật ký thanh toán | Theo luật kế toán (tối thiểu thời hạn pháp lý, cần tư vấn) | Không xóa; lưu lạnh khi quá hạn nóng |
| Nhật ký thao tác | 12 tháng nóng | Kho lạnh theo chính sách pháp lý |
| Thông báo | 12 tháng | Xóa phân vùng |
| Tệp tải lên bị từ chối, job nhập đề đã hủy/lỗi | 30 ngày | Xóa tệp và dòng (`import_jobs`, `import_items`) |
| Tệp gốc của job đã chốt | Giữ cùng tài liệu | Theo vòng đời tài liệu |
| Dữ liệu cá nhân khi xóa tài khoản | Theo ACC-10 | Ẩn danh hóa; giữ bản ghi tài chính theo luật |
Mỗi thao tác dọn có **chế độ chạy thử** (đếm trước, không xóa), ghi nhật ký số lượng, và chạy theo lô nhỏ để không khóa bảng.

## 5. Chống lạm dụng và tải đột biến (ở lớp ứng dụng)
- **Hạn mức theo người dùng** (đọc từ `settings`): tải tài liệu/ngày, job nhập đề đang chạy (5), tệp tải lên/giờ, bài đăng cộng đồng/phút, câu hỏi/ngày; vượt hạn mức → 429.
- **Giới hạn kích thước**: thân yêu cầu JSON tối đa 1 MB; tệp qua URL ký theo `purpose`; số câu mỗi tệp nhập tối đa 200; độ dài bài đăng 20.000 ký tự; số lựa chọn mỗi câu tối đa 10; độ sâu trả lời 3 (đã ràng buộc ở DB).
- **Giới hạn mảng và JSON**: kiểm bằng Zod trước khi ghi để `jsonb` không phình bất thường (ví dụ `watched_ranges` gộp khoảng liền kề, tối đa 500 khoảng).
- **Hàng đợi có áp suất ngược**: hàng `bulk` có giới hạn tốc độ và số worker riêng; khi hàng đợi dài, từ chối nhận việc mới kèm thông báo thay vì làm chậm hàng `critical`.
- **Cache chống bão**: khi cache hết hạn, chỉ một yêu cầu tái tạo (khóa), còn lại nhận bản cũ (stale-while-revalidate).

## 6. Giao diện cũng phải chịu được dữ liệu lớn
- Mọi danh sách nhiều dòng có **phân trang hoặc cuộn vô hạn có giới hạn**, hiện "Hiển thị 20 dòng mỗi trang" (đã thể hiện trong màn Đơn hàng, Nhật ký, Tài liệu và đề thi, Kiểm duyệt).
- Danh sách rất dài (đáp án thi chung, bảng xếp hạng) dùng **ảo hóa danh sách** (chỉ vẽ dòng nhìn thấy).
- Ô tìm kiếm có độ trễ (debounce 300 ms) và độ dài tối thiểu; bộ lọc bắt buộc khoảng ngày ở các màn quản trị.
- Trạng thái rỗng, đang tải, lỗi và "kết quả bị cắt bớt" được thiết kế sẵn; không để trang trắng khi truy vấn quá hạn.
- Ảnh có kích thước cố định/tỉ lệ để không nhảy bố cục; ảnh tải lười; video chỉ tải khi bấm phát.

## 7. Giám sát và phòng ngừa
| Chỉ số | Ngưỡng cảnh báo (ban đầu, chỉnh sau load test) |
|---|---|
| Kích thước từng bảng/phân vùng, tốc độ tăng/tuần | Tăng > 2 lần so với dự báo |
| Phân vùng DEFAULT có dữ liệu | Bất kỳ (nghĩa là thiếu phân vùng) |
| Truy vấn chậm (p95 theo endpoint), truy vấn > 1 giây | Một endpoint p95 vượt mục tiêu NFR 2 lần liên tiếp 5 phút |
| Kết nối DB đang dùng / tối đa | > 70% |
| Độ dài hàng đợi, tuổi việc cũ nhất theo hàng | `critical` > 30 giây; `bulk` > 15 phút |
| Độ trễ nhân bản (nếu có bản sao đọc) | > 5 giây |
| Tỉ lệ trúng cache trang công khai | < 90% |
| Lỗi 5xx, 429, timeout theo endpoint | Tăng đột biến |
Báo cáo `pg_stat_statements` hằng tuần để bắt truy vấn đắt từ sớm. **Load test là cổng phát hành**: kịch bản thi chung (10.000 nộp bài trong 1 phút), ngày mở bán (50.000 đơn/ngày), phát video đồng thời; chạy với **dữ liệu đã nhân lên đúng quy mô 12 tháng** (không thử trên DB rỗng), và lặp lại mỗi mốc lớn.

## 8. Sổ tay xử lý sự cố ngắn
1. Trang chậm: xem endpoint nào vượt p95 → xem truy vấn đắt nhất → có chỉ mục/kế hoạch đúng chưa → có phải đang quét bảng lớn không.
2. DB quá tải: bật cache/giảm chức năng không thiết yếu (tắt xếp hạng, ẩn thống kê), thu hẹp khoảng thời gian mặc định, tăng giới hạn tốc độ; không khởi động lại hàng loạt.
3. Hàng đợi tắc: tạm dừng `bulk`, giữ `critical`; xử lý việc chết (`failed`) riêng.
4. Phân vùng thiếu: tạo ngay phân vùng, chuyển dữ liệu từ DEFAULT (`ALTER TABLE ... DETACH`/`INSERT SELECT`) trong giờ thấp điểm.
