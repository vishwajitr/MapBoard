import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Digital Asset Links: proves the Android app and this website belong together,
 * so Android opens the app full-screen (no browser bar) and sends shop links to it.
 * ANDROID_CERT_SHA256: the signing certificate fingerprint(s), comma-separated.
 * With Play App Signing, add the "App signing key" SHA-256 from the Play Console too.
 */
export function GET() {
  const pkg = process.env.ANDROID_PACKAGE ?? 'in.mapboard.app';
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = fingerprints.length
    ? [{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fingerprints },
      }]
    : [];
  return NextResponse.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
