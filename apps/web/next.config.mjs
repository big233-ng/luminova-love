/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@luminova/tokens',
    '@luminova/types',
    '@luminova/engines',
    '@luminova/ui',
  ],
  // Deploys live on synced folders (Drive/OneDrive) where per-file IO is slow;
  // give static generation room and keep the worker pool small.
  staticPageGenerationTimeout: 180,
  experimental: {
    workerThreads: false,
    cpus: 1,
  },
};

export default nextConfig;
