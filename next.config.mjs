/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep dev-only tooling badges out of the feed UI (they covered controls on
  // small phones and the desktop sidebar / waveform).
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          // Studio may need the microphone later
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self), display-capture=()' },
        ],
      },
    ]
  },
}

export default nextConfig
