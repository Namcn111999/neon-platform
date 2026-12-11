/**
 * Seed script.
 *   node dist/scripts/seed.js taxonomy   -> curriculum tree only (safe for production)
 *   node dist/scripts/seed.js demo       -> taxonomy + demo accounts, courses, prices (staging only)
 * Every demo row has is_demo = true and visible "mẫu" labels; remove with db/purge-demo.sql before go-live.
 */
import { hash } from '@node-rs/argon2';
import { createDb, createPool, type Db } from '@neon/db';
import { randomBytes, randomUUID } from 'node:crypto';

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

type Node = {
  kind: 'level' | 'grade' | 'topic' | 'exam_type';
  slug: string;
  name: string;
  children?: Node[];
};
const TAXONOMY: Node[] = [
  {
    kind: 'level',
    slug: 'thcs',
    name: 'THCS',
    children: [8, 9].map((g) => ({ kind: 'grade' as const, slug: `lop-${g}`, name: `Lớp ${g}` })),
  },
  {
    kind: 'level',
    slug: 'thpt',
    name: 'THPT',
    children: [10, 11, 12].map((g) => ({
      kind: 'grade' as const,
      slug: `lop-${g}`,
      name: `Lớp ${g}`,
    })),
  },
  { kind: 'level', slug: 'on-thi', name: 'Ôn thi' },
  { kind: 'topic', slug: 'hoa-dai-cuong', name: 'Hóa đại cương' },
  { kind: 'topic', slug: 'hoa-vo-co', name: 'Hóa vô cơ' },
  { kind: 'topic', slug: 'hoa-huu-co', name: 'Hóa hữu cơ' },
  { kind: 'exam_type', slug: 'hsg', name: 'Học sinh giỏi' },
  { kind: 'exam_type', slug: 'vao-10-chuyen', name: 'Vào lớp 10 chuyên' },
  { kind: 'exam_type', slug: 'tot-nghiep-thpt', name: 'Tốt nghiệp THPT' },
];

export async function seedTaxonomy(db: Db): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const insert = async (n: Node, parentId: string | null, position: number, prefix: string) => {
    let q = db
      .selectFrom('taxonomyNodes')
      .select('id')
      .where('slug', '=', n.slug)
      .where('kind', '=', n.kind);
    q = parentId ? q.where('parentId', '=', parentId) : q.where('parentId', 'is', null);
    const existing = await q.executeTakeFirst();
    const id =
      existing?.id ??
      (
        await db
          .insertInto('taxonomyNodes')
          .values({ kind: n.kind, slug: n.slug, name: n.name, parentId, position })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    ids.set(prefix + n.slug, id);
    for (const [i, c] of (n.children ?? []).entries())
      await insert(c, id, i, `${prefix}${n.slug}/`);
  };
  for (const [i, n] of TAXONOMY.entries()) await insert(n, null, i, '');
  return ids;
}

const DEMO_USERS = [
  { key: 'admin', email: 'admin@neon.test', name: 'Quản trị mẫu', roles: ['admin'] },
  { key: 'finance', email: 'ketoan@neon.test', name: 'Kế toán mẫu', roles: ['finance'] },
  { key: 'editor', email: 'bientap@neon.test', name: 'Biên tập mẫu', roles: ['editor'] },
  { key: 'teacher', email: 'giaovien@neon.test', name: 'Giáo viên mẫu', roles: ['teacher'] },
  {
    key: 'student',
    email: 'hocsinh@neon.test',
    name: 'Học sinh mẫu',
    roles: ['student'],
    grade: 9,
  },
  { key: 'parent', email: 'phuhuynh@neon.test', name: 'Phụ huynh mẫu', roles: ['parent'] },
] as const;

interface DemoLesson {
  type: 'video' | 'document';
  title: string;
  free?: boolean;
  media?: string;
  body?: string;
}
interface DemoCourse {
  slug: string;
  title: string;
  summary: string;
  description: string;
  outcomes: string[];
  card: { tone: string; z: string; symbol: string; formula: string };
  tags: string[];
  price: bigint;
  listPrice: bigint | null;
  accessDays: number | null;
  sections: { title: string; lessons: DemoLesson[] }[];
}

