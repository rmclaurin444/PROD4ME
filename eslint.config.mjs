import coreWebVitals from 'eslint-config-next/core-web-vitals'

// Next 16 ships native flat config — no @eslint/eslintrc compat layer needed.
export default [
  { ignores: ['.next/', 'node_modules/', 'test-results/', '.agents/'] },
  ...coreWebVitals,
  {
    rules: {
      // deliberate `<img>` usage (R2-hosted art, no next/image optimizer config)
      '@next/next/no-img-element': 'off',
      // adoption baseline: the new React-compiler-era rules flag patterns used
      // across the existing codebase — tighten after a dedicated pass
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      // the codebase uses deliberate exhaustive-deps disables — keep them cheap
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
]
