import { BadGatewayException, Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../config';

export interface PaystackTransaction {
  id: number | string;
  status: string; // 'success' | 'failed' | 'abandoned' | ...
  reference: string;
  amount: number; // minor units
  currency: string;
}

@Injectable()
export class PaystackClient {
  private readonly log = new Logger(PaystackClient.name);
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  get enabled(): boolean {
    return !!this.cfg.paystackSecretKey;
  }

  /** Paystack signs the raw request body with HMAC-SHA512 using the secret key. */
  validSignature(rawBody: Buffer | undefined, signature: string | undefined): boolean {
    if (!this.enabled || !rawBody || !signature) return false;
    const expected = createHmac('sha512', this.cfg.paystackSecretKey).update(rawBody).digest();
    let given: Buffer;
    try {
      given = Buffer.from(signature, 'hex');
    } catch {
      return false;
    }
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  async initialize(input: { email: string; amountMinor: number; currency: string; reference: string; metadata: Record<string, unknown>; split?: { subaccount: string; flatFeeMinor: number } }): Promise<{ authorizationUrl: string }> {
    const data = await this.call<{ authorization_url: string }>('POST', '/transaction/initialize', {
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: input.reference,
      callback_url: this.cfg.billingCallbackUrl || undefined,
      channels: ['mobile_money', 'card'], // mobile money first for Ghana; Paystack only shows what the account has enabled
      metadata: input.metadata,
      // Split payment: desloop's flat fee stays with us, the rest settles to the seller. The seller bears Paystack's own processing fee.
      ...(input.split ? { subaccount: input.split.subaccount, transaction_charge: input.split.flatFeeMinor, bearer: 'subaccount' } : {}),
    });
    if (!data.authorization_url) throw new BadGatewayException('The payment provider gave an unexpected answer');
    return { authorizationUrl: data.authorization_url };
  }

  async banks(): Promise<{ name: string; code: string }[]> {
    const data = await this.call<{ name: string; code: string }[]>('GET', '/bank?country=ghana');
    return (Array.isArray(data) ? data : []).map((b) => ({ name: b.name, code: b.code }));
  }

  /** The seller's bank details go straight to Paystack. We keep only the subaccount code that comes back. */
  async createSubaccount(input: { businessName: string; bankCode: string; accountNumber: string }): Promise<{ subaccountCode: string }> {
    const data = await this.call<{ subaccount_code: string }>('POST', '/subaccount', {
      business_name: input.businessName, settlement_bank: input.bankCode, account_number: input.accountNumber, percentage_charge: 0,
    });
    if (!data.subaccount_code) throw new BadGatewayException('The payment provider gave an unexpected answer');
    return { subaccountCode: data.subaccount_code };
  }

  verify(reference: string): Promise<PaystackTransaction> {
    return this.call<PaystackTransaction>('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.cfg.paystackBaseUrl + path, {
        method,
        headers: { authorization: `Bearer ${this.cfg.paystackSecretKey}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      this.log.warn(`Paystack unreachable: ${(err as Error).message}`);
      throw new BadGatewayException('The payment provider could not be reached. Please try again.');
    }
    const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
    if (!res.ok || !json?.status || !json.data) {
      this.log.warn(`Paystack ${method} ${path} failed: ${res.status} ${json?.message ?? ''}`);
      throw new BadGatewayException('The payment provider refused the request. Please try again.');
    }
    return json.data;
  }
}
