import { makeDiff } from "./parse.js";
// A realistic AI-generated PR: "feat(auth): replace JWT with rotating server sessions".
const AUTH_OLD = [
"import { Request, Response, NextFunction } from 'express'",
"import { verifyJwt } from '../lib/jwt'",
"import { logger } from '../lib/logger'",
"",
"export interface AuthedRequest extends Request {",
"  user?: { id: string; role: string }",
"}",
"",
"export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {",
"  const header = req.headers.authorization",
"  if (!header || !header.startsWith('Bearer ')) {",
"    return res.status(401).json({ error: 'missing token' })",
"  }",
"  const token = header.slice(7)",
"  try {",
"    const payload = verifyJwt(token)",
"    req.user = { id: payload.sub, role: payload.role }",
"    next()",
"  } catch (err) {",
"    logger.warn({ err }, 'invalid jwt')",
"    return res.status(401).json({ error: 'invalid token' })",
"  }",
"}",
"",
"export function requireRole(role: string) {",
"  return (req: AuthedRequest, res: Response, next: NextFunction) => {",
"    if (req.user?.role !== role) return res.status(403).json({ error: 'forbidden' })",
"    next()",
"  }",
"}",
"",
"export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {",
"  const header = req.headers.authorization",
"  if (header?.startsWith('Bearer ')) {",
"    try {",
"      const payload = verifyJwt(header.slice(7))",
"      req.user = { id: payload.sub, role: payload.role }",
"    } catch {}",
"  }",
"  next()",
"}",
].join("\n");
const AUTH_NEW = [
"import { Request, Response, NextFunction } from 'express'",
"import { getSession, rotateSession, SESSION_COOKIE } from '../lib/session'",
"import { logger } from '../lib/logger'",
"",
"export interface AuthedRequest extends Request {",
"  user?: { id: string; role: Role }",
"  sessionId?: string",
"}",
"",
"export type Role = 'viewer' | 'member' | 'admin'",
"const ROLE_RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2 }",
"const ROTATE_AFTER_MS = Number(process.env.SESSION_ROTATE_MS ?? 15 * 60 * 1000)",
"",
"export async function requireSession(req: AuthedRequest, res: Response, next: NextFunction) {",
"  const sid = req.cookies?.[SESSION_COOKIE]",
"  if (!sid) {",
"    return res.status(401).json({ error: 'not_authenticated' })",
"  }",
"  const session = await getSession(sid)",
"  if (!session || session.expiresAt < Date.now()) {",
"    res.clearCookie(SESSION_COOKIE)",
"    return res.status(401).json({ error: 'session_expired' })",
"  }",
"  if (Date.now() - session.rotatedAt > ROTATE_AFTER_MS) {",
"    const next = await rotateSession(session)",
"    res.cookie(SESSION_COOKIE, next.id, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: next.ttlMs })",
"    session.id = next.id",
"  }",
"  if (req.method !== 'GET' && req.headers['x-csrf-token'] !== session.csrfToken) {",
"    logger.warn({ sid: session.id }, 'csrf token mismatch')",
"    return res.status(403).json({ error: 'csrf' })",
"  }",
"  req.user = { id: session.userId, role: session.role }",
"  req.sessionId = session.id",
"  next()",
"}",
"",
"export function requireRole(min: Role) {",
"  return (req: AuthedRequest, res: Response, next: NextFunction) => {",
"    if (!req.user) return res.status(401).json({ error: 'not_authenticated' })",
"    if (ROLE_RANK[req.user.role] < ROLE_RANK[min]) return res.status(403).json({ error: 'forbidden' })",
"    next()",
"  }",
"}",
"",
"export async function optionalSession(req: AuthedRequest, _res: Response, next: NextFunction) {",
"  const sid = req.cookies?.[SESSION_COOKIE]",
"  if (sid) {",
"    try {",
"      const session = await getSession(sid)",
"      if (session && session.expiresAt > Date.now()) req.user = { id: session.userId, role: session.role }",
"    } catch (err) {",
"      logger.debug({ err }, 'optional session lookup failed')",
"    }",
"  }",
"  next()",
"}",
].join("\n");
const SESSION_NEW = [
"import { randomBytes, createHash } from 'node:crypto'",
"import { db } from '../db/client'",
"import type { Role } from '../middleware/auth'",
"",
"export const SESSION_COOKIE = '__Host-sid'",
"const TTL_MS = Number(process.env.SESSION_TTL_MS ?? 7 * 24 * 60 * 60 * 1000)",
"",
"export interface Session {",
"  id: string",
"  userId: string",
"  role: Role",
"  csrfToken: string",
"  createdAt: number",
"  rotatedAt: number",
"  expiresAt: number",
"}",
"",
"function newId(): string {",
"  return randomBytes(32).toString('base64url')",
"}",
"",
"function hashId(id: string): string {",
"  return createHash('sha256').update(id).digest('hex')",
"}",
"",
"export async function createSession(userId: string, role: Role): Promise<Session & { ttlMs: number }> {",
"  const id = newId()",
"  const now = Date.now()",
"  const session = { id, userId, role, csrfToken: newId(), createdAt: now, rotatedAt: now, expiresAt: now + TTL_MS }",
"  await db.query(",
"    'INSERT INTO sessions (id_hash, user_id, role, csrf_token, created_at, rotated_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',",
"    [hashId(id), userId, role, session.csrfToken, now, now, session.expiresAt],",
"  )",
"  return { ...session, ttlMs: TTL_MS }",
"}",
"",
"export async function getSession(id: string): Promise<Session | null> {",
"  const { rows } = await db.query('SELECT * FROM sessions WHERE id_hash = $1 AND revoked_at IS NULL', [hashId(id)])",
"  if (!rows[0]) return null",
"  const r = rows[0]",
"  return { id, userId: r.user_id, role: r.role, csrfToken: r.csrf_token, createdAt: +r.created_at, rotatedAt: +r.rotated_at, expiresAt: +r.expires_at }",
"}",
"",
"export async function rotateSession(old: Session): Promise<Session & { ttlMs: number }> {",
"  const next = await createSession(old.userId, old.role)",
"  await db.query('UPDATE sessions SET revoked_at = NOW() WHERE id_hash = $1', [hashId(old.id)])",
"  return next",
"}",
"",
"export async function revokeAllSessions(userId: string): Promise<number> {",
"  const { rowCount } = await db.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId])",
"  return rowCount ?? 0",
"}",
].join("\n");
const JWT_OLD = [
"import jwt from 'jsonwebtoken'",
"",
"const SECRET = process.env.JWT_SECRET || 'dev-secret'",
"",
"export interface JwtPayload {",
"  sub: string",
"  role: string",
"  iat: number",
"  exp: number",
"}",
"",
"export function signJwt(sub: string, role: string): string {",
"  return jwt.sign({ sub, role }, SECRET, { expiresIn: '30d' })",
"}",
"",
"export function verifyJwt(token: string): JwtPayload {",
"  return jwt.verify(token, SECRET) as JwtPayload",
"}",
"",
"export function decodeUnsafe(token: string): JwtPayload | null {",
"  return jwt.decode(token) as JwtPayload | null",
"}",
].join("\n");
const MIGRATION = [
"-- 20261201_sessions.sql: move from JWT to server-side rotating sessions",
"BEGIN;",
"",
"CREATE TABLE IF NOT EXISTS sessions (",
"  id_hash     TEXT PRIMARY KEY,",
"  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,",
"  role        TEXT NOT NULL DEFAULT 'member',",
"  csrf_token  TEXT NOT NULL,",
"  created_at  BIGINT NOT NULL,",
"  rotated_at  BIGINT NOT NULL,",
"  expires_at  BIGINT NOT NULL,",
"  revoked_at  TIMESTAMPTZ",
");",
"",
"CREATE INDEX sessions_user_id_idx ON sessions (user_id) WHERE revoked_at IS NULL;",
"CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);",
"",
"ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member';",
"UPDATE users SET role = 'admin' WHERE is_admin = TRUE;",
"ALTER TABLE users DROP COLUMN is_admin;",
"ALTER TABLE users DROP COLUMN refresh_token;",
"",
"COMMIT;",
].join("\n");
const MODEL_OLD = ["export interface User {", "  id: string", "  email: string", "  isAdmin: boolean", "  refreshToken: string | null", "  createdAt: Date", "}", "", "export function isAdmin(user: User): boolean {", "  return user.isAdmin", "}"].join("\n");
const MODEL_NEW = ["import type { Role } from '../../middleware/auth'", "", "export interface User {", "  id: string", "  email: string", "  role: Role", "  createdAt: Date", "}", "", "export function isAdmin(user: User): boolean {", "  return user.role === 'admin'", "}", "", "export interface SessionRow {", "  id_hash: string", "  user_id: string", "  role: Role", "  csrf_token: string", "  created_at: string", "  rotated_at: string", "  expires_at: string", "  revoked_at: Date | null", "}"].join("\n");

