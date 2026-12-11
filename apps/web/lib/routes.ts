/** Public route slugs (Vietnamese, SEO-friendly). Sections not built yet render a "coming soon" page. */
export const routes = {
  home: '/',
  courses: '/khoa-hoc',
  library: '/thu-vien',
  exams: '/de-thi',
  community: '/cong-dong',
  knowledge: '/kien-thuc',
  login: '/dang-nhap',
  signup: '/dang-ky',
  refund: '/chinh-sach-hoan-tien',
  terms: '/dieu-khoan',
  privacy: '/bao-mat',
} as const;

export const upcomingSections = Object.values(routes)
  .filter((r) => r !== '/')
  .map((r) => r.slice(1));
