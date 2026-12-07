import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';

const body = z.object({ offer: z.string().trim().max(120) });

/** POST /api/my/<owner token> { offer }: the shop changes its own offer line. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) return bad('Not found', 404);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const res = await pool().query(
    `UPDATE listings SET offer = nullif($2, '') WHERE owner_token = $1 AND status <> 'rejected' RETURNING offer`,
    [token, parsed.data.offer],
  );
  return res.rowCount ? NextResponse.json({ offer: res.rows[0].offer }) : bad('Not found', 404);
}
