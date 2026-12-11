/**
 * UI strings (giao diện song ngữ Việt - Anh). Vietnamese is the default locale for R1.
 * Locale routing (/en) is wired in M2 together with the SEO pages.
 */
const vi = {
  nav: {
    courses: 'Khóa học',
    library: 'Thư viện',
    exams: 'Đề thi',
    community: 'Cộng đồng',
    knowledge: 'Kiến thức',
    search: 'Tìm khóa, đề, tài liệu',
    login: 'Đăng nhập',
    signup: 'Đăng ký',
    menu: 'Mở menu',
  },
  hero: {
    title: 'Học Hóa từ hiện tượng, luyện đề đến nơi đến chốn.',
    lead: 'Khóa video, tài liệu, đề học sinh giỏi và ôn thi, cùng hỏi đáp với giáo viên, gom trong một nơi. Phụ huynh theo dõi được tiến độ của con.',
    ctaCourses: 'Xem khóa học',
    ctaExam: 'Làm thử một đề',
    freePreview: 'Xem thử bài đầu miễn phí',
    payments: 'Thanh toán VNPay, MoMo, VietQR',
    phHint: 'Chọn một mức pH để xem màu chất chỉ thị',
    phAria: 'Bình nón chứa dung dịch đổi màu theo pH',
    medium: {
      acid: 'Môi trường axit',
      neutral: 'Môi trường trung tính',
      base: 'Môi trường bazơ',
    },
  },
  levels: {
    title: 'Chương trình theo từng cấp',
    lead: 'Mỗi cấp có lộ trình khóa học, tài liệu và đề thi riêng.',
    all: 'Tất cả khóa học',
    thcs: ['THCS', 'Chất, hiện tượng, phản ứng hóa học và cách viết phương trình.'],
    thpt: ['THPT', 'Cấu tạo nguyên tử, liên kết, oxi hóa khử, cân bằng, hóa hữu cơ.'],
    hsg: [
      'Học sinh giỏi và ôn thi',
      'Kho đề theo năm và kỳ thi, có chấm điểm và lời giải chi tiết.',
    ],
  },
  featured: {
    title: 'Khóa học nổi bật',
    lead: 'Bài đầu mỗi khóa xem thử miễn phí.',
    emptyTitle: 'Khóa học đầu tiên đang được chuẩn bị',
    emptyBody: 'Danh sách khóa học sẽ hiện ở đây khi giáo viên xuất bản.',
  },
  exams: {
    title: 'Luyện đề học sinh giỏi và ôn thi',
    lead: 'Làm bài có giờ như thi thật, chấm tự động phần khách quan, chữa chi tiết từng câu và thống kê theo chuyên đề để biết nên ôn gì tiếp.',
    cta: 'Vào kho đề',
    emptyTitle: 'Kho đề đang được biên soạn',
    emptyBody: 'Đề thi sẽ hiện ở đây sau khi được duyệt nguồn và bản quyền.',
  },
  features: {
    title: 'Học có hệ thống, hỏi có người trả lời',
    items: [
      [
        'flask',
        'Công thức chuẩn',
        'Phương trình và công thức hiển thị đúng chỉ số trên, chỉ số dưới, điều kiện phản ứng.',
      ],
      [
        'check',
        'Chấm và chữa chi tiết',
        'Chấm cả đáp án số có đơn vị, công thức và phương trình, kèm lời giải từng bước.',
      ],
      [
        'chat',
        'Hỏi đáp theo bài',
        'Đặt câu hỏi ngay dưới bài học, giáo viên và trợ giảng trả lời.',
      ],
      [
        'chart',
        'Phụ huynh theo dõi',
        'Xem tiến độ học và kết quả đề thi của con, mua khóa cho con.',
      ],
    ],
  },
  cta: {
    title: 'Bắt đầu với bài học thử miễn phí',
    lead: 'Tạo tài khoản trong một phút, chưa cần thanh toán.',
    button: 'Tạo tài khoản',
  },
  footer: {
    tagline: 'Nền tảng học Hóa học trực tuyến.',
    learn: 'Học tập',
    support: 'Hỗ trợ',
    refund: 'Chính sách hoàn tiền',
    terms: 'Điều khoản',
    privacy: 'Bảo mật',
  },
  soon: {
    title: 'Đang xây dựng',
    body: 'Khu vực này sẽ mở trong các bản phát hành tới. Trong lúc chờ, bạn có thể quay về trang chủ.',
    back: 'Về trang chủ',
  },
};

