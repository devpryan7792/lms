import type { Config } from 'tailwindcss';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const onyxAmber = require('@lms/config/tailwind/theme');

/**
 * Tailwind config for @lms/frontend.
 *
 * The "Onyx & Amber" preset (theme + plugins) lives in @lms/config so
 * future apps (admin shell, marketing, etc.) can extend the same tokens.
 * Don't add tokens here — add them to packages/config/tailwind/theme.cjs.
 */
const config: Config = {
  presets: [onyxAmber],
  content: ['./src/**/*.{ts,tsx,mdx}'],
};

export default config;
