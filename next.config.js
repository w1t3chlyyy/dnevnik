/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return ["/", "/miniapp/:path*"].map(source => ({
      source,
      has: [{type:"host",value:"dnevnik-nine[.]vercel[.]app"}],
      destination:"https://dhustle.vercel.app"+(source==="/" ? "/miniapp/dashboard" : source),
      permanent:false,
    }));
  },
  experimental:{outputFileTracingIncludes:{"/api/telegram":["./asr-runtime/**/*"]}}};

module.exports = nextConfig;
