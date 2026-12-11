import Link from 'next/link';
import { Logo } from '@/components/Logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <Link className="logo" href="/" style={{ marginBottom: 24 }}>
        <Logo />
      </Link>
      <div className="card col g16 auth-card">{children}</div>
      <p className="xs muted" style={{ marginTop: 16 }}>
        Neon: Học Hóa, sáng từng bài
      </p>
    </div>
  );
}
