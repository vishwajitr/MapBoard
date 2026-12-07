import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool } from '../lib/db';

const sql = readFileSync(join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
pool()
  .query(sql)
  .then(() => console.log('Schema applied.'))
  .finally(() => pool().end());
