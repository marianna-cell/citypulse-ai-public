import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { Pool } from 'pg';
import { z } from 'zod';

const env = process.env;
const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const name of required) {
  if (!env[name] || env[name].length < (name === 'JWT_SECRET' ? 32 : 1)) {
    throw new Error(`${name} is required`);
  }
}

const app = express();
const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10, ssl: env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false });
const reportInput = z.object({
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(12).max(4000),
  category: z.string().trim().min(2).max(40),
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
  address: z.string().trim().max(240).optional()
});
const transitionInput = z.object({
  status: z.enum(['moderation', 'needs_clarification', 'published', 'assigned', 'scheduled', 'in_progress', 'awaiting_result', 'resolved', 'closed', 'rejected', 'duplicate', 'redirected', 'reopened']),
  note: z.string().trim().min(3).max(2000),
  version: z.number().int().positive()
});
const complaintInput = z.object({ reason: z.string().trim().min(5).max(2000) });
const transitions = {
  submitted: new Set(['moderation', 'needs_clarification', 'rejected']),
  moderation: new Set(['needs_clarification', 'published', 'rejected', 'duplicate', 'redirected']),
  needs_clarification: new Set(['moderation', 'rejected']),
  published: new Set(['assigned', 'reopened']),
  assigned: new Set(['scheduled', 'in_progress', 'reopened']),
  scheduled: new Set(['in_progress', 'reopened']),
  in_progress: new Set(['awaiting_result', 'reopened']),
  awaiting_result: new Set(['resolved', 'in_progress', 'reopened']),
  resolved: new Set(['closed', 'reopened']),
  closed: new Set(['reopened']),
  reopened: new Set(['moderation', 'assigned', 'in_progress', 'rejected'])
};

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  res.setHeader('x-request-id', requestId);
  req.requestId = requestId;
  next();
});

const buckets = new Map();
app.use((req, res, next) => {
  const now = Date.now();
  const key = `${req.ip}:${Math.floor(now / Number(env.RATE_LIMIT_WINDOW_MS || 60000))}`;
  const count = (buckets.get(key) || 0) + 1;
  buckets.set(key, count);
  if (count > Number(env.RATE_LIMIT_MAX || 60)) return res.status(429).json({ error: 'too_many_requests' });
  next();
});

function auth(req, res, next) {
  const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'authentication_required' });
  try {
    req.user = jwt.verify(token, env.JWT_SECRET, { issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE });
    next();
  } catch {
    return res.status(401).json({ error: 'invalid_token' });
  }
}

function allow(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'forbidden' });
}

async function audit(client, req, action, entityType, entityId, beforeData, afterData) {
  await client.query('INSERT INTO audit_events(actor_id, action, entity_type, entity_id, before_data, after_data, request_id, ip_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [req.user?.sub || null, action, entityType, entityId, beforeData || null, afterData || null, req.requestId, crypto.createHash('sha256').update(req.ip || '').digest('hex')]);
}

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, service: 'citypulse-api' });
});

app.post('/api/v1/reports', auth, allow('resident'), async (req, res, next) => {
  const parsed = reportInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_report', details: parsed.error.flatten() });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = parsed.data;
    const report = (await client.query('INSERT INTO reports(public_code, owner_id, title, description, category, latitude, longitude, address) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [`CP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, req.user.sub, value.title, value.description, value.category, value.latitude, value.longitude, value.address || null])).rows[0];
    await audit(client, req, 'report.created', 'report', report.id, null, report);
    await client.query('COMMIT');
    res.status(201).json(report);
  } catch (error) { await client.query('ROLLBACK'); next(error); } finally { client.release(); }
});

app.post('/api/v1/reports/:id/transitions', auth, allow('moderator', 'service', 'manager'), async (req, res, next) => {
  const parsed = transitionInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_transition', details: parsed.error.flatten() });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = (await client.query('SELECT * FROM reports WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'report_not_found' });
    }
    if (current.version !== parsed.data.version) return res.status(409).json({ error: 'version_conflict', currentVersion: current.version });
    if (!transitions[current.status]?.has(parsed.data.status)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'invalid_status_transition', from: current.status, to: parsed.data.status });
    }
    const updated = (await client.query('UPDATE reports SET status=$1, version=version+1, updated_at=now() WHERE id=$2 AND version=$3 RETURNING *', [parsed.data.status, req.params.id, parsed.data.version])).rows[0];
    await audit(client, req, `report.transition.${parsed.data.status}`, 'report', current.id, current, { ...updated, note: parsed.data.note });
    await client.query('COMMIT');
    res.json(updated);
  } catch (error) { await client.query('ROLLBACK'); next(error); } finally { client.release(); }
});

app.post('/api/v1/reports/:id/complaints', auth, allow('resident'), async (req, res, next) => {
  const parsed = complaintInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_complaint', details: parsed.error.flatten() });
  try {
    const result = await pool.query('INSERT INTO complaints(report_id, complainant_id, reason) VALUES ($1,$2,$3) RETURNING *', [req.params.id, req.user.sub, parsed.data.reason]);
    res.status(201).json(result.rows[0]);
  } catch (error) { next(error); }
});

app.get('/api/v1/moderation/complaints', auth, allow('moderator', 'manager', 'auditor'), async (req, res, next) => {
  try {
    const result = await pool.query('SELECT c.*, r.public_code, r.title FROM complaints c JOIN reports r ON r.id=c.report_id WHERE c.status IN (\'created\',\'assigned\',\'under_review\',\'escalated\') ORDER BY c.created_at ASC');
    res.json(result.rows);
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'internal_server_error' });
});

const port = Number(env.PORT || 8080);
app.listen(port, () => console.log(`CityPulse API listening on ${port}`));
