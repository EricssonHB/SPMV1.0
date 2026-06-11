export type ValidatedEnvironment = Record<string, unknown> & {
  DATABASE_URL: string
  REDIS_HOST: string
  REDIS_PORT: number
  JWT_SECRET: string
  MOCK_SOURCE_ENABLED: boolean
}

const REQUIRED_JWT_SECRET_LENGTH = 32

function requireNonEmptyString(
  environment: Record<string, unknown>,
  name: string,
): string {
  const value = environment[name]

  if (typeof value !== 'string' || value.trim().length === 0)
    throw new Error(`${name} must be a non-empty string`)

  return value.trim()
}

function validateDatabaseUrl(environment: Record<string, unknown>): string {
  const value = requireNonEmptyString(environment, 'DATABASE_URL')

  try {
    const url = new URL(value)
    if (!['postgres:', 'postgresql:'].includes(url.protocol))
      throw new Error('unsupported protocol')
    if (!url.hostname || !url.pathname || url.pathname === '/')
      throw new Error('missing host or database name')
  }
  catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL')
  }

  return value
}

function validateRedisPort(environment: Record<string, unknown>): number {
  const value = requireNonEmptyString(environment, 'REDIS_PORT')
  const port = Number(value)

  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('REDIS_PORT must be an integer between 1 and 65535')

  return port
}

function validateJwtSecret(environment: Record<string, unknown>): string {
  const value = requireNonEmptyString(environment, 'JWT_SECRET')

  if (value.length < REQUIRED_JWT_SECRET_LENGTH)
    throw new Error(`JWT_SECRET must be at least ${REQUIRED_JWT_SECRET_LENGTH} characters`)

  return value
}

function validateMockSourceSwitch(environment: Record<string, unknown>): boolean {
  const value = requireNonEmptyString(environment, 'MOCK_SOURCE_ENABLED')

  if (value !== 'true' && value !== 'false')
    throw new Error('MOCK_SOURCE_ENABLED must be either true or false')

  return value === 'true'
}

export function validateEnvironment(
  environment: Record<string, unknown>,
): ValidatedEnvironment {
  return {
    ...environment,
    DATABASE_URL: validateDatabaseUrl(environment),
    REDIS_HOST: requireNonEmptyString(environment, 'REDIS_HOST'),
    REDIS_PORT: validateRedisPort(environment),
    JWT_SECRET: validateJwtSecret(environment),
    MOCK_SOURCE_ENABLED: validateMockSourceSwitch(environment),
  }
}
