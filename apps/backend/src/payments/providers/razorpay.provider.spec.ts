import * as crypto from 'crypto';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { RazorpayProvider } from './razorpay.provider';

describe('RazorpayProvider webhook & return verification (AUTHZ-22)', () => {
  const provider = new RazorpayProvider();
  const origWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const origKeySecret = process.env.RAZORPAY_KEY_SECRET;

  afterEach(() => {
    if (origWebhookSecret === undefined) {
      delete process.env.RAZORPAY_WEBHOOK_SECRET;
    } else {
      process.env.RAZORPAY_WEBHOOK_SECRET = origWebhookSecret;
    }
    if (origKeySecret === undefined) {
      delete process.env.RAZORPAY_KEY_SECRET;
    } else {
      process.env.RAZORPAY_KEY_SECRET = origKeySecret;
    }
  });

  it('fails closed when RAZORPAY_WEBHOOK_SECRET is missing or blank', () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const body = Buffer.from(JSON.stringify({ event: 'payment_link.paid' }));
    const forgedSig = crypto
      .createHmac('sha256', '')
      .update(body)
      .digest('hex');

    expect(() => provider.verifyWebhook(body, forgedSig)).toThrow(
      ServiceUnavailableException,
    );

    process.env.RAZORPAY_WEBHOOK_SECRET = '   ';
    expect(() => provider.verifyWebhook(body, forgedSig)).toThrow(
      ServiceUnavailableException,
    );
  });

  it('accepts valid webhook signatures and rejects forged ones when configured', () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test-webhook-secret-123';
    const body = Buffer.from(
      JSON.stringify({
        event: 'payment_link.paid',
        payload: { payment_link: { entity: { id: 'plink_123' } } },
      }),
    );
    const validSig = crypto
      .createHmac('sha256', 'test-webhook-secret-123')
      .update(body)
      .digest('hex');

    expect(provider.verifyWebhook(body, validSig)).toEqual({
      event: 'payment_link.paid',
      status: 'paid',
      linkId: 'plink_123',
      paymentId: undefined,
    });

    expect(() => provider.verifyWebhook(body, 'deadbeef')).toThrow(
      UnauthorizedException,
    );
  });

  it('fails closed in verifyReturn when RAZORPAY_KEY_SECRET is unset', () => {
    delete process.env.RAZORPAY_KEY_SECRET;
    const forgedSig = crypto
      .createHmac('sha256', '')
      .update('plink_1|ref_1|paid|pay_1')
      .digest('hex');

    expect(() =>
      provider.verifyReturn({
        razorpay_payment_link_id: 'plink_1',
        razorpay_payment_link_reference_id: 'ref_1',
        razorpay_payment_link_status: 'paid',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: forgedSig,
      }),
    ).toThrow(ServiceUnavailableException);
  });

  it('fails closed in verifyOrderPayment when RAZORPAY_KEY_SECRET is missing or blank', () => {
    delete process.env.RAZORPAY_KEY_SECRET;
    const forgedSig = crypto
      .createHmac('sha256', '')
      .update('order_1|pay_1')
      .digest('hex');

    expect(() =>
      provider.verifyOrderPayment('order_1', 'pay_1', forgedSig),
    ).toThrow(ServiceUnavailableException);

    process.env.RAZORPAY_KEY_SECRET = '   ';
    expect(() =>
      provider.verifyOrderPayment('order_1', 'pay_1', forgedSig),
    ).toThrow(ServiceUnavailableException);

    process.env.RAZORPAY_KEY_SECRET = 'test-key-secret-123';
    const validSig = crypto
      .createHmac('sha256', 'test-key-secret-123')
      .update('order_1|pay_1')
      .digest('hex');
    expect(provider.verifyOrderPayment('order_1', 'pay_1', validSig)).toBe(
      true,
    );
    expect(provider.verifyOrderPayment('order_1', 'pay_1', forgedSig)).toBe(
      false,
    );
  });
});