const COURSES: DemoCourse[] = [
  {
    slug: 'chat-va-phan-ung-hoa-hoc-khoa-mau',
    title: 'Chất và phản ứng hóa học (khóa mẫu)',
    summary:
      'Khóa mẫu để thử luồng học: nhận biết phản ứng hóa học, định luật bảo toàn khối lượng, lập phương trình và tính theo mol.',
    description:
      'Đây là **khóa học mẫu** của môi trường thử nghiệm, dùng để kiểm tra luồng mua và học. Nội dung bài đọc là kiến thức chuẩn chương trình lớp 8, video là video mẫu.\n\nSau khóa học, bạn nhận biết được phản ứng hóa học qua hiện tượng, lập được phương trình và tính toán theo mol.',
    outcomes: [
      'Nhận biết phản ứng hóa học qua bốn dấu hiệu thường gặp',
      'Phát biểu và vận dụng định luật bảo toàn khối lượng',
      'Lập và cân bằng phương trình hóa học',
      'Chuyển đổi giữa khối lượng, lượng chất và thể tích khí',
    ],
    card: { tone: 'general', z: '1', symbol: 'H', formula: '2H₂ + O₂ → 2H₂O' },
    tags: ['thcs', 'thcs/lop-8', 'hoa-dai-cuong'],
    price: 490_000n,
    listPrice: 690_000n,
    accessDays: null,
    sections: [
      {
        title: 'Phản ứng hóa học',
        lessons: [
          {
            type: 'video',
            title: 'Dấu hiệu nhận biết phản ứng hóa học',
            free: true,
            media: 'dau-hieu-phan-ung',
          },
          {
            type: 'document',
            title: 'Định luật bảo toàn khối lượng',
            body: [
              '## Nội dung định luật',
              'Trong một phản ứng hóa học, **tổng khối lượng của các chất sản phẩm bằng tổng khối lượng của các chất tham gia phản ứng**.',
              '',
              'Với phản ứng tổng quát A + B → C + D, ta có: m(A) + m(B) = m(C) + m(D).',
              '',
              '## Giải thích',
              'Trong phản ứng hóa học chỉ có liên kết giữa các nguyên tử thay đổi. Số nguyên tử của mỗi nguyên tố được giữ nguyên, khối lượng mỗi nguyên tử không đổi, vì vậy tổng khối lượng được bảo toàn.',
              '',
              '## Ví dụ',
              'Đốt cháy hoàn toàn 2,4 g magie trong không khí thu được 4,0 g magie oxit:',
              '',
              '2Mg + O₂ → 2MgO',
              '',
              'Khối lượng oxi đã phản ứng: m(O₂) = 4,0 − 2,4 = 1,6 g.',
            ].join('\n'),
          },
          {
            type: 'video',
            title: 'Lập và cân bằng phương trình hóa học',
            media: 'can-bang-phuong-trinh',
          },
        ],
      },
      {
        title: 'Mol và tính toán hóa học',
        lessons: [
          { type: 'video', title: 'Mol và khối lượng mol', media: 'mol-va-khoi-luong' },
          {
            type: 'document',
            title: 'Bài tập: chuyển đổi khối lượng, lượng chất, thể tích',
            body: [
              '## Công thức',
              '- n = m / M (mol), với m là khối lượng (g), M là khối lượng mol (g/mol).',
              '- Ở điều kiện chuẩn (25 °C, 1 bar): V = n × 24,79 (L).',
              '',
              '## Bài 1',
              'Tính số mol có trong 11,2 g sắt (Fe = 56).',
              '',
              '**Lời giải:** n(Fe) = 11,2 / 56 = 0,2 mol.',
              '',
              '## Bài 2',
              'Tính thể tích của 0,5 mol khí CO₂ ở điều kiện chuẩn.',
              '',
              '**Lời giải:** V = 0,5 × 24,79 = 12,395 L.',
            ].join('\n'),
          },
        ],
      },
    ],
  },
  {
    slug: 'kim-loai-kiem-va-hop-chat-khoa-mau',
    title: 'Kim loại kiềm và hợp chất (khóa mẫu)',
    summary:
      'Khóa mẫu THPT: tính chất của kim loại kiềm, phản ứng với nước và các hợp chất quan trọng của natri.',
    description:
      'Đây là **khóa học mẫu** của môi trường thử nghiệm. Khóa có thời hạn truy cập 365 ngày để thử luồng cộng dồn hạn khi mua lại.',
    outcomes: [
      'Giải thích tính khử mạnh của kim loại kiềm từ cấu hình electron',
      'Viết phương trình phản ứng của kim loại kiềm với nước, oxi, phi kim',
      'Nêu tính chất và ứng dụng của NaOH, NaHCO₃, Na₂CO₃',
    ],
    card: { tone: 'inorg', z: '11', symbol: 'Na', formula: '2Na + 2H₂O → 2NaOH + H₂' },
    tags: ['thpt', 'thpt/lop-12', 'hoa-vo-co'],
    price: 690_000n,
    listPrice: null,
    accessDays: 365,
    sections: [
      {
        title: 'Kim loại kiềm',
        lessons: [
          {
            type: 'video',
            title: 'Kim loại kiềm tác dụng với nước',
            free: true,
            media: 'kim-loai-kiem-nuoc',
          },
          {
            type: 'document',
            title: 'Vị trí, cấu tạo và tính chất',
            body: [
              '## Vị trí và cấu hình electron',
              'Kim loại kiềm thuộc nhóm IA gồm Li, Na, K, Rb, Cs (và Fr phóng xạ). Lớp ngoài cùng có **1 electron** (ns¹), dễ nhường để tạo ion M⁺.',
              '',
              '## Tính chất hóa học',
              'Kim loại kiềm có tính khử rất mạnh, tăng dần từ Li đến Cs.',
              '',
              '- Với nước: 2M + 2H₂O → 2MOH + H₂↑',
              '- Với oxi: 4Na + O₂ → 2Na₂O',
              '- Với clo: 2Na + Cl₂ → 2NaCl',
              '',
              '## Bảo quản',
              'Do phản ứng mạnh với nước và oxi trong không khí, kim loại kiềm được ngâm trong dầu hỏa.',
            ].join('\n'),
          },
        ],
      },
      {
        title: 'Hợp chất của natri',
        lessons: [
          {
            type: 'document',
            title: 'NaOH, NaHCO₃ và Na₂CO₃',
            body: [
              '## Natri hiđroxit (NaOH)',
              'Chất rắn, tan nhiều trong nước và tỏa nhiệt. Là bazơ mạnh: NaOH + HCl → NaCl + H₂O.',
              '',
              '## Natri hiđrocacbonat (NaHCO₃)',
              'Bị nhiệt phân: 2NaHCO₃ → Na₂CO₃ + CO₂↑ + H₂O. Có tính lưỡng tính, dùng làm bột nở và thuốc giảm đau dạ dày.',
              '',
              '## Natri cacbonat (Na₂CO₃)',
              'Muối của axit yếu, dung dịch có môi trường kiềm. Dùng trong công nghiệp thủy tinh, xà phòng.',
            ].join('\n'),
          },
        ],
      },
    ],
  },
];

