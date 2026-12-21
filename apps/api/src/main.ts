import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { LOAD_MONITOR } from './common/availability';
import { LoadMonitor } from './common/load-shed';
import { configureApp } from './configure-app';
import { loadConfig } from './config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bootstrap() {
  const cfg = loadConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureApp(app);
  const monitor = app.get<LoadMonitor>(LOAD_MONITOR);
  const port = Number(process.env.PORT ?? 3001);
  const server = await app.listen(port, '0.0.0.0');

  // Longer than a load balancer's idle timeout (usually 60s), so the balancer never reuses a connection we already closed.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 60_000;

  // Rolling deploys and scale-downs send SIGTERM. Stop taking new traffic first, let the balancer notice, then finish what is running.
  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received: draining for ${cfg.drainMs} ms`);
    monitor.draining = true; // /health/ready now answers 503
    const hardStop = setTimeout(() => { console.error('Shutdown took too long, exiting'); process.exit(1); }, cfg.drainMs + 20_000);
    hardStop.unref();
    await sleep(cfg.drainMs);
    await app.close(); // stops accepting, waits for requests in progress, then closes the database pool
    monitor.stop();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  console.log(`API listening on :${port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
