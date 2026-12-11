/** Remove Vietnamese diacritics and map đ/Đ to D (bank transfer content is ASCII only). */
export function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** URL slug from a Vietnamese title: "Hóa 9 nâng cao" -> "hoa-9-nang-cao". */
export function slugify(input: string, maxLength = 80): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}
