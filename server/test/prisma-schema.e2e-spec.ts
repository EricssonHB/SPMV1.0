import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const serverRoot = resolve(__dirname, '..');
const schemaPath = resolve(serverRoot, 'prisma', 'schema.prisma');
const migrationPath = resolve(
  serverRoot,
  'prisma',
  'migrations',
  '20260609000100_initial_monitoring_model',
  'migration.sql',
);

function modelBlock(schema: string, model: string): string {
  const match = schema.match(new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) {
    throw new Error(`Missing Prisma model: ${model}`);
  }
  return match[1];
}

describe('production monitoring Prisma data model', () => {
  let schema: string;
  let migration: string;

  beforeAll(() => {
    schema = readFileSync(schemaPath, 'utf8');
    migration = readFileSync(migrationPath, 'utf8');
  });

  it('is accepted by the installed Prisma schema validator', () => {
    const prisma = resolve(serverRoot, 'node_modules', 'prisma', 'build', 'index.js');
    const environmentWithoutDatabaseUrl = { ...process.env };
    delete environmentWithoutDatabaseUrl.DATABASE_URL;

    expect(() =>
      execFileSync(process.execPath, [prisma, 'validate', '--schema', schemaPath], {
        cwd: serverRoot,
        env: environmentWithoutDatabaseUrl,
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });

  it('defines every production design entity', () => {
    const expectedModels = [
      'MonitoringPoint',
      'AdapterConnection',
      'TelemetrySample',
      'DeviceRuntimeSession',
      'InspectionTask',
      'InspectionExecution',
      'AlarmRule',
      'AlarmRuleVersion',
      'AlarmEvent',
      'AlarmOccurrence',
      'AlarmDisposalRecord',
      'IntegrationOutbox',
      'VideoChannel',
      'VideoAlarmSnapshot',
      'PersonPositionSample',
      'AuditLog',
    ];

    for (const model of expectedModels) {
      expect(schema).toMatch(new RegExp(`model ${model} \\{`));
    }
  });

  it('captures core uniqueness, immutable-version, alarm, disposal, and outbox relations', () => {
    expect(modelBlock(schema, 'MonitoringPoint')).toContain('@@unique([code])');
    expect(modelBlock(schema, 'AlarmRuleVersion')).toContain(
      '@@unique([alarmRuleId, version])',
    );
    expect(modelBlock(schema, 'AlarmEvent')).toContain(
      '@@unique([deduplicationKey])',
    );
    expect(modelBlock(schema, 'AlarmOccurrence')).toMatch(
      /alarmEvent\s+AlarmEvent\s+@relation/,
    );
    expect(modelBlock(schema, 'AlarmDisposalRecord')).toMatch(
      /alarmEvent\s+AlarmEvent\s+@relation/,
    );
    expect(modelBlock(schema, 'IntegrationOutbox')).toContain(
      '@@unique([idempotencyKey])',
    );
    expect(modelBlock(schema, 'IntegrationOutbox')).toContain(
      '@@index([status, availableAt])',
    );
  });

  it('uses time-inclusive keys and creates both TimescaleDB hypertables', () => {
    expect(modelBlock(schema, 'TelemetrySample')).toContain('@@id([id, sampledAt])');
    expect(modelBlock(schema, 'PersonPositionSample')).toContain(
      '@@id([id, sampledAt])',
    );
    expect(migration).toContain('CREATE EXTENSION IF NOT EXISTS timescaledb');
    expect(migration).toMatch(
      /create_hypertable\('telemetry_samples',\s*by_range\('sampled_at'\)/i,
    );
    expect(migration).toMatch(
      /create_hypertable\('person_position_samples',\s*by_range\('sampled_at'\)/i,
    );
  });

  it('does not persist plaintext adapter secrets', () => {
    const adapter = modelBlock(schema, 'AdapterConnection');

    expect(adapter).toContain('secretRef');
    expect(adapter).not.toMatch(/\b(password|secret|token|apiKey)\s+String/);
  });
});
