import { RequiresModule } from '../modules/requires-module';
import { Body, Controller, Get, Headers, HttpCode, Ip, Post, Req, UnauthorizedException } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { BillingService } from './billing.service';
import { CheckoutDto, VerifyDto, checkoutSchema, verifySchema } from './billing.schemas';
import { PaystackClient } from './paystack.client';

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService, private readonly paystack: PaystackClient) {}

  @RequiresModule('billing') @Roles('parent', 'student') @Get('plans')
  plans() {
    return this.billing.plans();
  }

  @RequiresModule('billing') @Roles('parent', 'student') @Get('status')
  status(@CurrentUser() u: AuthUser) {
    return this.billing.status(u.id);
  }

  @RequiresModule('billing') @Roles('parent', 'student') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('checkout')
  checkout(@CurrentUser() u: AuthUser, @Body(new ZodPipe(checkoutSchema)) dto: CheckoutDto, @Ip() ip: string) {
    return this.billing.checkout(u.id, dto.planId, ip);
  }

  @RequiresModule('billing') @Roles('parent', 'student') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post('verify')
  verify(@CurrentUser() u: AuthUser, @Body(new ZodPipe(verifySchema)) dto: VerifyDto) {
    return this.billing.verify(u.id, dto.reference);
  }

  /** Called by Paystack, not by a signed-in user. The signature is the only credential. */
  @Public() @SkipThrottle() @HttpCode(200) @Post('webhook')
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Headers('x-paystack-signature') signature: string | undefined, @Ip() ip: string) {
    if (!this.paystack.validSignature(req.rawBody, signature)) {
      await this.billing.rejectedWebhook(ip);
      throw new UnauthorizedException();
    }
    await this.billing.handleWebhook(req.body);
    return { received: true };
  }
}
