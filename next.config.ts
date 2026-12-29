import { networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

// Lets a phone on the same Wi-Fi use the development site.
const wifiAddresses = Object.values(networkInterfaces()).flat()
  .filter((address) => address?.family === 'IPv4' && !address.internal)
  .map((address) => address!.address);

const nextConfig: NextConfig = {
  // Project rules: Next.js must not create AGENTS.md.
  agentRules: false,
  // Room for one photo at a time. Phones make them smaller first.
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: '6mb' } },
  allowedDevOrigins: wifiAddresses,
  images: {
    qualities: [75, 85],
    remotePatterns: supabaseUrl
      ? [new URL('/storage/v1/object/public/car-photos/**', supabaseUrl)]
      : [],
  },
};

export default nextConfig;
