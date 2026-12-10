import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { join } from 'node:path';
import { AppModule } from './app/app.module';
import { configureApp } from './app/configure-app';
import { runMigrations } from './infrastructure/persistence/drizzle/run-migrations';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );
  await configureApp(app);
  const config = app.get(ConfigService);
  // ADR 0015: o schema precisa estar atualizado antes da porta abrir. Uma falha
  // aqui sobe para o catch abaixo e encerra o processo (D2).
  await runMigrations(
    config.getOrThrow<string>('PRICE_HISTORY_DATABASE_URL'),
    join(__dirname, 'migrations'),
  );
  // Prefixo por serviço (ADR 0010); evita colisão com PORT do Angular no monorepo.
  const port = config.get<number>('PRICE_HISTORY_API_PORT') ?? 3002;
  await app.listen(port, '0.0.0.0');
  Logger.log(
    `🚀 Application is running on: http://0.0.0.0:${port}/api`,
  );
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    'Falha ao iniciar o price-history-service',
    error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
