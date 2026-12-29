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
