import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { EnvironmentService } from '../environment/environment.service';
import { EnvironmentModule } from '../environment/environment.module';
import { createRetryStrategy, parseRedisUrl } from '../../common/helpers';
import {
  AUTH_THROTTLER,
  AI_CHAT_THROTTLER,
  OAUTH_REGISTER_THROTTLER,
  OAUTH_TOKEN_THROTTLER,
  OAUTH_AUTHORIZE_THROTTLER,
  SIEM_TEST_THROTTLER,
  UNFURL_THROTTLER,
  CLOUD_EMAIL_THROTTLER,
  BASE_FORM_SUBMIT_THROTTLER,
  BASE_FORM_INFO_THROTTLER,
  MICROSOFT_GRAPH_THROTTLER,
  UNSPLASH_THROTTLER,
  TEMPLATE_USE_THROTTLER,
  LINK_PREVIEW_THROTTLER,
  LOGIN_ACCOUNT_THROTTLER,
} from './throttler-names';
import {
  LOGIN_ACCOUNT_LIMIT,
  LOGIN_WINDOW_MS,
  isLoginGuardPaused,
  loginAccountTracker,
  lt4ThrottleKey,
} from '../../lt4/login-guard/login-limits';
import Redis from 'ioredis';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [EnvironmentModule],
      useFactory: (environmentService: EnvironmentService) => {
        const redisConfig = parseRedisUrl(environmentService.getRedisUrl());

        return {
          throttlers: [
            // LT4-Fork: lesbare Schlüssel (IP gezielt freigeben) und Pause über Einstellungen > Sicherheit.
            {
              name: AUTH_THROTTLER,
              ttl: 60_000,
              limit: 10,
              skipIf: () => isLoginGuardPaused(),
              generateKey: lt4ThrottleKey,
            },
            { name: AI_CHAT_THROTTLER, ttl: 60_000, limit: 25 },
            { name: OAUTH_REGISTER_THROTTLER, ttl: 3_600_000, limit: 10 },
            { name: OAUTH_TOKEN_THROTTLER, ttl: 60_000, limit: 60 },
            { name: OAUTH_AUTHORIZE_THROTTLER, ttl: 60_000, limit: 30 },
            { name: SIEM_TEST_THROTTLER, ttl: 60_000, limit: 10 },
            { name: UNFURL_THROTTLER, ttl: 60_000, limit: 120 },
            { name: CLOUD_EMAIL_THROTTLER, ttl: 60_000, limit: 5 },
            { name: BASE_FORM_SUBMIT_THROTTLER, ttl: 60_000, limit: 30 },
            { name: BASE_FORM_INFO_THROTTLER, ttl: 60_000, limit: 120 },
            { name: MICROSOFT_GRAPH_THROTTLER, ttl: 60_000, limit: 120 },
            { name: UNSPLASH_THROTTLER, ttl: 60_000, limit: 30 },
            { name: TEMPLATE_USE_THROTTLER, ttl: 60_000, limit: 20 },
            { name: LINK_PREVIEW_THROTTLER, ttl: 60_000, limit: 30 },
            // LT4-Fork: zählt IP + Konto, damit sich Leute hinter derselben IP nicht gegenseitig sperren.
            {
              name: LOGIN_ACCOUNT_THROTTLER,
              ttl: LOGIN_WINDOW_MS,
              limit: LOGIN_ACCOUNT_LIMIT,
              getTracker: loginAccountTracker,
              generateKey: lt4ThrottleKey,
              skipIf: () => isLoginGuardPaused(),
            },
          ],
          errorMessage: 'Too many requests',
          storage: new ThrottlerStorageRedisService(
            new Redis({
              host: redisConfig.host,
              port: redisConfig.port,
              username: redisConfig.username,
              password: redisConfig.password,
              db: redisConfig.db,
              family: redisConfig.family,
              tls: redisConfig.tls,
              retryStrategy: createRetryStrategy(),
              keyPrefix: 'throttle:',
            }),
          ),
        };
      },
      inject: [EnvironmentService],
    }),
  ],
})
export class ThrottleModule {}
