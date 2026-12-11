# 04. Quy tắc nghiệp vụ

Đây là phần "chuẩn chỉ" của hệ thống. Mỗi quy tắc có mã để tham chiếu trong thiết kế, test và code. **Mọi quy tắc phải có test tự động** trước khi phát hành.

## 1. Thương mại và thanh toán (BR-PAY)
| Mã | Quy tắc |
|---|---|
| BR-PAY-01 | Tiền tệ là VND, lưu **số nguyên đồng** (bigint). Không dùng số thực cho tiền ở bất kỳ tầng nào. |
| BR-PAY-02 | Giá của một đơn được **chốt (snapshot)** vào dòng đơn tại thời điểm tạo đơn (giá, thuế, giảm giá). Đổi giá sau đó không ảnh hưởng đơn cũ. |
| BR-PAY-03 | Vòng đời đơn: `pending` → `paid` → (`refunded_partial` \| `refunded`); hoặc `pending` → `expired` \| `cancelled`; hoặc `paid` → `failed_fulfillment` (cần xử lý tay). Chuyển trạng thái chỉ theo đồ thị cho phép, mọi chuyển ghi log. |
| BR-PAY-04 | Đơn `pending` tự hết hạn sau thời gian cấu hình (mặc định 30 phút). Nếu tiền về **sau khi hết hạn**, hệ thống vẫn xác nhận thanh toán và cấp quyền (không để người dùng mất tiền), kèm cảnh báo cho vận hành. |
| BR-PAY-05 | Quyền truy cập (entitlement) chỉ được cấp khi thanh toán đã **được xác nhận phía máy chủ** (webhook/IPN có chữ ký hợp lệ, hoặc truy vấn lại trạng thái giao dịch từ cổng). Trang "quay về từ cổng thanh toán" (return URL) **không đủ** để cấp quyền. |
| BR-PAY-06 | Webhook/IPN **idempotent**: khóa duy nhất `(provider, provider_txn_id)`; nhận lại cùng sự kiện không tạo thêm thanh toán, không cấp quyền hai lần. Mọi sự kiện thô được lưu lại để đối chiếu. |
| BR-PAY-07 | Số tiền cổng báo phải **bằng** số tiền cần thanh toán của đơn; sai lệch thì không cấp quyền, chuyển trạng thái cần xem xét và cảnh báo. |
| BR-PAY-08 | Một đơn có thể có nhiều lần thử thanh toán (payment attempts); chỉ tối đa **một** lần được tính là thành công. Thanh toán thành công thứ hai cho cùng đơn tạo một **hoàn tiền tự động/cảnh báo**. |
| BR-PAY-09 | Cấp quyền (fulfillment) và ghi nhận thanh toán nằm trong **một giao dịch cơ sở dữ liệu** cùng với việc ghi sự kiện outbox. Gửi email, cập nhật chỉ mục là việc bất đồng bộ sau đó. |
| BR-PAY-10 | Mã giảm giá: kiểm tra thời hạn, sản phẩm áp dụng, tổng lượt, lượt/người, đơn tối thiểu **ở máy chủ** khi tạo đơn và kiểm lại khi thanh toán. Lượt dùng được **giữ chỗ** khi tạo đơn và nhả khi đơn hết hạn/hủy. Giảm giá không làm tổng thấp hơn 0. |
| BR-PAY-11 | Hoàn tiền: chỉ trong cửa sổ chính sách (cấu hình, ví dụ 7 ngày) **và** học viên chưa vượt ngưỡng đã học (ví dụ 20% khóa) trừ khi finance/admin phê duyệt ngoại lệ. Hoàn tiền thu hồi entitlement tương ứng. Hoàn tiền từng phần chỉ cho đơn nhiều sản phẩm hoặc theo số tiền, không vượt tổng đã thu. |
| BR-PAY-12 | Hoàn tiền phải có **lý do**, người duyệt, và đi qua cổng gốc khi cổng hỗ trợ; nếu cổng không hỗ trợ API hoàn tiền thì ghi nhận hoàn thủ công với mã tham chiếu. |
| BR-PAY-13 | Đối soát hằng ngày: so khớp giao dịch của hệ thống với báo cáo cổng. Giao dịch lệch (có bên này không có bên kia, khác số tiền) tạo mục xử lý cho finance. |
| BR-PAY-14 | Mua cho người khác (phụ huynh mua cho con): entitlement gắn với **người học (beneficiary)**, người trả tiền là **payer**. Hai trường tách bạch. |
| BR-PAY-15 | Cấp quyền thủ công (tặng khóa) bắt buộc có lý do, người cấp và hạn; hiển thị tách biệt với quyền do mua. |
| BR-PAY-16 | **Chỉ admin và finance đặt giá.** Mọi sản phẩm thu tiền phải có giá đang hiệu lực (kể cả 0đ nếu miễn phí); không có giá thì không hiển thị nút mua và không tạo được đơn. Giáo viên, biên tập, kiểm duyệt không có quyền đặt giá. |
| BR-PAY-17 | **Nội dung chuyển khoản do hệ thống sinh cho từng đơn**, không do người dùng nhập. Mẫu: `NEON {mã đơn bỏ dấu gạch} {tên ngắn}`, ví dụ `NEON DH1042 KHOA HOA 9 NANG CAO`. Chữ hoa, không dấu, chỉ chữ và số, tối đa 50 ký tự, duy nhất theo đơn. Đơn nhiều sản phẩm: dùng tên sản phẩm đầu và số lượng còn lại ("KHOA HOA 9 VA 1 SP"). |
| BR-PAY-18 | Mã QR chứa đúng số tiền của đơn và nội dung ở BR-PAY-17; QR sinh từ chuẩn VietQR của tài khoản nhận tiền đang hoạt động. Đổi tài khoản nhận tiền không ảnh hưởng đơn đang chờ (QR đã sinh vẫn khớp tới khi hết hạn). |
| BR-PAY-19 | Khớp giao dịch: lấy mã đơn từ nội dung (chịu được ngân hàng thêm tiền tố, đổi hoa thường, thêm khoảng trắng). Đúng mã và **đủ tiền**: đơn `paid` và cấp quyền. **Thiếu tiền**: giữ đơn chờ, không cấp quyền, báo tài chính và hiển thị phần còn thiếu cho người mua. **Thừa tiền**: cấp quyền, đánh dấu phần thừa để hoàn. |
| BR-PAY-20 | Tiền về sau khi đơn hết hạn: nếu sản phẩm còn bán và giá không đổi thì khôi phục đơn và cấp quyền; ngược lại chuyển cho tài chính hoàn tiền trong 3 ngày làm việc. |
| BR-PAY-21 | Giao dịch không có mã đơn hoặc mã không tồn tại: trạng thái `unmatched`, tài chính khớp tay trong 7 ngày. Khớp tay bắt buộc có lý do, ghi audit, và người khớp không được tự duyệt đơn do mình tạo. |
| BR-PAY-22 | Một mã giao dịch ngân hàng chỉ dùng một lần; giao dịch lặp là `duplicate`. Webhook ngân hàng phải qua kiểm khóa bí mật, chữ ký và giới hạn IP của đơn vị trung gian; sai thì từ chối và cảnh báo. |
| BR-PAY-23 | Đổi giá chỉ áp dụng cho đơn tạo sau thời điểm lưu; đơn đang chờ giữ giá đã chốt (BR-PAY-02). Mỗi kỳ giá không chồng nhau, giá cũ không bị sửa hay xóa. |

