/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Keep the public URL outside extension-based static file rules on the reverse proxy.
  async rewrites() {
    return {
      beforeFiles: [
        // Protect legacy originals if public/uploads is served directly by Next.
        { source: "/uploads/audio/:name((?!segment-)[^/]+)", destination: "/api/admin/audio/legacy/:name" },
      ],
      afterFiles: [{ source: "/format-cover/:name(photo|music|video|description)", destination: "/formats/:name.webp" }],
      fallback: [],
    };
  },
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "prisma"]
  }
};

export default nextConfig;
