/** Shared labels for the document library (DOC-*). */
export const DOC_STATUS: Record<string, [string, string]> = {
  draft: ['Nháp', 'b-mute'],
  pending_review: ['Chờ duyệt', 'b-warn'],
  published: ['Đã xuất bản', 'b-ok'],
  rejected: ['Bị trả lại', 'b-err'],
  removed: ['Đã gỡ', 'b-mute'],
};

export const SCAN_STATUS: Record<string, [string, string]> = {
  awaiting_upload: ['Chưa tải xong', 'b-mute'],
  pending: ['Đang quét', 'b-warn'],
  clean: ['Sạch', 'b-ok'],
  infected: ['Nhiễm mã độc', 'b-err'],
  rejected: ['Không phải PDF hợp lệ', 'b-err'],
  error: ['Lỗi quét', 'b-err'],
};

export const ACCESS_LEVEL: Record<string, string> = {
  public: 'Công khai',
  login: 'Cần đăng nhập',
  course: 'Học viên khóa có gắn tài liệu',
  paid: 'Bán riêng',
};

export const LICENSE: Record<string, string> = {
  unknown: 'Chưa rõ',
  own_work: 'Tự biên soạn',
  licensed: 'Được cấp phép',
  public_domain: 'Phạm vi công cộng',
};

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