## 2. Quyền truy cập nội dung (BR-ACC)
| Mã | Quy tắc |
|---|---|
| BR-ACC-01 | Entitlement = (người học, sản phẩm/khóa, nguồn, hiệu lực từ, hết hạn). Truy cập đúng khi tồn tại entitlement `active` chưa hết hạn, chưa bị thu hồi. |
| BR-ACC-02 | Hạn truy cập tính từ thời điểm **thanh toán thành công**, không từ lúc tạo đơn. Mua lại khi còn hạn thì **cộng dồn** hạn (quy tắc cấu hình theo sản phẩm). |
| BR-ACC-03 | Khi khóa được cập nhật phiên bản mới, học viên hiện tại tự được dùng bản mới trừ khi thay đổi đánh dấu "phá vỡ" (xóa bài, đổi cấu trúc điểm). Tiến độ cũ không mất. |
| BR-ACC-04 | Khi khóa bị gỡ khỏi bán, người đã sở hữu vẫn truy cập được trong hạn trừ trường hợp pháp lý/vi phạm bản quyền (admin quyết định). |
| BR-ACC-05 | Giới hạn thiết bị xem đồng thời (cấu hình, ví dụ 2). Vượt giới hạn thì phiên cũ nhất bị chặn phát video tiếp, không khóa tài khoản. |
| BR-ACC-06 | URL video/tài liệu ký có hạn ngắn (vài phút đến vài giờ), gắn người dùng; làm mới khi phát tiếp. Không lưu URL ký lâu dài. |

