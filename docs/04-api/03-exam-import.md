# 03. Tự tạo đề thi từ tệp (EXM-18)

Chủ dự án yêu cầu: khi giáo viên tải lên một tệp có dạng đề thi, hệ thống **tự khớp và sinh ra đề thi** (câu hỏi, đáp án, lời giải). Tài liệu này mô tả luồng, thuật toán, dữ liệu, ràng buộc và cách kiểm thử. Màn hình: `DocUpload`, `ExamImport`, `ExamBuilder`, `AdminLibrary` (xem `design/`).

## 1. Nguyên tắc
1. **Không bao giờ xuất bản tự động.** Hệ thống tạo **đề nháp**; người có quyền phải xác nhận mọi câu trước khi xuất bản (BR-EXM-17). Lý do: tách từ tệp luôn có sai sót (hình, bảng, công thức, đáp án lệch), và sai đáp án gây hại trực tiếp cho học sinh.
2. **Minh bạch độ tin cậy.** Mỗi câu có `confidence` và `flags`; câu nghi ngờ được đẩy lên đầu hàng xem lại.
3. **Giữ nguyên bản gốc.** Tệp gốc và các khối đã tách (`raw_blocks`) được lưu để so sánh và để tách lại khi cải tiến bộ phân tích.
4. **Chạy nền, chịu lỗi, chạy lại được.** Là tác vụ hàng đợi `bulk` (xem `01-architecture.md` mục 11), không chặn người dùng.

## 2. Luồng
```mermaid
flowchart LR
  A[Tải tệp lên<br/>.docx/.pdf] --> B[Quét virus<br/>kiểm loại, dung lượng]
  B --> C[Tạo import_job<br/>status=queued]
  C --> D[Worker: trích khối<br/>văn bản, ảnh, bảng, công thức]
  D --> E[Tách câu]
  E --> F[Nhận diện loại câu<br/>và lựa chọn]
  F --> G[Khớp đáp án<br/>và lời giải]
  G --> H[Chuẩn hóa công thức<br/>mhchem, KaTeX]
  H --> I[Chấm độ tin cậy<br/>và gắn cờ]
  I --> J[status=needs_review]
  J --> K[Giáo viên xem lại<br/>sửa từng câu]
  K --> L[Chốt: tạo question_versions<br/>và exam_version nháp]
  L --> M[Dựng đề, xem trước, xuất bản]
```

## 3. Trích khối từ tệp
| Định dạng | Cách trích | Ghi chú |
|---|---|---|
| `.docx` | Giải nén OOXML, đọc `document.xml` theo thứ tự: đoạn, danh sách đánh số, bảng, ảnh, công thức OMML | Đáng tin nhất; ưu tiên khuyến khích giáo viên dùng Word |
| `.pdf` có lớp chữ | Trích chữ kèm tọa độ (từng dòng), phát hiện cột, ảnh, bảng | Công thức thường mất cấu trúc → cờ `FORMULA_UNPARSED` |
| `.pdf` scan, ảnh | OCR (tiếng Việt + công thức), độ tin cậy thấp hơn | Mọi câu mặc định `needs_review` |

Công thức Word (OMML) chuyển sang LaTeX rồi sang cú pháp lưu của hệ thống. Chỉ số dưới/trên trong công thức hóa học (H₂SO₄, Fe³⁺) chuẩn hóa về mhchem (`\ce{H2SO4}`, `\ce{Fe^3+}`) để hiển thị và chấm nhất quán (BR-EXM-09, BR-EXM-10).

## 4. Tách câu và nhận diện loại
- **Mốc câu**: các mẫu "Câu 12.", "Câu 12:", "Bài 3.", "12)", "12." ở đầu dòng, có số tăng dần. Số nhảy bất thường hoặc trùng → cờ `NUMBERING_GAP`.
- **Lựa chọn**: dòng bắt đầu `A.`, `B.`, `C.`, `D.` (hoặc `a)`, `b)`...) ngay sau đề bài → `mcq_single`/`mcq_multi`. Có đúng 4 lựa chọn thì mặc định `mcq_single`; nếu đề bài chứa "những phát biểu", "chọn các", "có bao nhiêu" thì gợi ý `mcq_multi` hoặc `numeric` và gắn `AMBIGUOUS_TYPE`.
- **Đúng/sai theo ý** (đề kiểu a, b, c, d mỗi ý đúng/sai) → `true_false_set`.
- **Điền số**: đề bài có "tính", "bao nhiêu gam/lít/mol" và không có lựa chọn → `numeric`, đơn vị lấy từ đề bài (g, mol, L, %).
- **Phương trình**: đề bài có "viết phương trình", "cân bằng" → `equation`.
- **Tự luận**: còn lại và có cụm "Trình bày", "Giải thích", "Nêu hiện tượng" → `essay` (bắt buộc có barem trước khi xuất bản).
- Câu có ảnh/hình thí nghiệm: giữ ảnh (lưu thành `files`), gắn cờ `HAS_IMAGE` để người xem lại kiểm tra.

## 5. Khớp đáp án và lời giải
Thứ tự ưu tiên, dừng ở nguồn đầu tiên khớp được:
1. **Đáp án trong dòng** của câu (gạch chân, in đậm, tô màu lựa chọn, dòng "Đáp án: B").
2. **Bảng đáp án** (thường cuối tệp): lưới "1-A, 2-C..." hoặc bảng hai cột. Khớp theo số câu.
3. **Phần lời giải/hướng dẫn chấm** (cuối tệp): "Câu 5. ... Đáp án ... " tách theo mốc câu; phần lời giải gắn vào `solution`, đáp án cuối cùng suy ra nếu có dạng "→ 12,7 g".
4. Không tìm thấy → cờ `NO_ANSWER`, trạng thái `needs_review`.

