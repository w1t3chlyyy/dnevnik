/** @type {import('next').NextConfig} */
const nextConfig = {experimental:{outputFileTracingIncludes:{"/api/telegram":["./asr-runtime/**/*"]}}};

module.exports = nextConfig;