## 3. Học tập và tiến độ (BR-LRN)
| Mã | Quy tắc |
|---|---|
| BR-LRN-01 | Bài video "hoàn thành" khi thời gian xem **thực tế** vượt ngưỡng (mặc định 90%), tính từ các đoạn đã xem, không phải tua đến cuối. |
| BR-LRN-02 | Tiến độ khóa = số bài bắt buộc hoàn thành / tổng bài bắt buộc, tính theo **phiên bản nội dung hiện hành**. |
| BR-LRN-03 | Ghi tiến độ có thể gom lô (gửi mỗi N giây), idempotent theo (người học, bài, đoạn). Mất kết nối không làm mất tiến độ đã báo. |
| BR-LRN-04 | Chứng nhận chỉ cấp khi đạt đủ điều kiện (tiến độ, điểm tối thiểu) và có mã xác minh duy nhất. |

## 4. Câu hỏi, đề thi, chấm điểm (BR-EXM)
| Mã | Quy tắc |
|---|---|
| BR-EXM-01 | Câu hỏi **bất biến theo phiên bản**: sửa câu hỏi tạo phiên bản mới. Đề đã xuất bản và lượt làm bài tham chiếu **phiên bản cụ thể**. |
| BR-EXM-02 | Lượt làm bài (attempt) ghi **bản chụp** đề thực tế người học nhận (thứ tự câu, thứ tự đáp án sau xáo trộn, tham số sinh đề, seed) để tái hiện khi khiếu nại. |
| BR-EXM-03 | Giờ làm bài do **máy chủ** quyết định: `ends_at = started_at + thời lượng` (hoặc giờ đóng phòng thi nếu sớm hơn). Đồng hồ trình duyệt chỉ để hiển thị. Nộp sau `ends_at` + khoảng ân hạn (cấu hình, ví dụ 5 giây) bị từ chối; đáp án đã tự lưu trước đó vẫn được chấm. |
| BR-EXM-04 | Mỗi người có tối đa **một lượt đang làm** cho một đề tại một thời điểm. Mở lại ở thiết bị khác tiếp tục cùng lượt. Số lượt tối đa mỗi đề là cấu hình. |
| BR-EXM-05 | Đáp án được tự lưu định kỳ và khi đổi câu; mỗi lần lưu có số thứ tự tăng dần, ghi nhận **bản mới nhất theo thứ tự**, bỏ qua gói đến muộn cũ hơn. Nộp bài **idempotent** (nộp hai lần cho kết quả giống nhau). |
| BR-EXM-06 | **Không gửi đáp án đúng, lời giải xuống trình duyệt** khi đang làm bài ở chế độ thi thử. Chỉ chế độ luyện tập mới có phản hồi tức thì, và vẫn do máy chủ chấm. |
| BR-EXM-07 | Chấm tự động: trắc nghiệm đúng khi tập đáp án chọn khớp tập đáp án đúng (nhiều đáp án có thể tính điểm từng phần theo cấu hình). Đúng/sai theo ý: điểm bậc thang theo số ý đúng. |
| BR-EXM-08 | **Điền số**: so với đáp án trong dung sai (tuyệt đối hoặc tương đối), có kiểm tra đơn vị (quy đổi đơn vị tương đương như g và mg, dấu phẩy/dấu chấm thập phân) và chữ số có nghĩa nếu câu hỏi yêu cầu. |
| BR-EXM-09 | **Điền công thức**: chuẩn hóa trước khi so (bỏ khoảng trắng, chỉ số dưới nhập dạng thường và dạng đẹp, thứ tự nguyên tố cho phép nếu cấu hình), so theo tập đáp án chấp nhận. |
| BR-EXM-10 | **Phương trình**: đúng khi (a) các chất đúng với đáp án (hoặc tập chất chấp nhận), (b) **bảo toàn nguyên tố và điện tích** sau khi cân bằng, (c) hệ số là số nguyên tối giản hoặc bội cho phép theo cấu hình. Điều kiện phản ứng (nhiệt độ, xúc tác) chỉ tính điểm nếu câu hỏi yêu cầu. |
| BR-EXM-11 | Tự luận: giáo viên chấm theo **barem** (các ý có điểm tối đa). Điểm không vượt tối đa từng ý. Có thể chấm hai người và lấy quy tắc hòa giải khi chênh lệch lớn (cấu hình). |
| BR-EXM-12 | **Không ghi đè điểm.** Mỗi lần chấm hoặc chấm lại là một bản ghi mới có người chấm, thời điểm, lý do; điểm hiệu lực là bản ghi mới nhất. |
| BR-EXM-13 | Sửa đáp án đúng của một câu đã có người làm: tạo phiên bản mới của câu; có thao tác **chấm lại hàng loạt** do admin/editor kích hoạt, ghi lịch sử và thông báo cho người bị ảnh hưởng. |
| BR-EXM-14 | Đề tự động theo ma trận: không chọn trùng câu, đáp ứng đúng số lượng từng chuyên đề/độ khó; nếu ngân hàng không đủ, báo lỗi rõ thay vì tự hạ tiêu chí. Kết quả chọn được lưu để đề cố định sau khi xuất bản. |
| BR-EXM-15 | Điểm làm tròn **một lần ở bước cuối** theo quy tắc cấu hình (ví dụ 2 chữ số thập phân), không làm tròn trung gian. |
| BR-EXM-16 | Đề HSG, ôn thi bản quyền: ghi rõ nguồn và quyền sử dụng khi nhập; câu hỏi chưa xác nhận bản quyền không được xuất bản công khai. |
| BR-EXM-17 | Đề tạo từ tệp (EXM-18) chỉ là **bản nháp**. Không câu nào được xuất bản khi chưa được người có quyền **xem và chấp nhận**. Hệ thống không tự xuất bản đề dù độ tin cậy cao. |
| BR-EXM-18 | Chốt đề từ tệp chỉ được khi mọi câu đã `accepted` hoặc `rejected`, tổng điểm đúng cấu hình, mọi câu tự luận có barem, và đã khai nguồn/quyền sử dụng. Thao tác chốt nằm trong một giao dịch và idempotent theo job. |
| BR-EXM-19 | Câu có cờ `NO_ANSWER` hoặc `ANSWER_CONFLICT` không thể ở trạng thái `matched`; không bao giờ chấp nhận hàng loạt mà bỏ qua các cờ này. |
| BR-EXM-20 | Tệp nguồn chỉ được xử lý khi đã quét sạch; xử lý trong môi trường hạn chế (giới hạn thời gian, bộ nhớ, giải nén), không thực thi nội dung nhúng; chỉ cho phép `.docx` và `.pdf`, tối đa theo cấu hình. |
| BR-DOC-01 | Tài liệu giáo viên tải lên ở trạng thái `draft` → `pending_review` → `published`; chỉ `published` mới hiển thị. Gỡ hoặc từ chối cần lý do và ghi nhật ký. Tài liệu `license_status = unknown` không được công khai. |