Kiểm tra chéo: nếu một nguồn nói B còn nguồn khác nói C → cờ `ANSWER_CONFLICT`, độ tin cậy ≤ 0,4. Với `numeric`, đọc số theo cả dấu phẩy và dấu chấm thập phân ("12,7" và "12.7").

## 6. Độ tin cậy và gắn cờ
`confidence` ∈ [0,1], gộp các tín hiệu: tách mốc rõ ràng, đủ lựa chọn, đáp án khớp từ ≥ 2 nguồn, công thức chuyển thành công, không có hình. Quy tắc trạng thái mỗi câu:
- `matched`: confidence ≥ `import_auto_accept_confidence` (mặc định 0,9) và không cờ nghiêm trọng. Vẫn hiển thị, người dùng có thể "Chấp nhận tất cả câu đã khớp" nhưng **chưa xuất bản**.
- `needs_review`: còn lại.
- `error`: không tách được (ví dụ chỉ có ảnh chụp). Phải sửa tay hoặc bỏ.

Cờ: `NO_ANSWER`, `ANSWER_CONFLICT`, `HAS_IMAGE`, `FORMULA_UNPARSED`, `AMBIGUOUS_TYPE`, `NUMBERING_GAP`, `DUPLICATE` (trùng ngân hàng, so băm văn bản chuẩn hóa và tương đồng trigram), `NO_RUBRIC` (tự luận).

## 7. Xem lại và chốt
- Màn `ExamImport`: danh sách câu (nhãn trạng thái) + chi tiết từng câu: nội dung gốc, kết quả nhận diện, đáp án/lời giải, nút "Sửa trong trình soạn", "Chấp nhận".
- **Chốt** (`POST /v1/import-jobs/:id/commit`) chỉ thực hiện khi **mọi câu** đã `accepted` hoặc `rejected`, tổng điểm hợp lệ, mọi câu tự luận có barem, và nguồn/quyền sử dụng đã khai (BR-EXM-16). Thao tác trong **một giao dịch**: tạo `questions` + `question_versions` (`origin = import_file`, trạng thái `draft`), tạo `exam` + `exam_version` nháp, `exam_items` theo thứ tự và điểm; gắn `import_items.question_version_id`; `import_jobs.status = committed`.
- Sau chốt, đề mở trong `ExamBuilder` để chỉnh cài đặt, làm thử và **xuất bản** theo luồng thường (cần editor/admin duyệt nếu người tạo là giáo viên, BR-EXM-17).
- Chốt lặp (bấm hai lần) không tạo trùng: khóa idempotency theo `job_id`.

## 8. Phân quyền và quản trị
- Giáo viên: tạo job cho tệp của mình; xem lại và chốt; xuất bản cần duyệt.
- Editor/admin: xem mọi job, duyệt, gỡ (`AdminLibrary`).
- Tệp nguồn ở trạng thái `scan_status = clean` mới được xử lý. Tệp lưu kho riêng tư, không phục vụ công khai.
- Nhật ký (`audit_logs`): tạo job, chốt, xuất bản, gỡ.

## 9. Giới hạn kích thước và hiệu năng
- Tối đa `import_max_file_mb` (mặc định 20 MB), tối đa 200 câu/tệp, tối đa 5 job đang chạy mỗi người.
- Mục tiêu: tệp 50 câu hoàn tất trong dưới 60 giây ở p95 (`.docx`), dưới 3 phút (PDF scan có OCR). Tiến độ báo qua `GET /v1/import-jobs/:id` (polling) hoặc thông báo khi xong.
- Worker xử lý trong tiến trình tách biệt, có giới hạn bộ nhớ và thời gian, không chạy macro/script trong tệp, giải nén có giới hạn để chống zip bomb.

## 10. Kiểm thử chấp nhận
Bộ tệp mẫu (golden files) lưu trong repo, mỗi tệp có kết quả mong đợi dạng JSON:
1. Đề `.docx` 40 trắc nghiệm + bảng đáp án cuối tệp → 40 câu `matched`.
2. Đề trộn trắc nghiệm, điền số, tự luận; có công thức mhchem → đúng loại, đúng đáp án.
3. Đáp án mâu thuẫn giữa dòng và bảng → `ANSWER_CONFLICT`.
4. PDF scan chất lượng thấp → câu `needs_review`/`error`, không bao giờ `matched` sai.
5. Tệp có zip bomb, macro, đổi đuôi `.exe` thành `.docx` → bị từ chối.
6. Chốt hai lần liên tiếp → một đề duy nhất.
Mục tiêu chất lượng (đo trên bộ tệp thật của chủ dự án khi có): ≥ 95% câu `matched` có đáp án đúng; **0** câu `matched` sai đáp án trong bộ kiểm nghiệm. Nếu không đạt, hạ ngưỡng `import_auto_accept_confidence`.

## 11. Rủi ro
| Rủi ro | Giảm thiểu |
|---|---|
| Đáp án sai được xuất bản | Bắt buộc người xem lại và chốt; không tự xuất bản; cờ rõ ràng |
| Vi phạm bản quyền đề | Bắt buộc khai nguồn và quyền sử dụng (BR-EXM-16); câu `license_status = unknown` không xuất bản công khai |
| Công thức mất cấu trúc từ PDF | Khuyến khích `.docx`; cờ `FORMULA_UNPARSED`; cho dán/gõ lại công thức |
| Tệp độc hại | Quét virus, môi trường xử lý hạn chế, không thực thi nội dung nhúng |
| Chi phí OCR | OCR chỉ chạy khi PDF không có lớp chữ; có hạn mức theo người dùng |
