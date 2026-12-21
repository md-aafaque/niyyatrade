import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import * as Sentry from '@sentry/nestjs';
import { z } from 'zod';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { getPinoAdapter } from './shared/utils/nest-logger.adapter';

// Serialize BigInt as Number for JSON responses (cents values).
// Safe here: cent amounts are far below Number.MAX_SAFE_INTEGER in practice.
Object.defineProperty(BigInt.prototype, 'toJSON', {
  value: function (this: bigint) {
    return Number(this);
  },
});

const PLACEHOLDER_SECRETS = [
  'dev-secret-change-in-production',
  'change-me-in-production',
  'secret',
  'password',
  'changeme',
];

// A blank value (`SENTRY_DSN=""` as in .env.example, or an empty dashboard
// field) means "not set", not "invalid URL".
const optionalVar = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    JWT_SECRET: z
      .string()
      .min(16, 'JWT_SECRET must be at least 16 characters long')
      .refine((s) => !PLACEHOLDER_SECRETS.includes(s), {
        message:
          'JWT_SECRET must be changed from the default/placeholder value',
      }),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    FRONTEND_URL: optionalVar(
      z.string().url('FRONTEND_URL must be a valid absolute URL'),
    ),
    FRONTEND_PREVIEW_URL: optionalVar(
      z.string().url('FRONTEND_PREVIEW_URL must be a valid absolute URL'),
    ),
    JWT_EXPIRES_IN: optionalVar(z.string()),
    SENTRY_DSN: optionalVar(z.string().url('SENTRY_DSN must be a valid URL')),
    FMP_API_KEY: optionalVar(z.string()),
    UPSTOX_ACCESS_TOKEN: optionalVar(z.string()),
    ADMIN_TOKEN: optionalVar(
      z.string().min(16, 'ADMIN_TOKEN must be at least 16 characters long'),
    ),
  })
  .superRefine((env, ctx) => {
    // 16 is enough for local development; deployed tokens need a real secret.
    if (env.NODE_ENV === 'production' && env.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 characters in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      console.error(
        `Invalid env var ${issue.path.join('.') || '(root)'}: ${issue.message}`,
      );
    }
    process.exit(1);
  }
  const env = parsed.data;

  if (env.NODE_ENV === 'production') {
    if (!env.FRONTEND_URL) {
      console.warn(
        'FRONTEND_URL not set — CORS will fallback to localhost:3000 (not suitable for production)',
      );
    }
    if (!env.FMP_API_KEY || !env.UPSTOX_ACCESS_TOKEN) {
      console.warn(
        'FMP_API_KEY/UPSTOX_ACCESS_TOKEN not fully set — market-data fallbacks are reduced in production',
      );
    }
  }

  return env;
}

async function bootstrap() {
  const env = validateEnv();

  if (process.env.SENTRY_DSN) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    });
  }

  const pinoAdapter = getPinoAdapter();
  const app = await NestFactory.create(AppModule, {
    logger: pinoAdapter,
  });

  // Trust proxy (Render/Vercel) so req.ip / ThrottlerGuard see real client IP
  const httpAdapter = app.getHttpAdapter();
  // Express adapter exposes the underlying instance (untyped here)
  if (httpAdapter.getType() === 'express') {
    const instance = httpAdapter.getInstance() as unknown as {
      set?: (key: string, value: unknown) => void;
    };
    instance.set?.('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy:
        process.env.NODE_ENV === 'production' ? undefined : false,
      crossOriginEmbedderPolicy: false,
      // Explicit HSTS via helmet defaults (180d) — also set via frontend middleware
    }),
  );

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: [
      process.env.FRONTEND_URL,
      process.env.FRONTEND_PREVIEW_URL,
      'http://localhost:3000',
    ].filter(Boolean),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID'],
    maxAge: 86400,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  // Swagger document creation walks the whole module graph — only pay that
  // cost outside production so cold boots stay fast.
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('NiyyaTrade API')
      .setDescription(
        'Paper trading platform with compliance analysis — trade with intentions, invest with ethics.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    // Don't expose the full API surface (incl. bearer auth) in production.
    SwaggerModule.setup('docs', app, document);
  }

  const port = env.PORT;
  // Bind 0.0.0.0 explicitly — required on Render so the port is reachable
  // for health checks as soon as we listen.
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log(`Backend running on http://localhost:${port}/api/v1`);
  if (process.env.NODE_ENV !== 'production') {
    logger.log(`Swagger docs at http://localhost:${port}/docs`);
  }
  logger.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  if (process.env.SENTRY_DSN) {
    logger.log('Sentry error tracking enabled');
  }
}

bootstrap().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});
