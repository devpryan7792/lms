/**
 * @type {import('next').NextConfig}
 *
 * Next.js 15 config for @lms/frontend.
 *
 * - reactStrictMode for dev correctness.
 * - transpilePackages: shared workspace packages ship raw .ts and rely on
 *   Next's compiler. Per AGENTS.md "Monorepo Layout", imports use @lms/types.
 * - images.remotePatterns: allow MinIO (presigned per request, never cached
 *   client-side) and Imgproxy (signed thumbnail proxy). Per AGENTS.md
 *   "File Upload & Storage Rules", all thumbs go through Imgproxy — direct
 *   MinIO is whitelisted for things like signed PDF downloads / playback.
 */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@lms/types'],
  poweredByHeader: false,
  experimental: {
    typedRoutes: false,
  },
  images: {
    remotePatterns: [
      { protocol: 'http', hostname: 'minio', port: '9000', pathname: '/**' },
      { protocol: 'http', hostname: 'localhost', port: '9000', pathname: '/**' },
      { protocol: 'http', hostname: 'imgproxy', port: '8080', pathname: '/**' },
      { protocol: 'http', hostname: 'localhost', port: '8080', pathname: '/**' },
    ],
  },
};

export default nextConfig;
