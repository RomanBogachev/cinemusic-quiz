/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Keep the public URL outside extension-based static file rules on the reverse proxy.
  async rewrites() {
    return [{ source: "/format-cover/:name(photo|music|video)", destination: "/formats/:name.webp" }];
  },
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "prisma"]
  }
};

export default nextConfig;
