/** @type {import('next').NextConfig} */
const nextConfig = {
  // oracledb loads native/optional modules at runtime; don't bundle it.
  serverExternalPackages: ["oracledb"],
};

export default nextConfig;
