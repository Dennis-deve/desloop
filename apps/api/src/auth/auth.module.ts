import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { APP_CONFIG, AppConfig } from '../config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SsoController } from './sso.controller';
import { SsoService } from './sso.service';
import { JwtAuthGuard, RolesGuard } from './guards';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => ({
        secret: cfg.jwtSecret,
        signOptions: { algorithm: 'HS256', expiresIn: cfg.accessTtlSeconds, issuer: cfg.jwtIssuer },
        verifyOptions: { algorithms: ['HS256'], issuer: cfg.jwtIssuer },
      }),
    }),
  ],
  controllers: [AuthController, SsoController],
  providers: [AuthService, SsoService, JwtAuthGuard, RolesGuard],
  exports: [JwtAuthGuard, RolesGuard, JwtModule],
})
export class AuthModule {}
