const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  // Runs before any test file loads the database driver or the in-memory server.
  setupFiles: ['<rootDir>/test-support/driver-runtime-adapter.cjs'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  // Keep the complete suite serial on the shared build host.
  maxWorkers: 1,
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // maplibre-gl 6 ships only an ES module entry (no require condition); tests
    // mock it, but Jest still needs a file to resolve the name to.
    '^maplibre-gl$': '<rootDir>/node_modules/maplibre-gl/dist/maplibre-gl.mjs',
  },
  testPathIgnorePatterns: [
    '/node_modules/',
    '/e2e/',
    'supertest',
  ],
  transformIgnorePatterns: [
    '/node_modules/(?!\\.pnpm)(?!(next-intl|react-markdown|remark-gfm|rehype-raw|rehype-sanitize|htmlparser2|domhandler|domutils|domelementtype|entities|devlop|hast-util-.*|mdast-util-.*|micromark.*|unist-.*|unified|bail|is-plain-obj|trough|vfile.*|property-information|comma-separated-tokens|space-separated-tokens|decode-named-character-reference|character-entities|ccount|escape-string-regexp|markdown-table|trim-lines|estree-util-.*|hast-to-estree|zwitch)/)',
  ],
  collectCoverageFrom: [
    'components/**/*.{js,jsx,ts,tsx}',
    'app/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
  ],
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)',
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
// The patched HTML helper packages are published as ES modules only. The framework's own
// ignore list wins over the one above, so these names are added to it: tests then load
// the same code production runs.
const ES_MODULE_ONLY = 'htmlparser2|domutils|domhandler|dom-serializer|domelementtype|entities'
module.exports = async () => {
  const config = await createJestConfig(customJestConfig)()
  config.transformIgnorePatterns = config.transformIgnorePatterns.map((pattern) =>
    pattern.replace(/\(\?!\((?=[^?])/, `(?!(${ES_MODULE_ONLY}|`))
  return config
}
