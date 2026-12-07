import type { NextConfig } from 'next';

const securityHeaders = [
  // Can't be framed (clickjacking); no plugins; <base> can't be hijacked.
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(), payment=()' },
];

// Private links carry a secret in the URL: never send it to other sites.
const privatePages = [{ key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Robots-Tag', value: 'noindex' }];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['pg'],
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/my/:token*', headers: privatePages },
      { source: '/pay/:id*', headers: privatePages },
      { source: '/admin', headers: privatePages },
      { source: '/review/:path*', headers: privatePages },
    ];
  },
};

export default nextConfig;
