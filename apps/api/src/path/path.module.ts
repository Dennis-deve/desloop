import { Global, Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { PathController } from './path.controller';
import { PathService } from './path.service';

@Global()
@Module({ imports: [ContentModule], controllers: [PathController], providers: [PathService], exports: [PathService] })
export class PathModule {}
