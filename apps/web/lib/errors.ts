/** Stable API error codes -> Vietnamese messages (01-conventions.md: the UI translates `code`). */
const MESSAGES: Record<string, string> = {
  VALIDATION_FAILED: 'Thông tin chưa hợp lệ, vui lòng kiểm tra lại.',
  AUTH_REQUIRED: 'Vui lòng đăng nhập để tiếp tục.',
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu chưa đúng.',
  ACCOUNT_SUSPENDED: 'Tài khoản đang bị khóa. Liên hệ hỗ trợ nếu cần.',
  RATE_LIMITED: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
  TOKEN_INVALID: 'Liên kết không hợp lệ hoặc đã hết hạn.',
  SESSION_EXPIRED: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
  SESSION_REUSED: 'Phiên đã bị thu hồi để bảo vệ tài khoản. Vui lòng đăng nhập lại.',
  CSRF_FAILED: 'Phiên làm việc không hợp lệ, hãy tải lại trang.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy nội dung.',
  REAUTH_REQUIRED: 'Vui lòng nhập mật khẩu để xác nhận thao tác này.',
  EMAIL_NOT_VERIFIED: 'Hãy xác nhận email trước khi mua.',
  GUARDIAN_CONSENT_REQUIRED:
    'Cần phụ huynh liên kết và đồng ý trước khi bạn tự mua. Phụ huynh có thể mua giúp bạn.',
  BENEFICIARY_NOT_LINKED: 'Chỉ mua được cho con đã liên kết.',
  PRODUCT_NOT_SELLABLE: 'Sản phẩm hiện chưa mở bán.',
  NO_RECEIVING_ACCOUNT: 'Thanh toán chuyển khoản chưa được cấu hình.',
  COUPON_INVALID: 'Mã giảm giá không hợp lệ hoặc đã hết hạn.',
  COUPON_EXHAUSTED: 'Mã giảm giá đã hết lượt.',
  COUPON_ALREADY_USED: 'Bạn đã dùng mã này rồi.',
  COUPON_MIN_ORDER: 'Đơn chưa đạt giá trị tối thiểu của mã.',
  ORDER_NOT_PENDING: 'Đơn không còn ở trạng thái chờ thanh toán.',
  ORDER_PARTIALLY_PAID: 'Đơn đã nhận một phần tiền, vui lòng liên hệ hỗ trợ.',
  IDEMPOTENCY_KEY_REUSED: 'Yêu cầu bị trùng, hãy tải lại trang.',
  REQUEST_IN_PROGRESS: 'Yêu cầu đang được xử lý.',
  COURSE_IN_REVIEW: 'Khóa đang chờ duyệt, chưa sửa được.',
  COURSE_INCOMPLETE: 'Khóa chưa đủ điều kiện gửi duyệt.',
  NO_DRAFT: 'Không có bản nháp để gửi duyệt.',
  NOT_IN_REVIEW: 'Không có bản nào đang chờ duyệt.',
  TAXONOMY_INVALID: 'Phân loại không hợp lệ.',
  MEDIA_INVALID: 'Video không hợp lệ.',
  VIDEO_UNAVAILABLE: 'Video chưa sẵn sàng.',
  VIDEO_PROVIDER_NOT_CONFIGURED: 'Dịch vụ video chưa được cấu hình.',
  MEDIA_URL_INVALID: 'Liên kết video đã hết hạn, hãy tải lại trang.',
  PRICE_REQUIRED: 'Cần đặt giá trước khi mở bán.',
  PRODUCT_EXISTS: 'Khóa này đã có sản phẩm.',
  LIST_PRICE_BELOW_PRICE: 'Giá niêm yết phải lớn hơn hoặc bằng giá bán.',
  COUPON_EXISTS: 'Mã giảm giá đã tồn tại.',
  ALREADY_MATCHED: 'Giao dịch đã được xử lý.',
  SELF_APPROVAL: 'Bạn không được tự duyệt đơn của chính mình.',
  REFUND_EXCEEDS_PAID: 'Số tiền hoàn vượt số đã thu.',
  REFUND_OUTSIDE_POLICY: 'Ngoài thời hạn hoàn tiền. Đánh dấu ngoại lệ nếu đã được duyệt.',
  ORDER_NOT_PAID: 'Chỉ hoàn tiền cho đơn đã thanh toán.',
  CANNOT_DEMOTE_SELF: 'Bạn không thể tự bỏ quyền quản trị của mình.',
  CANNOT_SUSPEND_SELF: 'Bạn không thể tự khóa tài khoản của mình.',
  INVITE_INVALID: 'Mã liên kết không đúng.',
};

const PROBLEMS: Record<string, string> = {
  NO_LESSONS: 'chưa có bài học nào',
  VIDEO_NOT_READY: 'bài video chưa có video sẵn sàng',
  EMPTY_DOCUMENT: 'bài đọc chưa có nội dung',
};

export function errorMessage(code: string, details: Record<string, unknown> = {}): string {
  if (code === 'COURSE_INCOMPLETE' && Array.isArray(details.problems)) {
    const list = (details.problems as string[]).map((p) => {
      const [k, title] = p.split(':');
      return `${PROBLEMS[k!] ?? k}${title ? ` (${title})` : ''}`;
    });
    return `Khóa chưa đủ điều kiện gửi duyệt: ${list.join('; ')}.`;
  }
  if (code === 'RATE_LIMITED' && typeof details.retryAfter === 'number') {
    return `Bạn thao tác quá nhanh. Thử lại sau ${details.retryAfter} giây.`;
  }
  return MESSAGES[code] ?? 'Có lỗi xảy ra, vui lòng thử lại.';
}
