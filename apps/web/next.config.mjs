/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@luminova/tokens',
    '@luminova/types',
    '@luminova/engines',
    '@luminova/ui',
  ],
};

export default nextConfig;
