/* eslint-disable @typescript-eslint/no-require-imports */
import { createHmac } from 'node:crypto';
import {
  MomoGateway,
  momoCreateSignature,
  momoParseIpn,
  momoVerifyIpn,
  payosCreateSignature,
  payosDataSignature,
  payosParseWebhook,
  payosVerifyWebhook,
  VnpayGateway,
  vnpayParseIpn,
  vnpaySign,
  vnpayVerify,
  vnTime,
} from './gateways';

// Reference implementation from the official payOS SDK (test-only dependency).
const {
  createSignatureFromObj,
  createSignatureOfPaymentRequest,
} = require('@payos/node/lib/utils/create-signature');

describe('PAY-03/04 VNPay', () => {
  const cfg = {
    tmnCode: 'TESTCODE',
    hashSecret: 'SECRETKEY123',
    payUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    apiUrl: '',
  };

  it('formats Vietnam time as yyyyMMddHHmmss (GMT+7)', () => {
    expect(vnTime(new Date('2026-12-11T17:30:05Z'))).toBe('20261212003005');
  });

  it('builds a payment URL whose hash covers every sorted parameter (HMAC-SHA512)', async () => {
    const { checkoutUrl } = await new VnpayGateway(cfg).create({
      ref: 'DH1042A1',
      amount: 890_000n,
      orderCode: 'DH-1042',
      description: 'Thanh toan don DH1042',
      returnUrl: 'https://neon.test/don-hang/DH-1042',
      ipnUrl: '',
      ip: '1.2.3.4',
      expiresAt: new Date(Date.now() + 900_000),
    });
    const url = new URL(checkoutUrl);
    expect(url.origin + url.pathname).toBe(cfg.payUrl);
    expect(url.searchParams.get('vnp_Amount')).toBe('89000000');
    const qs = checkoutUrl.split('?')[1]!;
    const hash = url.searchParams.get('vnp_SecureHash')!;
    const signed = qs.slice(0, qs.indexOf('&vnp_SecureHash='));
    // Keys in the URL are sorted and spaces are '+', exactly as the hashed string.
    expect(signed).toContain('vnp_OrderInfo=Thanh+toan+don+DH1042');
    expect(createHmac('sha512', cfg.hashSecret).update(signed).digest('hex')).toBe(hash);
    // And the IPN verifier accepts the same parameters after URL decoding.
    const query = Object.fromEntries(url.searchParams.entries());
    expect(vnpayVerify(query, cfg.hashSecret)).toBe(true);
  });

  it('rejects a tampered amount (BR-PAY-22)', () => {
    const params = {
      vnp_Amount: '89000000',
      vnp_TxnRef: 'DH1042A1',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
    };
    const query = { ...params, vnp_SecureHash: vnpaySign(params, cfg.hashSecret) };
    expect(vnpayVerify(query, cfg.hashSecret)).toBe(true);
    expect(vnpayVerify({ ...query, vnp_Amount: '100' }, cfg.hashSecret)).toBe(false);
    expect(vnpayParseIpn(query)).toMatchObject({
      ref: 'DH1042A1',
      amount: 890_000n,
      success: true,
    });
  });
});

