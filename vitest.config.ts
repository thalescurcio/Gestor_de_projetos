import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/main/utils/financial.ts', 'src/main/utils/shipping-validation.ts']
    }
  }
})
