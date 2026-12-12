/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "@ethereumjs/vm",
    "@ethereumjs/common",
    "@ethereumjs/tx",
    "@ethereumjs/util",
    "@ethereumjs/block",
    "ethers",
  ],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
