import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AccountService } from './account.service';
import { ContactService, contactSchema, verifySchema } from './contact.service';

const code = z.object({ code: z.string().trim().min(6).max(12) }).strict();
const disable = z.object({ password: z.string().min(1).max(128), code: z.string().trim().min(6).max(12) }).strict();
const del = z.object({ password: z.string().min(1).max(128), confirm: z.literal('DELETE') }).strict();
const payee = z.object({
  legalName: z.string().trim().min(2).max(120), country: z.string().trim().length(2), residency: z.enum(['resident', 'non_resident']),
  taxId: z.string().trim().min(4).max(40).optional(), noTaxIdReason: z.string().trim().min(5).max(200).optional(),
  method: z.enum(['mobile_money', 'bank', 'paystack']), provider: z.string().trim().min(2).max(60).optional(), account: z.string().trim().regex(/^[\d\s+-]{6,24}$/, 'Digits only').optional(),
}).strict();

@Controller('account')
export class AccountController {
  constructor(private readonly a: AccountService, private readonly contact: ContactService) {}

  @Get('contact') getContact(@CurrentUser() u: AuthUser) { return this.contact.get(u.id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Put('contact')
  setContact(@CurrentUser() u: AuthUser, @Body(new ZodPipe(contactSchema)) d: any, @Ip() ip: string) { return this.contact.update(u.id, d, ip); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('contact/phone/send') sendCode(@CurrentUser() u: AuthUser) { return this.contact.sendPhoneCode(u.id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('contact/phone/verify')
  verifyPhone(@CurrentUser() u: AuthUser, @Body(new ZodPipe(verifySchema)) d: { code: string }, @Ip() ip: string) { return this.contact.verifyPhone(u.id, d.code, ip); }


  @Get('mfa') mfa(@CurrentUser() u: AuthUser) { return this.a.mfaStatus(u.id); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('mfa/setup') setup(@CurrentUser() u: AuthUser) { return this.a.mfaSetup(u.id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('mfa/enable') enable(@CurrentUser() u: AuthUser, @Body(new ZodPipe(code)) d: any) { return this.a.mfaEnable(u.id, d.code); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('mfa/disable') off(@CurrentUser() u: AuthUser, @Body(new ZodPipe(disable)) d: any) { return this.a.mfaDisable(u.id, d.password, d.code); }

  @Get('payee') payee(@CurrentUser() u: AuthUser) { return this.a.payee(u.id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Put('payee') save(@CurrentUser() u: AuthUser, @Body(new ZodPipe(payee)) d: any) { return this.a.savePayee(u.id, d); }
  @Roles('platform_admin') @Get('payee/:userId/reveal') reveal(@CurrentUser() u: AuthUser, @Param('userId', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.a.revealPayee(u.id, id, ip); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Get('export') export(@CurrentUser() u: AuthUser) { return this.a.export(u.id); }
  @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(200) @Post('delete') delete(@CurrentUser() u: AuthUser, @Body(new ZodPipe(del)) d: any, @Ip() ip: string) { return this.a.deleteMe(u.id, d.password, ip); }
  @Roles('parent') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('children/:id/delete') child(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.a.deleteChild(u.id, id, ip); }
}