export async function seedDemo(db: Db, tax: Map<string, string>, password: string): Promise<void> {
  const exists = await db
    .selectFrom('users')
    .select('id')
    .where('email', '=', 'admin@neon.test')
    .executeTakeFirst();
  if (exists) {
    console.log('demo data already present, skipping');
    return;
  }
  const passwordHash = await hash(password, ARGON);
  await db.transaction().execute(async (tx) => {
    const users = new Map<string, string>();
    for (const u of DEMO_USERS) {
      const row = await tx
        .insertInto('users')
        .values({
          email: u.email,
          displayName: u.name,
          passwordHash,
          status: 'active',
          emailVerifiedAt: new Date(),
          isDemo: true,
          grade: 'grade' in u ? u.grade : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      users.set(u.key, row.id);
      await tx
        .insertInto('userRoles')
        .values(u.roles.map((role) => ({ userId: row.id, role })))
        .execute();
    }
    // Parent and student are linked, so the parent can buy for the child (BR-PAY-14).
    await tx
      .insertInto('familyLinks')
      .values({
        parentId: users.get('parent')!,
        childId: users.get('student')!,
        status: 'active',
        confirmedAt: new Date(),
      })
      .execute();

    const media = new Map<string, string>();
    for (const slug of [
      'dau-hieu-phan-ung',
      'can-bang-phuong-trinh',
      'kim-loai-kiem-nuoc',
      'mol-va-khoi-luong',
    ]) {
      const m = await tx
        .insertInto('mediaAssets')
        .values({
          provider: 'demo',
          providerAssetId: slug,
          status: 'ready',
          durationSeconds: 40,
          uploadedBy: users.get('teacher')!,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      media.set(slug, m.id);
    }

    for (const c of COURSES) {
      const course = await tx
        .insertInto('courses')
        .values({
          slug: c.slug,
          status: 'published',
          createdBy: users.get('teacher')!,
          isDemo: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const version = await tx
        .insertInto('courseVersions')
        .values({
          courseId: course.id,
          versionNo: 1,
          state: 'published',
          title: c.title,
          summary: c.summary,
          descriptionMd: c.description,
          outcomes: c.outcomes,
          card: JSON.stringify(c.card),
          publishedAt: new Date(),
          reviewedBy: users.get('editor')!,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .updateTable('courses')
        .set({ currentVersionId: version.id })
        .where('id', '=', course.id)
        .execute();
      await tx
        .insertInto('courseAuthors')
        .values({ courseId: course.id, userId: users.get('teacher')! })
        .execute();
      await tx
        .insertInto('courseTaxonomy')
        .values(c.tags.map((t) => ({ courseId: course.id, nodeId: tax.get(t)! })))
        .execute();
      for (const [si, s] of c.sections.entries()) {
        const section = await tx
          .insertInto('sections')
          .values({ courseVersionId: version.id, title: s.title, position: si })
          .returning('id')
          .executeTakeFirstOrThrow();
        await tx
          .insertInto('lessons')
          .values(
            s.lessons.map((l, li) => ({
              sectionId: section.id,
              lessonKey: randomUUID(),
              type: l.type,
              title: l.title,
              position: li,
              isFreePreview: !!l.free,
              requireComplete: true,
              mediaAssetId: l.media ? media.get(l.media)! : null,
              bodyMd: l.body ?? null,
            })),
          )
          .execute();
      }
      const product = await tx
        .insertInto('products')
        .values({
          type: 'course',
          name: c.title.replace(' (khóa mẫu)', ''),
          status: 'active',
          accessDays: c.accessDays,
          isDemo: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('productItems')
        .values({ productId: product.id, itemType: 'course', itemId: course.id })
        .execute();
      await tx
        .insertInto('prices')
        .values({
          productId: product.id,
          amount: c.price,
          listAmount: c.listPrice,
          createdBy: users.get('finance')!,
          reason: 'Giá mẫu cho môi trường thử',
        })
        .execute();
    }

    // Clearly fake receiving account (BR-PAY-18). Never point demo QR codes at a real account.
    await tx
      .insertInto('bankAccounts')
      .values({
        bankBin: '970436',
        bankName: 'Tài khoản mẫu (không chuyển tiền thật)',
        accountNo: '000000000000',
        accountName: 'TAI KHOAN MAU KHONG CHUYEN TIEN',
        isActive: true,
      })
      .execute();
    await tx
      .insertInto('coupons')
      .values({ code: 'NEONTHU10', kind: 'percent', value: 10n, maxUses: 100, perUserLimit: 1 })
      .execute();
  });
  console.log('demo data created');
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'taxonomy';
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  if (mode === 'demo' && process.env.APP_ENV === 'production')
    throw new Error('Refusing to seed demo data in production');
  const pool = createPool(url, 2);
  const db = createDb(pool);
  try {
    const tax = await seedTaxonomy(db);
    console.log(`taxonomy ready (${tax.size} nodes)`);
    if (mode === 'demo') {
      const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString('base64url');
      await seedDemo(db, tax, password);
      if (!process.env.DEMO_PASSWORD)
        console.log(`demo password for all *@neon.test accounts: ${password}`);
    }
  } finally {
    await db.destroy();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
