/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return ["/", "/miniapp/:path*"].map(source => ({
      source,
      has: [{type:"host",value:"(?:dnevnik-nine|dhustle)[.]vercel[.]app"}],
      destination:"https://larpixbot.vercel.app"+(source==="/" ? "/miniapp/dashboard" : source),
      permanent:false,
    })).concat({source:"/", destination:"/miniapp/dashboard", permanent:false});
  },
  experimental:{outputFileTracingIncludes:{"/api/telegram":["./asr-runtime/**/*"]}}};

module.exports = nextConfig;
