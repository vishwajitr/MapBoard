import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';
import { timingSafeEqual } from 'node:crypto';

export const bad = (error: ZodError | string, status = 400) =>
  NextResponse.json(
    typeof error === 'string' ? { error } : { error: 'Invalid input', issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    { status },
  );

export function isAdmin(req: Request): boolean {
  const expected = process.env.ADMIN_TOKEN;
  const got = req.headers.get('x-admin-token');
  if (!expected || expected.length < 16 || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
