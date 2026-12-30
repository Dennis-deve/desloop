import { Global, Module } from '@nestjs/common';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { ContactService } from './contact.service';

@Global()
@Module({ controllers: [AccountController], providers: [AccountService, ContactService], exports: [AccountService, ContactService] })
export class AccountModule {}
