/** Display helpers. Amounts arrive as integer VND numbers from the API. */
export function vnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '';
  return `${Math.round(amount).toLocaleString('vi-VN').replace(/,/g, '.')}đ`;
}

const dateFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const dateTimeFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export const date = (d: string | Date | null | undefined) => (d ? dateFmt.format(new Date(d)) : '');
export const dateTime = (d: string | Date | null | undefined) =>
  d ? dateTimeFmt.format(new Date(d)) : '';

export function duration(seconds: number | null | undefined): string {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ORDER_STATUS: Record<string, [string, string]> = {
  pending: ['Chờ thanh toán', 'b-warn'],
  paid: ['Đã thanh toán', 'b-ok'],
  expired: ['Hết hạn', 'b-mute'],
  cancelled: ['Đã hủy', 'b-mute'],
  refunded: ['Đã hoàn tiền', 'b-info'],
  partially_refunded: ['Hoàn một phần', 'b-info'],
};

export const ROLE_NAMES: Record<string, string> = {
  student: 'Học sinh',
  parent: 'Phụ huynh',
  teacher: 'Giáo viên',
  moderator: 'Điều hành',
  editor: 'Biên tập',
  finance: 'Kế toán',
  admin: 'Quản trị',
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
