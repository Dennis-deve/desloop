import { Controller, Get, Headers, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ContentService } from './content.service';

@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get('catalog')
  async catalog(@CurrentUser() u: AuthUser) {
    return this.content.catalog(u.id);
  }

  @Get('lessons/:id')
  async lesson(@CurrentUser() u: AuthUser, @Param('id') id: string, @Headers('if-none-match') inm: string | undefined, @Res({ passthrough: true }) res: Response) {
    const { lesson, etag } = await this.content.lesson(id, u.id);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');
    if (inm === etag) {
      res.status(304);
      return;
    }
    return lesson;
  }
}