## 5. Cộng đồng (BR-COM)
| Mã | Quy tắc |
|---|---|
| BR-COM-01 | Người hỏi/đáp trong khóa trả phí phải có entitlement còn hiệu lực; khi hết hạn, nội dung họ đã đăng **vẫn giữ**, chỉ mất quyền đăng mới. |
| BR-COM-02 | Giới hạn tần suất (ví dụ N bài/phút và M bài/ngày) theo người dùng; tài khoản mới có giới hạn chặt hơn. |
| BR-COM-03 | Báo cáo vi phạm vào hàng đợi kiểm duyệt; nội dung bị nhiều báo cáo tự ẩn tạm chờ duyệt. Mọi hành động kiểm duyệt có lý do và nhật ký. |
| BR-COM-04 | Câu trả lời của giáo viên/trợ giảng có huy hiệu. Chỉ người hỏi, giáo viên hoặc moderator được chọn câu trả lời "được chấp nhận". |
| BR-COM-05 | Xóa nội dung: xóa mềm; người dùng xóa tài khoản thì nội dung được ẩn danh hóa, không để lại tên. |
| BR-COM-06 | Nội dung do học sinh dưới ngưỡng tuổi đăng không hiện thông tin cá nhân; tự động che số điện thoại và liên kết mạng xã hội. |

