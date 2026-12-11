import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { requireRoles } from '../guard';

export const metadata = { title: 'Cấp quyền học', robots: { index: false } };

export default async function GrantPage() {
  const me = await requireRoles('/quan-tri/cap-quyen', ['admin', 'finance']);
  const products = (await apiGet<{ id: string; name: string }[]>('/admin/products')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/cap-quyen">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Cấp quyền học thủ công</h1>
          <p className="muted">
            Dùng để tặng khóa hoặc xử lý ngoại lệ. Bắt buộc có lý do, hiển thị tách biệt với quyền
            do mua và được ghi nhật ký (ADM-06, BR-PAY-15).
          </p>
        </div>
      </div>
      <div className="card" style={{ maxWidth: 560 }}>
        <ActionButton
          inline
          idempotent
          label="Cấp quyền"
          path="/admin/entitlements/grant"
          fixed={{ days: null }}
          fields={[
            { name: 'email', label: 'Email người học', type: 'email', required: true },
            {
              name: 'productId',
              label: 'Sản phẩm',
              type: 'select',
              required: true,
              options: products.map((p) => [p.id, p.name]),
            },
            { name: 'days', label: 'Số ngày (để trống = trọn đời)', type: 'number' },
            { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
          ]}
          successText="Đã cấp quyền và gửi email cho người học."
        />
      </div>
    </AppShell>
  );
}
