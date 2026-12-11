/** Public route slugs (Vietnamese, SEO-friendly). */
export const routes = {
  home: '/',
  courses: '/khoa-hoc',
  library: '/thu-vien',
  exams: '/de-thi',
  community: '/cong-dong',
  knowledge: '/kien-thuc',
  login: '/dang-nhap',
  signup: '/dang-ky',
  learn: '/hoc',
  account: '/tai-khoan',
  teacher: '/giao-vien',
  admin: '/quan-tri',
  refund: '/chinh-sach-hoan-tien',
  terms: '/dieu-khoan',
  privacy: '/bao-mat',
} as const;

/** Sections planned for later releases (R2-R4) or waiting for legal text (C9, C11). */
export const upcomingSections = [
  'thu-vien',
  'de-thi',
  'cong-dong',
  'kien-thuc',
  'chinh-sach-hoan-tien',
  'dieu-khoan',
  'bao-mat',
];