## 6. Liên kết phụ huynh - học sinh (BR-FAM)
| Mã | Quy tắc |
|---|---|
| BR-FAM-01 | Liên kết cần **hai bên xác nhận** (mã mời có hạn, dùng một lần). Chưa xác nhận thì không có quyền xem. |
| BR-FAM-02 | Một học sinh có thể liên kết nhiều phụ huynh; một phụ huynh nhiều học sinh. Hủy liên kết bởi một trong hai bên có hiệu lực ngay, giữ nhật ký. |
| BR-FAM-03 | Phạm vi phụ huynh xem được là cấu hình theo học sinh (tiến độ, điểm, hỏi đáp), với mặc định tối thiểu. |

## 7. Tài khoản và bảo mật (BR-SEC)
| Mã | Quy tắc |
|---|---|
| BR-SEC-01 | Mật khẩu băm bằng argon2id; không bao giờ ghi log mật khẩu hay token. |
| BR-SEC-02 | Đăng nhập sai nhiều lần thì làm chậm tăng dần và khóa tạm theo IP+tài khoản; không tiết lộ tài khoản có tồn tại hay không. |
| BR-SEC-03 | Token truy cập ngắn hạn, token làm mới xoay vòng và phát hiện tái sử dụng (nghi bị đánh cắp thì thu hồi cả chuỗi). |
| BR-SEC-04 | Mọi tải lên: kiểm loại thật của tệp, giới hạn dung lượng, quét virus, lưu ngoài thư mục web, đặt tên ngẫu nhiên. |
| BR-SEC-05 | Hành động nhạy cảm (mục 5 của `03-roles-permissions.md`) ghi audit log không sửa được. |
| BR-SEC-06 | Dữ liệu cá nhân: thu thập tối thiểu, có thời hạn lưu giữ, hỗ trợ xuất và xóa theo yêu cầu. |
| BR-SEC-07 | Mọi đầu vào được kiểm bằng lược đồ chặt ở máy chủ, từ chối trường lạ; máy khách không bao giờ quyết định giá, quyền, vai trò hay trạng thái thanh toán. |
| BR-SEC-08 | Mọi truy cập đối tượng kiểm quyền sở hữu hoặc vai trò (chống IDOR); không có quyền thì trả 404. |
| BR-SEC-09 | Tài khoản quản trị, tài chính, kiểm duyệt, biên tập bắt buộc 2FA; thao tác nhạy cảm yêu cầu xác thực lại. |
| BR-SEC-10 | Đăng nhập, quên mật khẩu, đăng ký không tiết lộ email có tồn tại; có giới hạn tần suất và CAPTCHA khi nghi ngờ. |
| BR-SEC-11 | Webhook thanh toán phải đúng chữ ký, đúng số tiền và được xử lý idempotent. |
| BR-SEC-12 | Nội dung do người dùng tạo luôn được làm sạch khi hiển thị; không chạy mã hay nhúng nguồn ngoài. |
| BR-SEC-13 | Tiêu đề bảo mật (CSP chặt, HSTS, chống nhúng khung) bật ở mọi môi trường ngoài máy phát triển. |
| BR-SEC-14 | Không đưa bí mật vào mã; mọi phụ thuộc được quét lỗ hổng trước khi phát hành. |

