/**
 * PostCSS Configuration (CommonJS)
 *
 * This uses the CommonJS module syntax (.cjs extension) and 'require'
 * to ensure that the plugins are loaded correctly, which is the most
 * reliable setup for complex Vite/PostCSS environments.
 */
module.exports = {
  plugins: [
    // Use the official PostCSS wrapper package
    require('@tailwindcss/postcss'),
    require('autoprefixer'),
  ],
}