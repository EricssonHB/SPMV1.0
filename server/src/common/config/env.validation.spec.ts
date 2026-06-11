import { validateEnvironment } from './env.validation'

const validEnvironment = {
  DATABASE_URL: 'postgresql://psm:psm@localhost:5432/psm',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  JWT_SECRET: 'replace-with-at-least-32-random-characters',
  MOCK_SOURCE_ENABLED: 'true',
}

describe('validateEnvironment', () => {
  it('accepts a valid local environment and coerces typed settings', () => {
    expect(validateEnvironment(validEnvironment)).toEqual({
      ...validEnvironment,
      REDIS_PORT: 6379,
      MOCK_SOURCE_ENABLED: true,
    })
  })

  it.each([
    ['DATABASE_URL', undefined],
    ['DATABASE_URL', 'mysql://psm:psm@localhost:3306/psm'],
    ['REDIS_HOST', undefined],
    ['REDIS_PORT', '0'],
    ['REDIS_PORT', 'not-a-port'],
    ['JWT_SECRET', undefined],
    ['JWT_SECRET', 'short-secret'],
    ['MOCK_SOURCE_ENABLED', undefined],
    ['MOCK_SOURCE_ENABLED', 'yes'],
  ])('rejects invalid %s value %s', (name, value) => {
    expect(() => validateEnvironment({
      ...validEnvironment,
      [name]: value,
    })).toThrow(name)
  })

  it('preserves unrelated environment variables', () => {
    expect(validateEnvironment({
      ...validEnvironment,
      NODE_ENV: 'test',
    })).toMatchObject({
      NODE_ENV: 'test',
    })
  })
})
