import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { rollbackSchema, GenerateDto, generateSchema, RejectDto, rejectSchema, SaveDto, saveSchema } from './studio.schemas';
import { StudioService } from './studio.service';

@Roles('platform_admin')
@Controller('studio')
export class StudioController {
  constructor(private readonly studio: StudioService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(201)
  @Post('generate')
  generate(@CurrentUser() u: AuthUser, @Body(new ZodPipe(generateSchema)) dto: GenerateDto, @Ip() ip: string) {
    return this.studio.generate(u.id, dto, ip);
  }

  @Post('drafts')
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(saveSchema)) dto: SaveDto, @Ip() ip: string) {
    return this.studio.create(u.id, dto.content, ip);
  }

  @Get('drafts')
  list() {
    return this.studio.list();
  }

  @Get('drafts/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.studio.get(id);
  }

  @Put('drafts/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(saveSchema)) dto: SaveDto, @Ip() ip: string) {
    return this.studio.update(u.id, id, dto.content, ip);
  }

  @HttpCode(200)
  @Post('drafts/:id/submit')
  submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.studio.submit(u.id, id, ip);
  }

  @Get('lessons')
  lessons() {
    return this.studio.publishedLessons();
  }

  @Get('lessons/:id/versions')
  versions(@Param('id') id: string) {
    return this.studio.lessonVersions(id);
  }

  @HttpCode(200)
  @Post('lessons/:id/rollback')
  rollback(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(rollbackSchema)) dto: { versionId: number; reason: string }, @Ip() ip: string) {
    return this.studio.rollback(u.id, id, dto.versionId, dto.reason, ip);
  }

  @HttpCode(200)
  @Post('drafts/:id/approve')
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.studio.approve(u.id, id, ip);
  }

  @HttpCode(200)
  @Post('drafts/:id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(rejectSchema)) dto: RejectDto, @Ip() ip: string) {
    return this.studio.reject(u.id, id, dto.note, ip);
  }
}