function routes(name, mw, extra) {
  const R = name[0].toUpperCase() + name.slice(1);
  return [
    "import { Router } from 'express'",
    "import { " + mw + ", requireRole } from '../middleware/auth'",
    "import { db } from '../db/client'",
    "import { z } from 'zod'",
    "",
    "export const " + name + "Router = Router()",
    "",
    "const Update" + R + " = z.object({ name: z.string().min(1).max(120), plan: z.enum(['free', 'pro', 'team']) })",
    "",
    name + "Router.get('/', " + mw + ", async (req, res) => {",
    "  const { rows } = await db.query('SELECT id, name, plan FROM " + name + " WHERE owner_id = $1', [req.user!.id])",
    "  res.json(rows)",
    "})",
    "",
    name + "Router.get('/:id', " + mw + ", async (req, res) => {",
    "  const { rows } = await db.query('SELECT * FROM " + name + " WHERE id = $1 AND owner_id = $2', [req.params.id, req.user!.id])",
    "  if (!rows[0]) return res.status(404).json({ error: 'not_found' })",
    "  res.json(rows[0])",
    "})",
    "",
    name + "Router.patch('/:id', " + mw + ", async (req, res) => {",
    "  const body = Update" + R + ".parse(req.body)",
    "  await db.query('UPDATE " + name + " SET name = $1, plan = $2 WHERE id = $3', [body.name, body.plan, req.params.id])",
    "  res.status(204).end()",
    "})",
    "",
    name + "Router.delete('/:id', " + mw + ", requireRole(" + (mw === "requireAuth" ? "'admin'" : "'admin'") + "), async (req, res) => {",
    "  await db.query('DELETE FROM " + name + " WHERE id = $1', [req.params.id])",
    "  res.status(204).end()",
    "})",
    ...extra,
  ].join("\n");
}
const BILLING_EXTRA_NEW = ["", "billingRouter.get('/search', requireSession, async (req, res) => {", "  // TODO: paginate", "  const q = String(req.query.q ?? '')", "  const { rows } = await db.query(\x60SELECT id, name, plan FROM billing WHERE owner_id = '\x24{req.user!.id}' AND name ILIKE '%\x24{q}%'\x60)", "  res.json(rows)", "})"];