export type Messages = typeof vi;

const en: Messages = {
  nav: {
    courses: 'Courses',
    library: 'Library',
    exams: 'Exams',
    community: 'Community',
    knowledge: 'Knowledge',
    search: 'Search courses, exams, documents',
    login: 'Log in',
    signup: 'Sign up',
    menu: 'Open menu',
  },
  hero: {
    title: 'Learn chemistry from real phenomena, practise exams all the way.',
    lead: 'Video courses, documents, olympiad and exam-prep papers, plus Q&A with teachers, all in one place. Parents can follow their child’s progress.',
    ctaCourses: 'Browse courses',
    ctaExam: 'Try an exam',
    freePreview: 'First lesson free to preview',
    payments: 'Pay with VNPay, MoMo, VietQR',
    phHint: 'Pick a pH level to see the indicator colour',
    phAria: 'Conical flask whose solution changes colour with pH',
    medium: { acid: 'Acidic', neutral: 'Neutral', base: 'Basic' },
  },
  levels: {
    title: 'Programmes by level',
    lead: 'Each level has its own course path, documents and exams.',
    all: 'All courses',
    thcs: ['Lower secondary', 'Substances, phenomena, chemical reactions and writing equations.'],
    thpt: ['Upper secondary', 'Atomic structure, bonding, redox, equilibrium, organic chemistry.'],
    hsg: [
      'Olympiad and exam prep',
      'Papers by year and exam, auto-graded with detailed solutions.',
    ],
  },
  featured: {
    title: 'Featured courses',
    lead: 'The first lesson of every course is free to preview.',
    emptyTitle: 'The first courses are being prepared',
    emptyBody: 'Courses will appear here once teachers publish them.',
  },
  exams: {
    title: 'Olympiad and exam practice',
    lead: 'Timed papers like the real exam, auto-grading, step-by-step solutions and topic statistics so you know what to revise next.',
    cta: 'Open the exam bank',
    emptyTitle: 'The exam bank is being compiled',
    emptyBody: 'Papers will appear here once their source and licence are approved.',
  },
  features: {
    title: 'Structured learning, questions that get answered',
    items: [
      [
        'flask',
        'Correct notation',
        'Equations and formulas render with proper sub/superscripts and reaction conditions.',
      ],
      [
        'check',
        'Detailed grading',
        'Grades numeric answers with units, formulas and equations, with worked solutions.',
      ],
      ['chat', 'Q&A per lesson', 'Ask right under the lesson; teachers and assistants answer.'],
      [
        'chart',
        'Parents stay informed',
        'See your child’s progress and exam results, buy courses for them.',
      ],
    ],
  },
  cta: {
    title: 'Start with a free trial lesson',
    lead: 'Create an account in a minute, no payment needed.',
    button: 'Create account',
  },
  footer: {
    tagline: 'Online chemistry learning platform.',
    learn: 'Learn',
    support: 'Support',
    refund: 'Refund policy',
    terms: 'Terms',
    privacy: 'Privacy',
  },
  soon: {
    title: 'Under construction',
    body: 'This area opens in an upcoming release. Meanwhile you can head back to the home page.',
    back: 'Back to home',
  },
};

export const messages = { vi, en } as const;
export type Locale = keyof typeof messages;
export const defaultLocale: Locale = 'vi';

export function t(locale: Locale = defaultLocale): Messages {
  return messages[locale];
}
