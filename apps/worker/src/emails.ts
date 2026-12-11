/** Transactional email templates (NTF-01). Plain text first; Vietnamese is the default locale. */
export interface Email {
  subject: string;
  text: string;
}

export function renderEmail(type: string, data: Record<string, string | undefined>): Email | null {
  const name = data.name ?? 'bạn';
  switch (type) {
    case 'email.verify':
      return {
        subject: 'Neon: xác nhận email của bạn',
        text: `Chào ${name},\n\nBấm vào liên kết sau để xác nhận email (hết hạn sau 48 giờ):\n${data.link}\n\nNếu bạn không đăng ký Neon, hãy bỏ qua email này.`,
      };
    case 'email.reset_password':
      return {
        subject: 'Neon: đặt lại mật khẩu',
        text: `Chào ${name},\n\nBấm vào liên kết sau để đặt mật khẩu mới (hết hạn sau 1 giờ, dùng một lần):\n${data.link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này; mật khẩu hiện tại vẫn giữ nguyên.`,
      };
    case 'email.account_exists':
      return {
        subject: 'Neon: có người vừa đăng ký bằng email của bạn',
        text: `Chào ${name},\n\nEmail này đã có tài khoản Neon. Nếu bạn quên mật khẩu, hãy dùng chức năng "Quên mật khẩu" trên trang đăng nhập.`,
      };
    case 'email.family_invite':
      return {
        subject: 'Neon: phụ huynh muốn liên kết với tài khoản của bạn',
        text: `Chào ${name},\n\n${data.parentName ?? 'Phụ huynh'} muốn liên kết để theo dõi việc học và mua khóa cho bạn.\nMã xác nhận: ${data.code}\n\nNhập mã này ở mục Tài khoản > Gia đình nếu đúng là phụ huynh của bạn.`,
      };
    case 'order.paid':
      return {
        subject: `Neon: đã nhận thanh toán đơn ${data.code}`,
        text: `Chào ${name},\n\nĐơn ${data.code} đã được thanh toán. Khóa học đã mở trong mục "Khóa của tôi".\nXem đơn: ${data.link}`,
      };
    case 'order.refunded':
      return {
        subject: `Neon: hoàn tiền đơn ${data.code}`,
        text: `Chào ${name},\n\nĐơn ${data.code} đã được hoàn ${data.amount}. Tiền sẽ về tài khoản của bạn theo thời gian xử lý của ngân hàng.`,
      };
    case 'entitlement.granted':
      return {
        subject: 'Neon: bạn được tặng quyền truy cập khóa học',
        text: `Chào ${name},\n\nBạn được mở quyền "${data.productName}". Vào mục "Khóa của tôi" để bắt đầu học.`,
      };
    default:
      return null;
  }
}