describe('PAY-03/04 MoMo', () => {
  const cfg = {
    partnerCode: 'MOMO',
    accessKey: 'F8BBA842ECF85',
    secretKey: 'K951B6PE1waDMi640xX08PD3vg6EkVlz',
    endpoint: 'https://test-payment.momo.vn',
  };

  it('signs the create request with the documented key order', () => {
    const b = {
      amount: '50000',
      extraData: '',
      ipnUrl: 'https://x/ipn',
      orderId: 'R1',
      orderInfo: 'pay',
      redirectUrl: 'https://x/r',
      requestId: 'R1',
      requestType: 'captureWallet',
    };
    const raw =
      'accessKey=F8BBA842ECF85&amount=50000&extraData=&ipnUrl=https://x/ipn&orderId=R1&orderInfo=pay&partnerCode=MOMO&redirectUrl=https://x/r&requestId=R1&requestType=captureWallet';
    expect(momoCreateSignature(cfg, b)).toBe(
      createHmac('sha256', cfg.secretKey).update(raw).digest('hex'),
    );
  });

  it('verifies the IPN signature and parses the result', () => {
    const ipn: Record<string, unknown> = {
      partnerCode: 'MOMO',
      orderId: 'R1',
      requestId: 'R1',
      amount: 50000,
      orderInfo: 'pay',
      orderType: 'momo_wallet',
      transId: 4088878653,
      resultCode: 0,
      message: 'Successful.',
      payType: 'qr',
      responseTime: 1721720663942,
      extraData: '',
    };
    const raw =
      'accessKey=F8BBA842ECF85&amount=50000&extraData=&message=Successful.&orderId=R1&orderInfo=pay&orderType=momo_wallet&partnerCode=MOMO&payType=qr&requestId=R1&responseTime=1721720663942&resultCode=0&transId=4088878653';
    ipn.signature = createHmac('sha256', cfg.secretKey).update(raw).digest('hex');
    expect(momoVerifyIpn(ipn, cfg)).toBe(true);
    expect(momoVerifyIpn({ ...ipn, amount: 1 }, cfg)).toBe(false);
    expect(momoParseIpn(ipn)).toMatchObject({
      ref: 'R1',
      amount: 50000n,
      success: true,
      providerTxnId: '4088878653',
    });
  });

  it('reads payUrl from a successful create response', async () => {
    const fake = (async () => ({
      json: async () => ({ resultCode: 0, payUrl: 'https://test-payment.momo.vn/pay/x' }),
    })) as unknown as typeof fetch;
    const r = await new MomoGateway(cfg).create(
      {
        ref: 'R1',
        amount: 50_000n,
        orderCode: 'DH-1',
        description: 'pay',
        returnUrl: 'https://x/r',
        ipnUrl: 'https://x/ipn',
        ip: '1.1.1.1',
        expiresAt: new Date(),
      },
      fake,
    );
    expect(r.checkoutUrl).toBe('https://test-payment.momo.vn/pay/x');
  });
});

describe('PAY-03/04 payOS (cross-checked with the official SDK)', () => {
  const key = '1a54716c8f0efb2744fb28b6e38b25da7f67a925d98bc1c18bd8faaecadd7675';

  it('create-link signature equals the SDK', () => {
    const d = {
      amount: 2000,
      cancelUrl: 'https://neon.test/c',
      description: 'DH1042',
      orderCode: 100001,
      returnUrl: 'https://neon.test/r',
    };
    expect(payosCreateSignature(d, key)).toBe(createSignatureOfPaymentRequest(d, key));
  });

  it('webhook data signature equals the SDK, including nulls', () => {
    const data = {
      orderCode: 100001,
      amount: 2000,
      description: 'DH1042',
      accountNumber: '12345678',
      reference: 'TF230204212323',
      transactionDateTime: '2026-12-12 18:25:00',
      currency: 'VND',
      paymentLinkId: 'abc',
      code: '00',
      desc: 'Thành công',
      counterAccountBankId: '',
      counterAccountBankName: null,
      counterAccountName: null,
      counterAccountNumber: null,
      virtualAccountName: null,
      virtualAccountNumber: '',
    };
    const sig = createSignatureFromObj(data, key);
    expect(payosDataSignature(data, key)).toBe(sig);
    const body = { code: '00', desc: 'success', success: true, data, signature: sig };
    expect(payosVerifyWebhook(body, key)).toBe(true);
    expect(payosVerifyWebhook({ ...body, data: { ...data, amount: 1 } }, key)).toBe(false);
    expect(payosParseWebhook(body)).toMatchObject({
      ref: '100001',
      amount: 2000n,
      success: true,
      providerTxnId: 'TF230204212323',
    });
  });
});
