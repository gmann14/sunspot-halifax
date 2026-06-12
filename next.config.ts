import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'maps.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
  // The precomputed forecast chunks are read with fs at request time —
  // make sure they are traced into the serverless bundle on Vercel.
  outputFileTracingIncludes: {
    '/**': ['./src/data/forecasts/*.json'],
  },
}

export default nextConfig
