import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { ChildrenService } from './children.service';
import {
  CreateChildDto,
  ResetChildPasswordDto,
  createChildSchema,
  resetChildPasswordSchema,
} from './children.schemas';

@Roles('parent')
@Controller('children')
export class ChildrenController {
  constructor(private readonly children: ChildrenService) {}

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createChildSchema)) dto: CreateChildDto,
    @Ip() ip: string,
  ) {
    return this.children.create(user.id, dto, ip);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.children.list(user.id);
  }

  @HttpCode(204)
  @Post(':id/password')
  async resetPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(resetChildPasswordSchema)) dto: ResetChildPasswordDto,
    @Ip() ip: string,
  ) {
    await this.children.resetPassword(user.id, id, dto.password, ip);
  }
}
