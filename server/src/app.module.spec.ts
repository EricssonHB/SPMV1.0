import { Test } from '@nestjs/testing';

const validEnvironment = {
  DATABASE_URL: 'postgresql://psm:psm@localhost:5432/psm',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  JWT_SECRET: 'replace-with-at-least-32-random-characters',
  MOCK_SOURCE_ENABLED: 'true',
};

const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

describe('AppModule', () => {
  afterEach(() => {
    restoreEnvironment();
    jest.resetModules();
  });

  it('compiles with validated configuration and a healthy status endpoint', async () => {
    Object.assign(process.env, validEnvironment);

    const { AppModule } = await import('./app.module.js');
    const { HealthController } = await import('./health/health.controller.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    expect(moduleRef.get(HealthController).check()).toEqual({ status: 'ok' });
  });

  it('rejects startup when required configuration is invalid', async () => {
    Object.assign(process.env, validEnvironment);
    delete process.env.DATABASE_URL;

    const { AppModule } = await import('./app.module.js');

    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow('DATABASE_URL');
  });
});