## Thi thời gian thực (RTM)
| ID | Quy tắc |
|---|---|
| BR-RTM-01 | Thách đấu: máy chủ quyết định thời điểm phát câu hỏi và tính `answered_ms`; đồng hồ máy khách chỉ để hiển thị. |
| BR-RTM-02 | Đáp án và điểm từng câu của người kia chỉ lộ sau khi cả hai đã chốt câu đó. |
| BR-RTM-03 | Lời mời thách đấu hết hạn sau 24 giờ; hết hạn hoặc bị từ chối thì không tính xếp hạng. |
| BR-RTM-04 | Mất kết nối quá 30 giây giữa trận: bên mất kết nối bị xử thua. Nối lại trong 30 giây thì tiếp tục. |
| BR-RTM-05 | Điểm trận: đúng cộng điểm cơ bản, nhanh hơn cộng thêm; hòa thì so tổng thời gian. Công thức cụ thể là mở (C15). |
| BR-RTM-06 | Xếp hạng tuần chỉ tính trận `ranked`; hai người đấu nhau quá 3 lần mỗi ngày thì từ trận thứ 4 không tính hạng (chống đẩy điểm). |
| BR-RTM-07 | Buổi 1-1 với học sinh dưới ngưỡng tuổi cần phụ huynh đồng ý trước giờ thi; không có thì buổi không bắt đầu. |
| BR-RTM-08 | Ghi hình cần đồng ý của học sinh và, nếu dưới tuổi, của phụ huynh; mặc định tắt. File ghi hình chỉ học sinh, giáo viên, phụ huynh liên kết và quản trị (có audit) xem được, tự xóa sau 90 ngày. |
| BR-RTM-09 | Một giáo viên hoặc một học sinh không thể có hai buổi còn hiệu lực chồng giờ (ràng buộc ở CSDL). |
| BR-RTM-10 | Hủy trước giờ thi từ 24 giờ: hoàn đủ. Dưới 24 giờ: hoàn một phần theo cấu hình. Giáo viên vắng hoặc lỗi hệ thống: hoàn đủ và đặt lại ưu tiên. Học sinh vắng không báo: không hoàn. |
| BR-RTM-11 | Điểm buổi 1-1 chấm theo barem của giáo viên, ghi lại từng tiêu chí; sau khi chốt chỉ sửa qua quy trình khiếu nại có audit. |
| BR-RTM-12 | Mọi sự kiện trong phòng (vào, rời, mất kết nối, gửi câu hỏi) ghi vào nhật ký chỉ thêm để phục vụ khiếu nại. |

## Giáo án và AI (BR-AI)
| ID | Quy tắc |
|---|---|
| BR-AI-01 | AI chỉ tạo **bản nháp**; không bao giờ tự xuất bản đề, giáo án, điểm hay nhận xét. Người có quyền là người chốt. |
| BR-AI-02 | Câu hỏi do AI viết có `origin='ai'`, hiển thị nhãn "AI viết mới" tới khi được duyệt. |
| BR-AI-03 | Câu do AI viết chỉ chuyển sang `published` khi có người duyệt đáp án và thời điểm duyệt (ràng buộc ở CSDL). Đáp án số được kiểm lại bằng bộ chấm xác định, không chỉ dựa vào AI. |
| BR-AI-04 | Đề tạo bằng AI phải đạt ma trận yêu cầu và tổng điểm đúng thì mới xuất bản được (dùng kiểm tra trước khi xuất bản có sẵn). |
| BR-AI-05 | Không gửi thông tin cá nhân của học sinh, phụ huynh cho AI: tên, email, số điện thoại bị che trước khi gửi. Bài làm của học sinh chỉ gửi khi cần chấm gợi ý và chỉ kèm mã ẩn danh. |
| BR-AI-06 | Hạn mức mỗi ngày theo vai trò và ngân sách tháng toàn nền tảng; hết hạn mức thì chức năng AI tắt nhưng tạo đề và soạn giáo án thủ công vẫn dùng bình thường. |
| BR-AI-07 | Nội dung gợi ý thí nghiệm phải có ghi chú an toàn; bộ lọc chặn hướng dẫn điều chế chất nguy hiểm, chất cấm hoặc vũ khí. |
| BR-AI-08 | Lời nhắc có phiên bản; đổi lời nhắc ghi audit và phải qua bộ đề kiểm thử chất lượng trước khi bật. |
| BR-AI-09 | Nội dung lời nhắc lưu tối đa 30 ngày để kiểm tra chất lượng rồi xóa; số liệu dùng (số lượt, chi phí, kết quả được dùng hay bị bỏ) giữ 12 tháng. |
| BR-AI-10 | Học sinh dưới 16 tuổi chỉ dùng AI giải thích khi phụ huynh đồng ý. |
| BR-AI-11 | Giáo án chỉ dùng chung cho trung tâm sau khi được duyệt; giáo án và đề do AI hỗ trợ ghi cờ `ai_assisted` để truy vết. |
