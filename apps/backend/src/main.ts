import { createConfiguredApp } from './app.factory';

async function bootstrap(): Promise<void> {
  const app = await createConfiguredApp();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
