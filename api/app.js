import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const SECRET = process.env.APP_SECRET;
const TOKEN_DAYS = 90;

let sql = null;
let ready = null;

class UserError extends Error {}
const bad = (m) => { throw new UserError(m); };

function init() {
  if (!ready) {
    ready = (async () => {
      sql = neon(DB_URL);
      const stmts = [
        `CREATE TABLE IF NOT EXISTS groups (
          id SERIAL PRIMARY KEY, nome TEXT NOT NULL, codigo TEXT UNIQUE NOT NULL,
          created_at TIMESTAMPTZ DEFAULT now())`,
        `CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY, nome TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
          salt TEXT NOT NULL, hash TEXT NOT NULL, group_id INT NOT NULL REFERENCES groups(id),
          created_at TIMESTAMPTZ DEFAULT now())`,
        `CREATE TABLE IF NOT EXISTS jobs (
          id SERIAL PRIMARY KEY, group_id INT NOT NULL, data DATE NOT NULL,
          titulo TEXT NOT NULL, cliente TEXT DEFAULT '', valor INT DEFAULT 0,
          pago BOOLEAN DEFAULT FALSE, descricao TEXT DEFAULT '', autor TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT now())`,
        `CREATE TABLE IF NOT EXISTS goals (
          id SERIAL PRIMARY KEY, group_id INT NOT NULL, nome TEXT NOT NULL,
          alvo INT NOT NULL, guardado INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now())`,
        `CREATE TABLE IF NOT EXISTS expenses (
          id SERIAL PRIMARY KEY, group_id INT NOT NULL, data DATE NOT NULL,
          descricao TEXT NOT NULL, categoria TEXT DEFAULT 'Outros', valor INT DEFAULT 0,
          created_at TIMESTAMPTZ DEFAULT now())`,
        `CREATE TABLE IF NOT EXISTS memberships (
          user_id INT NOT NULL REFERENCES users(id), group_id INT NOT NULL REFERENCES groups(id),
          joined_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (user_id, group_id))`,
        `INSERT INTO memberships (user_id, group_id) SELECT id, group_id FROM users ON CONFLICT DO NOTHING`,
        `CREATE INDEX IF NOT EXISTS jobs_group_idx ON jobs(group_id)`,
        `CREATE INDEX IF NOT EXISTS goals_group_idx ON goals(group_id)`,
        `CREATE INDEX IF NOT EXISTS expenses_group_idx ON expenses(group_id)`,
      ];
      for (const s of stmts) await sql.query(s);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/* ---------- segurança ---------- */
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verify(token) {
  if (typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const exp = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(exp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
const hashPass = (senha, salt) => crypto.scryptSync(senha, salt, 32).toString('hex');
function tokenFor(u) {
  return sign({ uid: u.id, gid: u.group_id, nome: u.nome, exp: Date.now() + TOKEN_DAYS * 86400000 });
}

/* ---------- validação ---------- */
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const cents = (v) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 2000000000) bad('Valor inválido');
  return n;
};
const dateOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const newCode = () => {
  const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(6), (x) => al[x % al.length]).join('');
};

/* ---------- ações ---------- */
async function register(b) {
  const nome = str(b.nome, 60) || bad('Informe seu nome');
  const email = str(b.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('E-mail inválido');
  const senha = String(b.senha ?? '');
  if (senha.length < 6) bad('A senha precisa ter pelo menos 6 caracteres');

  let gid;
  const codigo = str(b.codigo, 12).toUpperCase();
  if (codigo) {
    const g = await sql.query('SELECT id FROM groups WHERE codigo=$1', [codigo]);
    if (!g.length) bad('Código do grupo não encontrado');
    gid = g[0].id;
  }
  const exists = await sql.query('SELECT 1 FROM users WHERE email=$1', [email]);
  if (exists.length) bad('Este e-mail já tem cadastro. Use "Entrar".');

  if (!gid) {
    const g = await sql.query('INSERT INTO groups (nome, codigo) VALUES ($1,$2) RETURNING id',
      [str(b.grupo, 60) || 'FotoTips', newCode()]);
    gid = g[0].id;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const u = await sql.query(
    'INSERT INTO users (nome,email,salt,hash,group_id) VALUES ($1,$2,$3,$4,$5) RETURNING id,nome,group_id',
    [nome, email, salt, hashPass(senha, salt), gid]);
  await sql.query('INSERT INTO memberships (user_id,group_id) VALUES ($1,$2)', [u[0].id, gid]);
  return { token: tokenFor(u[0]) };
}

async function login(b) {
  const email = str(b.email, 120).toLowerCase();
  const r = await sql.query('SELECT id,nome,group_id,salt,hash FROM users WHERE email=$1', [email]);
  const u = r[0];
  const ok = u && crypto.timingSafeEqual(
    Buffer.from(hashPass(String(b.senha ?? ''), u.salt)), Buffer.from(u.hash));
  if (!ok) bad('E-mail ou senha incorretos');
  return { token: tokenFor(u) };
}

async function list(p) {
  const g = p.gid;
  const [grp, members, jobs, goals, expenses, groups] = await Promise.all([
    sql.query('SELECT id,nome,codigo FROM groups WHERE id=$1', [g]),
    sql.query('SELECT u.nome FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.group_id=$1 ORDER BY m.joined_at, u.id', [g]),
    sql.query(`SELECT id, to_char(data,'YYYY-MM-DD') AS data, titulo, cliente, valor, pago, descricao, autor
               FROM jobs WHERE group_id=$1 ORDER BY data, id`, [g]),
    sql.query('SELECT id,nome,alvo,guardado FROM goals WHERE group_id=$1 ORDER BY id', [g]),
    sql.query(`SELECT id, to_char(data,'YYYY-MM-DD') AS data, descricao, categoria, valor
               FROM expenses WHERE group_id=$1 ORDER BY data DESC, id DESC`, [g]),
    sql.query(`SELECT g.id, g.nome, g.codigo, (SELECT COUNT(*)::int FROM memberships x WHERE x.group_id=g.id) AS membros
               FROM groups g JOIN memberships m ON m.group_id=g.id WHERE m.user_id=$1 ORDER BY m.joined_at, g.id`, [p.uid]),
  ]);
  if (!grp.length) bad('Grupo não encontrado');
  return { user: { nome: p.nome }, group: grp[0], groups, members, jobs, goals, expenses };
}

async function saveJob(p, b) {
  const j = b.job || {};
  const f = [
    dateOk(j.data) ? j.data : bad('Data inválida'),
    str(j.titulo, 120) || bad('Dê um título ao trabalho'),
    str(j.cliente, 120), cents(j.valor), !!j.pago, str(j.descricao, 2000), p.nome,
  ];
  if (j.id) {
    const r = await sql.query(
      'UPDATE jobs SET data=$1,titulo=$2,cliente=$3,valor=$4,pago=$5,descricao=$6,autor=$7 WHERE id=$8 AND group_id=$9 RETURNING id',
      [...f, Number(j.id), p.gid]);
    if (!r.length) bad('Trabalho não encontrado');
  } else {
    await sql.query(
      'INSERT INTO jobs (data,titulo,cliente,valor,pago,descricao,autor,group_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [...f, p.gid]);
  }
  return { ok: true };
}

async function saveExpense(p, b) {
  const x = b.expense || {};
  const f = [
    dateOk(x.data) ? x.data : bad('Data inválida'),
    str(x.descricao, 120) || bad('Descreva a despesa'),
    str(x.categoria, 40) || 'Outros', cents(x.valor),
  ];
  if (x.id) {
    const r = await sql.query(
      'UPDATE expenses SET data=$1,descricao=$2,categoria=$3,valor=$4 WHERE id=$5 AND group_id=$6 RETURNING id',
      [...f, Number(x.id), p.gid]);
    if (!r.length) bad('Despesa não encontrada');
  } else {
    await sql.query('INSERT INTO expenses (data,descricao,categoria,valor,group_id) VALUES ($1,$2,$3,$4,$5)', [...f, p.gid]);
  }
  return { ok: true };
}

async function saveGoal(p, b) {
  const x = b.goal || {};
  const nome = str(x.nome, 80) || bad('Dê um nome à meta');
  const alvo = cents(x.alvo);
  if (alvo <= 0) bad('O valor da meta precisa ser maior que zero');
  const guardado = cents(x.guardado ?? 0);
  if (x.id) {
    const r = await sql.query('UPDATE goals SET nome=$1,alvo=$2,guardado=$3 WHERE id=$4 AND group_id=$5 RETURNING id',
      [nome, alvo, guardado, Number(x.id), p.gid]);
    if (!r.length) bad('Meta não encontrada');
  } else {
    await sql.query('INSERT INTO goals (nome,alvo,guardado,group_id) VALUES ($1,$2,$3,$4)', [nome, alvo, guardado, p.gid]);
  }
  return { ok: true };
}

async function deposit(p, b) {
  const v = cents(b.valor);
  const r = await sql.query('UPDATE goals SET guardado=guardado+$1 WHERE id=$2 AND group_id=$3 RETURNING id',
    [v, Number(b.id), p.gid]);
  if (!r.length) bad('Meta não encontrada');
  return { ok: true };
}

const memberGroups = (uid) => sql.query('SELECT group_id FROM memberships WHERE user_id=$1 ORDER BY joined_at, group_id', [uid]);

async function activeGroup(p, req, strict) {
  const want = Number(req);
  const rows = await memberGroups(p.uid);
  if (!rows.length) bad('Você não faz parte de nenhum grupo');
  if (want && rows.some((r) => r.group_id === want)) return want;
  if (want && strict) bad('Você não faz parte deste grupo');
  return rows[0].group_id;
}

async function createGroup(p, b) {
  const nome = str(b.nome, 60) || bad('Dê um nome ao grupo');
  const g = await sql.query('INSERT INTO groups (nome,codigo) VALUES ($1,$2) RETURNING id', [nome, newCode()]);
  await sql.query('INSERT INTO memberships (user_id,group_id) VALUES ($1,$2)', [p.uid, g[0].id]);
  return { gid: g[0].id };
}

async function joinGroup(p, b) {
  const codigo = str(b.codigo, 12).toUpperCase() || bad('Digite o código do grupo');
  const g = await sql.query('SELECT id FROM groups WHERE codigo=$1', [codigo]);
  if (!g.length) bad('Código do grupo não encontrado');
  await sql.query('INSERT INTO memberships (user_id,group_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [p.uid, g[0].id]);
  return { gid: g[0].id };
}

async function leaveGroup(p, b) {
  const gid = await activeGroup(p, b.gid, true);
  if ((await memberGroups(p.uid)).length <= 1) bad('Este é o seu único grupo. Crie ou entre em outro antes de sair.');
  const n = await sql.query('SELECT COUNT(*)::int AS n FROM memberships WHERE group_id=$1', [gid]);
  if (n[0].n <= 1) bad('Você é o único membro deste grupo. Chame alguém com o código antes de sair, para não perder os dados.');
  await sql.query('DELETE FROM memberships WHERE user_id=$1 AND group_id=$2', [p.uid, gid]);
  return { ok: true };
}

async function deleteGroup(p, b) {
  const gid = await activeGroup(p, b.gid, true);
  if ((await memberGroups(p.uid)).length <= 1) bad('Este é o seu único grupo. Crie ou entre em outro antes de excluir.');
  const n = await sql.query('SELECT COUNT(*)::int AS n FROM memberships WHERE group_id=$1', [gid]);
  if (n[0].n > 1) bad('Só dá para excluir um grupo quando você é o único membro. Peça para os outros saírem antes.');
  await sql.query('UPDATE users u SET group_id=(SELECT m.group_id FROM memberships m WHERE m.user_id=u.id AND m.group_id<>$1 ORDER BY m.joined_at LIMIT 1) WHERE u.group_id=$1', [gid]);
  for (const t of ['jobs', 'goals', 'expenses']) await sql.query(`DELETE FROM ${t} WHERE group_id=$1`, [gid]);
  await sql.query('DELETE FROM memberships WHERE group_id=$1', [gid]);
  await sql.query('DELETE FROM groups WHERE id=$1', [gid]);
  return { ok: true };
}

const TABLES = { del_job: 'jobs', del_expense: 'expenses', del_goal: 'goals' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método inválido' });
  if (!DB_URL || !SECRET) {
    return res.status(500).json({ erro: 'O servidor ainda não está configurado (banco de dados ou chave).' });
  }
  try {
    await init();
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
    b = b || {};

    if (b.action === 'register') return res.json(await register(b));
    if (b.action === 'login') return res.json(await login(b));

    const p = verify(b.token);
    if (!p) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.' });

    if (b.action === 'create_group') return res.json(await createGroup(p, b));
    if (b.action === 'join_group') return res.json(await joinGroup(p, b));
    if (b.action === 'leave_group') return res.json(await leaveGroup(p, b));
    if (b.action === 'delete_group') return res.json(await deleteGroup(p, b));

    const c = { ...p, gid: await activeGroup(p, b.gid, b.action !== 'list') };
    switch (b.action) {
      case 'list': return res.json(await list(c));
      case 'save_job': return res.json(await saveJob(c, b));
      case 'save_expense': return res.json(await saveExpense(c, b));
      case 'save_goal': return res.json(await saveGoal(c, b));
      case 'deposit_goal': return res.json(await deposit(c, b));
      case 'del_job': case 'del_expense': case 'del_goal':
        await sql.query(`DELETE FROM ${TABLES[b.action]} WHERE id=$1 AND group_id=$2`, [Number(b.id), c.gid]);
        return res.json({ ok: true });
      default: return res.status(400).json({ erro: 'Ação desconhecida' });
    }
  } catch (e) {
    if (e instanceof UserError) return res.status(400).json({ erro: e.message });
    console.error(e);
    return res.status(500).json({ erro: 'Erro no servidor. Tente de novo em instantes.' });
  }
}
