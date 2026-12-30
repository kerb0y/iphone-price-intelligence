/** @type {import('next').NextConfig} */
const isGitHubPages = process.env.GITHUB_PAGES === "true";

const nextConfig = isGitHubPages
  ? {
      output: "export",
      basePath: "/iphone-price-intelligence",
      assetPrefix: "/iphone-price-intelligence",
      trailingSlash: true,
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