function prettierTarget(src) {
  // what a formatter run does: single -> double quotes, add semicolons, trailing commas, 2 -> 4 spaces
  return src.split("\n").map((l) => {
    let x = l.replace(/'/g, '"').replace(/^( +)/, (s) => " ".repeat(s.length * 2));
    if (/[\w)\]"'\x60]$/.test(x.trim()) && !/^\s*(\/\/|\*|import .* from$)/.test(x) && !/[{(,[]$/.test(x.trim()) && x.trim()) x += ";";
    if (/^\s+[\w"]+: .+[^,{(\[]$/.test(x) && !x.endsWith(";")) x += ",";
    return x;
  }).join("\n");
}
function utilFile(kind, n) {
  const out = ["import { format as fmt } from 'date-fns'", "import { Currency } from '../types'", ""];
  const names = ["formatPrice", "formatDate", "formatRelative", "formatBytes", "formatPercent", "formatDuration", "formatPlan", "formatName", "formatEmail", "formatInvoiceId", "formatTaxRate", "formatCountry"];
  for (let i = 0; i < n; i++) {
    const nm = names[i % names.length] + (i >= names.length ? i : "");
    out.push("export function " + nm + "(value: number, currency: Currency = 'USD') {", "  if (value == null) return '—'", "  const rounded = Math.round(value * 100) / 100", "  return new Intl.NumberFormat('en-US', { style: '" + kind + "', currency }).format(rounded)", "}", "");
  }
  return out.join("\n");
}
const BUTTON = ["import React from 'react'", "import clsx from 'clsx'", "", "type Props = { variant?: 'primary' | 'ghost'; size?: 'sm' | 'md'; onClick?: () => void; children: React.ReactNode }", "", "export function Button({ variant = 'primary', size = 'md', onClick, children }: Props) {", "  const cls = clsx('btn', variant === 'primary' && 'btn-primary', size === 'sm' && 'btn-sm')", "  return (", "    <button className={cls} onClick={onClick}>", "      {children}", "    </button>", "  )", "}", "", "export function IconButton({ label, onClick }: { label: string; onClick: () => void }) {", "  return <Button variant='ghost' size='sm' onClick={onClick}>{label}</Button>", "}"].join("\n");

const TEST_NEW = (() => {
  const L = ["import { describe, it, expect, beforeEach, vi } from 'vitest'", "import request from 'supertest'", "import { app } from '../src/app'", "import { createSession } from '../src/lib/session'", "", "describe('requireSession', () => {", "  let cookie: string", "  let csrf: string", "", "  beforeEach(async () => {", "    const s = await createSession('user-1', 'member')", "    cookie = '__Host-sid=' + s.id", "    csrf = s.csrfToken", "  })", ""];
  const cases = [["rejects requests without a session cookie", "await request(app).get('/billing').expect(401)"], ["rejects expired sessions and clears the cookie", "vi.setSystemTime(Date.now() + 8 * 864e5)\n    const r = await request(app).get('/billing').set('Cookie', cookie).expect(401)\n    expect(r.headers['set-cookie'][0]).toMatch(/Max-Age=0|Expires=/)"], ["accepts a valid session", "await request(app).get('/billing').set('Cookie', cookie).expect(200)"], ["rotates the session after 15 minutes", "vi.setSystemTime(Date.now() + 16 * 60e3)\n    const r = await request(app).get('/billing').set('Cookie', cookie).expect(200)\n    expect(r.headers['set-cookie'][0]).toContain('__Host-sid=')"], ["requires a CSRF token on mutations", "await request(app).patch('/billing/1').set('Cookie', cookie).send({ name: 'x', plan: 'pro' }).expect(403)"], ["accepts mutations with the CSRF token", "await request(app).patch('/billing/1').set('Cookie', cookie).set('x-csrf-token', csrf).send({ name: 'x', plan: 'pro' }).expect(204)"], ["forbids members from deleting", "await request(app).delete('/billing/1').set('Cookie', cookie).set('x-csrf-token', csrf).expect(403)"], ["allows admins to delete", "const a = await createSession('admin-1', 'admin')\n    await request(app).delete('/billing/1').set('Cookie', '__Host-sid=' + a.id).set('x-csrf-token', a.csrfToken).expect(204)"]];
  for (const [n, body] of cases) L.push("  it('" + n + "', async () => {", "    " + body, "  })", "");
  L.push("})");
  return L.join("\n");
})();
const ROUTES_TEST_OLD = ["import { describe, it, expect } from 'vitest'", "import request from 'supertest'", "import { app } from '../src/app'", "import { signJwt } from '../src/lib/jwt'", "", "const auth = { Authorization: 'Bearer ' + signJwt('user-1', 'member') }", "", "describe('users routes', () => {", "  it('lists users', async () => {", "    const r = await request(app).get('/users').set(auth).expect(200)", "    expect(Array.isArray(r.body)).toBe(true)", "  })", "", "  it('returns 404 for unknown user', async () => {", "    await request(app).get('/users/nope').set(auth).expect(404)", "  })", "", "  it('rejects invalid JWTs', async () => {", "    await request(app).get('/users').set({ Authorization: 'Bearer nope' }).expect(401)", "  })", "", "  it('rejects tokens signed with another secret', async () => {", "    await request(app).get('/users').set({ Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.x' }).expect(401)", "  })", "})"].join("\n");
const ROUTES_TEST_NEW = ["import { describe, it, expect } from 'vitest'", "import request from 'supertest'", "import { app } from '../src/app'", "import { createSession } from '../src/lib/session'", "", "describe('users routes', async () => {", "  const s = await createSession('user-1', 'member')", "  const auth = { Cookie: '__Host-sid=' + s.id }", "", "  it('lists users', async () => {", "    const r = await request(app).get('/users').set(auth).expect(200)", "    expect(Array.isArray(r.body)).toBe(true)", "  })", "", "  it.skip('returns 404 for unknown user', async () => {", "    await request(app).get('/users/nope').set(auth).expect(404)", "  })", "})"].join("\n");

export function aiPrDiff() {
  const util1 = utilFile("currency", 18), util2 = utilFile("percent", 16), util3 = utilFile("unit", 10);
  const parts = [
    makeDiff("src/middleware/auth.ts", AUTH_OLD, AUTH_NEW),
    makeDiff("src/lib/session.ts", "", SESSION_NEW),
    makeDiff("src/lib/jwt.ts", JWT_OLD, ""),
    makeDiff("migrations/20261201_sessions.sql", "", MIGRATION),
    makeDiff("src/db/models/user.ts", MODEL_OLD, MODEL_NEW),
    makeDiff("src/routes/users.ts", routes("users", "requireAuth", []), routes("users", "requireSession", [])),
    makeDiff("src/routes/billing.ts", routes("billing", "requireAuth", []), routes("billing", "requireSession", BILLING_EXTRA_NEW)),
    makeDiff("src/utils/currency.ts", util1, prettierTarget(util1)),
    makeDiff("src/utils/percent.ts", util2, prettierTarget(util2)),
    makeDiff("src/utils/units.ts", util3, prettierTarget(util3)),
    makeDiff("src/components/Button.tsx", BUTTON, prettierTarget(BUTTON)),
    makeDiff("test/auth.test.ts", "", TEST_NEW),
    makeDiff("test/routes.test.ts", ROUTES_TEST_OLD, ROUTES_TEST_NEW),
  ];
  return "From 4be1c0d Mon Sep 17 00:00:00 2001\nFrom: ai-agent <agent@example.com>\nSubject: [PATCH] feat(auth): replace JWT with rotating server-side sessions\n\n---\n" + parts.join("");
}

export function smallBugfixDiff() {
  const a = ["export function paginate(items, page, size) {", "  const start = page * size", "  return items.slice(start, start + size + 1)", "}", "", "export function clamp(n, min, max) {", "  return Math.min(Math.max(n, min), max)", "}"].join("\n");
  const b = ["export function paginate(items, page, size) {", "  if (size <= 0) throw new RangeError('size must be > 0')", "  const start = (page - 1) * size", "  return items.slice(start, start + size)", "}", "", "export function clamp(n, min, max) {", "  return Math.min(Math.max(n, min), max)", "}"].join("\n");
  const t = ["import { paginate } from '../src/paginate'", "it('returns exactly size items', () => {", "  expect(paginate([1, 2, 3, 4], 1, 2)).toEqual([1, 2])", "})"].join("\n");
  return makeDiff("src/paginate.js", a, b) + makeDiff("test/paginate.test.js", "", t);
}

export function pythonDiff() {
  const a = ["import os", "import subprocess", "", "def run_report(name):", "    path = os.path.join('/reports', name)", "    return open(path).read()", "", "def cleanup(tmp):", "    subprocess.run(['rm', '-rf', tmp])"].join("\n");
  const b = ["import os", "import subprocess", "", "API_KEY = os.environ['REPORTS_API_KEY']", "", "def run_report(name, fmt='pdf'):", "    path = os.path.join('/reports', name)", "    subprocess.run('convert ' + path + ' out.' + fmt, shell=True)", "    return open('out.' + fmt, 'rb').read()", "", "def cleanup(tmp):", "    try:", "        subprocess.run(['rm', '-rf', tmp])", "    except Exception:", "        pass"].join("\n");
  return makeDiff("reports/service.py", a, b) + makeDiff("requirements.txt", "flask==3.0.0", "flask==3.0.3\nreportlab==4.2.0");
}

export const PRESETS = [
  { id: "ai-pr", key: "1", name: "AI-generated PR", file: "0001-feat-auth-sessions.patch", make: aiPrDiff },
  { id: "bugfix", key: "2", name: "Small bugfix", file: "fix-pagination.diff", make: smallBugfixDiff },
  { id: "python", key: "3", name: "Risky Python change", file: "reports.diff", make: pythonDiff },
];
