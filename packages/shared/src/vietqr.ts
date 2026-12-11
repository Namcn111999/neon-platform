/**
 * VietQR (NAPAS 247) payload on top of EMVCo Merchant Presented QR.
 * Field layout checked against the EMVCo MPM spec and a NAPAS reference payload
 * ("...38530010A0000007270123000697041601092245284790208QRIBFTTA5303704..."):
 *  00 payload format "01", 01 initiation "12" (dynamic, has amount),
 *  38 { 00 GUID "A000000727", 01 { 00 bank BIN, 01 account no }, 02 service "QRIBFTTA" (to account) },
 *  53 currency "704", 54 amount, 58 country "VN", 62 { 08 purpose of transaction },
 *  63 CRC-16/CCITT-FALSE over everything up to and including "6304".
 * BR-PAY-18: the QR carries exactly the order amount and generated content.
 */
function tlv(id: string, value: string): string {
  if (value.length > 99) throw new Error(`EMV field ${id} too long`);
  return `${id}${value.length.toString().padStart(2, '0')}${value}`;
}

export function crc16ccitt(input: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface VietQrInput {
  bankBin: string;
  accountNo: string;
  amount: bigint;
  content: string;
}

export function buildVietQrPayload({ bankBin, accountNo, amount, content }: VietQrInput): string {
  if (!/^[0-9]{6}$/.test(bankBin)) throw new Error('Bank BIN must be 6 digits');
  if (!/^[0-9]{6,19}$/.test(accountNo)) throw new Error('Account number must be 6-19 digits');
  if (amount <= 0n) throw new Error('Amount must be positive');
  if (!/^[A-Z0-9 ]{1,50}$/.test(content)) throw new Error('Content must be upper case ASCII');
  const beneficiary = tlv('00', bankBin) + tlv('01', accountNo);
  const merchant = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', merchant) +
    tlv('53', '704') +
    tlv('54', amount.toString()) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', content)) +
    '6304';
  return body + crc16ccitt(body);
}
