import type { Metadata, Viewport } from 'next';
import './ds.css';
import './web.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Neon: Học Hóa, sáng từng bài', template: '%s · Neon' },
  description:
    'Nền tảng học Hóa học trực tuyến: khóa video, tài liệu, đề học sinh giỏi và ôn thi, hỏi đáp với giáo viên.',
  openGraph: { type: 'website', locale: 'vi_VN', siteName: 'Neon' },
};

export const viewport: Viewport = { themeColor: '#0F7F7C', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800&family=Be+Vietnam+Pro:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
