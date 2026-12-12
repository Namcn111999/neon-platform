import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { date, vnd } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Sản phẩm và giá', robots: { index: false } };

interface Product {
  id: string;
  type: string;
  name: string;
  status: string;
  accessDays: number | null;
  price: number | null;
  listAmount: number | null;
  priceSince: string | null;
  items: { type: string; id: string; title: string | null }[];
}

const STATUS: Record<string, [string, string]> = {
  draft: ['Chưa bán', 'b-mute'],
  active: ['Đang bán', 'b-ok'],
  archived: ['Ngừng bán', 'b-mute'],
};

export default async function PricingPage() {
  const me = await requireRoles('/quan-tri/gia', ['admin', 'finance']);
  const [products, unsold, unsoldDocs] = await Promise.all([
    apiGet<Product[]>('/admin/products'),
    apiGet<{ id: string; title: string }[]>('/admin/products/unsold-courses'),
    apiGet<{ id: string; title: string }[]>('/admin/products/unsold-documents'),
  ]);
  return (
    <AppShell me={me} active="/quan-tri/gia">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Sản phẩm và giá</h1>
          <p className="muted">
            Chỉ quản trị và kế toán đặt giá (BR-PAY-16). Đổi giá chỉ áp cho đơn mới; giá cũ được giữ
            làm lịch sử. Đổi trên 30% cần nhập mật khẩu.
          </p>
        </div>
      </div>
      {unsold && unsold.length > 0 ? (
        <div className="card col g12" style={{ marginBottom: 20 }}>
          <h3>Mở bán khóa học chưa có sản phẩm</h3>
          <ActionButton
            label="Tạo sản phẩm"
            path="/admin/products"
            fields={[
              {
                name: 'courseId',
                label: 'Khóa học',
                type: 'select',
                required: true,
                options: unsold.map((c) => [c.id, c.title]),
              },
              {
                name: 'name',
                label: 'Tên sản phẩm (in trên đơn và nội dung chuyển khoản)',
                required: true,
              },
              {
                name: 'accessDays',
                label: 'Số ngày truy cập (để trống = trọn đời)',
                type: 'number',
              },
            ]}
            fixed={{ accessDays: null }}
          />
        </div>
      ) : null}
      {unsoldDocs && unsoldDocs.length > 0 ? (
        <div className="card col g12" style={{ marginBottom: 20 }}>
          <h3>Bán riêng tài liệu đã xuất bản</h3>
          <p className="sm muted">
            Tài liệu chuyển sang chế độ bán riêng: chỉ người mua (hoặc nhân sự) xem được. Sản phẩm
            tạo ở trạng thái chưa bán; đặt giá rồi mới mở bán.
          </p>
          <ActionButton
            label="Tạo sản phẩm cho tài liệu"
            path="/admin/products"
            fields={[
              {
                name: 'documentId',
                label: 'Tài liệu',
                type: 'select',
                required: true,
                options: unsoldDocs.map((d) => [d.id, d.title]),
              },
              { name: 'name', label: 'Tên sản phẩm', required: true },
              {
                name: 'accessDays',
                label: 'Số ngày truy cập (để trống = trọn đời)',
                type: 'number',
              },
            ]}
            fixed={{ accessDays: null }}
          />
        </div>
      ) : null}
      <div className="col g12">
        {(products ?? []).map((p) => {
          const [t, cls] = STATUS[p.status] ?? [p.status, 'b-mute'];
          return (
            <div key={p.id} className="card col g12">
              <div className="row between wrap g12">
                <div className="col g4">
                  <b>{p.name}</b>
                  <span className="sm muted">
                    {p.items.map((i) => i.title).join(', ')} ·{' '}
                    {p.accessDays ? `${p.accessDays} ngày` : 'trọn đời'}
                  </span>
                </div>
                <span className={`badge ${cls}`}>{t}</span>
              </div>
              <div className="row g24 wrap">
                <div className="kpi">
                  <span className="d">Giá đang áp dụng</span>
                  <span className="v" style={{ fontSize: 24 }}>
                    {p.price !== null ? vnd(p.price) : 'Chưa đặt'}
                  </span>
                  {p.listAmount ? <span className="d">Niêm yết {vnd(p.listAmount)}</span> : null}
                  {p.priceSince ? <span className="d">Từ {date(p.priceSince)}</span> : null}
                </div>
              </div>
              <div className="row g8 wrap top">
                <ActionButton
                  label="Đặt giá mới"
                  path={`/admin/products/${p.id}/prices`}
                  fields={[
                    { name: 'amount', label: 'Giá bán (đồng)', type: 'number', required: true },
                    {
                      name: 'listAmount',
                      label: 'Giá niêm yết gạch ngang (tùy chọn)',
                      type: 'number',
                    },
                    { name: 'reason', label: 'Lý do', required: true },
                    {
                      name: 'password',
                      label: 'Mật khẩu của bạn (bắt buộc nếu đổi trên 30%)',
                      type: 'password',
                    },
                  ]}
                  successText="Đã lưu giá mới."
                />
                {p.status !== 'active' ? (
                  <ActionButton
                    label="Mở bán"
                    method="PATCH"
                    path={`/admin/products/${p.id}`}
                    fixed={{ status: 'active' }}
                    variant="btn ghost sm"
                  />
                ) : (
                  <ActionButton
                    label="Ngừng bán"
                    method="PATCH"
                    path={`/admin/products/${p.id}`}
                    fixed={{ status: 'archived' }}
                    variant="btn dangerg sm"
                    confirm="Ngừng bán sản phẩm này? Người đã mua vẫn học được."
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
