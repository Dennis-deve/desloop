import { Module } from '@nestjs/common';
import { OlympiadsController } from './olympiads.controller';
import { OlympiadsService } from './olympiads.service';

@Module({ controllers: [OlympiadsController], providers: [OlympiadsService] })
export class OlympiadsModule {}
