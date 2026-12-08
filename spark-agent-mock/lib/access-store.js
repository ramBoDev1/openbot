import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const SCRYPT = {N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024};
const DAY = 24 * 60 * 60 * 1000;
const windows = new Map();
let activeHashes = 0;
let singleton;
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(32);

export function accountName(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{2,39}$/i.test(value.trim())
    ? value.trim().toLowerCase() : null;
}

async function hashPassword(password, salt) {
  return derive(password, salt, 32, SCRYPT);
}

function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function database() {
  const path = resolve(/* turbopackIgnore: true */ process.env.AGENT_LAB_DB_PATH || '.agent-lab/agent.sqlite');
  if (singleton?.path === path) return singleton.db;
  mkdirSync(/* turbopackIgnore: true */ dirname(path), {recursive:true,mode:0o700});
  try {closeSync(openSync(/* turbopackIgnore: true */ path, 'wx', 0o600));}
  catch (error) {if (error.code !== 'EEXIST') throw error;}
  const db = new DatabaseSync(path, {timeout:3000});
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS membership (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace TEXT NOT NULL, PRIMARY KEY(account_id, workspace)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, account_id TEXT NOT NULL, workspace TEXT NOT NULL,
      created INTEGER NOT NULL, payload TEXT NOT NULL,
      FOREIGN KEY(account_id, workspace) REFERENCES membership(account_id, workspace) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS runs_scope ON runs(account_id, workspace, created DESC);
  `);
  singleton = {db, path};
  return db;
}

export async function provision(username, workspace, password) {
  const normalized = accountName(username);
  if (!normalized || typeof password !== 'string' || password.length < 24 || password.length > 128)
    throw new Error('Use a valid username and strong generated password.');
  const salt=randomBytes(16), id=randomUUID(), hash=await hashPassword(password, salt);
  const db=database();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO accounts VALUES (?,?,?,?)').run(id, normalized, salt, hash);
    db.prepare('INSERT INTO membership VALUES (?,?)').run(id,workspace);
    db.exec('COMMIT');
    return id;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function removeAccount(username) {
  return database().prepare('DELETE FROM accounts WHERE username=?').run(accountName(username)).changes;
}

export async function verifyLogin(username, password) {
  const normalized = accountName(username);
  if (!normalized || typeof password !== 'string' || password.length < 1 || password.length > 128)
    return {status:401};
  const row = database().prepare('SELECT * FROM accounts WHERE username=?').get(normalized);
  const now = Date.now();
  for (const [key, value] of windows) if (value.until <= now) windows.delete(key);
  function limited(key, max) {
    const entry = windows.get(key) || {count:0, until:now+60_000};
    if (entry.count >= max) return true;
    entry.count++;
    windows.set(key, entry);
    return false;
  }
  // Fixed window limit and one expensive hash at a time on the pilot server.
  if (activeHashes >= 1 || limited('global',30) || limited('account:'+normalized,8)) return {status:429};
  activeHashes++;
  try {
    const incoming = await hashPassword(password, row?.salt ?? dummySalt);
    if (!timingSafeEqual(incoming, Buffer.from(row?.hash ?? dummyHash)) || !row) return {status:401};
    return {status:200, id:row.id};
  } finally {activeHashes--;}
}

export function createSession(accountId) {
  const db=database(), now=Date.now(), maxAge=DAY / 1000;
  const token=randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),accountId,now+DAY);
  return {token, maxAge};
}

export function sessionAccount(token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) return null;
  return database().prepare(`
    SELECT a.id,a.username FROM accounts a JOIN sessions s ON s.account_id = a.id
      WHERE s.token_hash = ? AND s.expires > ?
  `).get(digest(token),Date.now()) || null;
}

export function revokeSession(token) {
  if (/^[A-Za-z0-9_-]{43}$/.test(token || '')) database().prepare(
    'DELETE FROM sessions WHERE token_hash=?').run(digest(token));
}

export function memberships(id) {
  return database().prepare('SELECT workspace FROM membership WHERE account_id=? ORDER BY workspace')
    .all(id).map(x => x.workspace);
}

export function recordRun(id, workspace, payload) {
  const db=database(), runId=randomUUID();
  db.prepare('INSERT INTO runs VALUES (?,?,?,?,?)').run(runId,id,workspace,Date.now(),JSON.stringify(payload));
  db.prepare('DELETE FROM runs WHERE account_id=? AND workspace=? AND id NOT IN (SELECT id FROM runs WHERE account_id=? AND workspace=? ORDER BY created DESC, id DESC LIMIT 100)').run(id,workspace,id,workspace);
  return runId;
}

export function readRun(id, workspace, runId) {
  const row=database().prepare('SELECT id,payload FROM runs WHERE account_id=? AND workspace=? AND id=?')
    .get(id,workspace,runId);
  return row ? {id:row.id,...JSON.parse(row.payload)} : null;
}

export function listRuns(id, workspace) {
  return database().prepare('SELECT id,payload FROM runs WHERE account_id=? AND workspace=? ORDER BY created DESC, id DESC LIMIT 25')
    .all(id,workspace).reverse().map(row => ({id:row.id,...JSON.parse(row.payload)}));
}

export function clearRuns(id, workspace) {
  database().prepare('DELETE FROM runs WHERE account_id=? AND workspace=?').run(id,workspace);
}
