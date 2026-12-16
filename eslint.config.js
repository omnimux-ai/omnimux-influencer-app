const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', '.worktrees/**'],
  },
  {
    files: ['src/domain/**/*.ts', 'src/domain/**/*.tsx'],
    ignores: ['src/domain/**/__tests__/**'],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react/*',
                'react-native',
                'react-native/*',
                'react-native-*',
                'react-native-*/*',
                'expo',
                'expo/*',
                'expo-*',
                'expo-*/*',
                'zustand',
                'zustand/*',
                '@tanstack/*',
                'lucide-react-native',
              ],
              allowTypeImports: false,
              message:
                'src/domain/ must stay pure TypeScript business logic with no React/Expo/UI/state-library imports. Pass runtime values as function arguments instead.',
            },
            {
              group: [
                '@/app',
                '@/app/*',
                '@/components',
                '@/components/*',
                '@/services',
                '@/services/*',
                '@/stores',
                '@/stores/*',
                '@/theme',
                '@/theme/*',
                '@/native',
                '@/native/*',
                '@/assets',
                '@/assets/*',
                '../../*',
                '../../../*',
              ],
              allowTypeImports: false,
              message:
                'src/domain/ must not depend on app/, components/, services/, stores/, theme/, native/, or assets/. Keep shared types and pure rules inside src/domain/.',
            },
            {
              group: ['@/config', '@/config/*'],
              allowTypeImports: true,
              message:
                'src/domain/ may only use type-only imports from @/config/* (e.g. import type { DataMode } from "@/config/env"). Pass config values as parameters instead.',
            },
          ],
        },
      ],
    },
  },
]);
