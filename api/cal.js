    `UID:fototips-${gid}-${j.id}@fototips.vercel.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(j.data)}`,
    `DTEND;VALUE=DATE:${nextDay(j.data)}`,
    `SUMMARY:${esc('🎬 ' + j.titulo + (j.cliente ? ' - ' + j.cliente : ''))}`,
    `DESCRIPTION:${esc(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Filmagem amanhã: ' + j.titulo)}`, 'TRIGGER:-PT15H', 'END:VALARM',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Filmagem hoje: ' + j.titulo)}`, 'TRIGGER:PT8H', 'END:VALARM',
    'END:VEVENT',
  ];
  return lines.map(fold).join('\r\n');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!SECRET || !DB_URL) return res.status(500).json({ erro: 'Servidor não configurado' });
  const sql = neon(DB_URL);
  try {
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
      const p = check((b || {}).token);
      if (!p || !p.uid || !(p.exp > Date.now())) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.' });
      const gid = Number(b.gid);
      const m = await sql.query('SELECT 1 FROM memberships WHERE user_id=$1 AND group_id=$2', [p.uid, gid]);
      if (!m.length) return res.status(403).json({ erro: 'Você não faz parte deste grupo' });
      const body = Buffer.from(JSON.stringify({ gid, cal: 1 })).toString('base64url');
      return res.json({ t: `${body}.${mac(body)}` });
    }
    if (req.method !== 'GET') return res.status(405).json({ erro: 'Método inválido' });
    const p = check(String(req.query?.t || ''));
    if (!p || p.cal !== 1 || !Number.isInteger(p.gid)) return res.status(404).send('Link inválido');
    const g = await sql.query('SELECT nome FROM groups WHERE id=$1', [p.gid]);
    if (!g.length) return res.status(404).send('Grupo não encontrado');
    const only = Number(req.query?.job) || 0;
    const jobs = await sql.query(
      `SELECT id, to_char(data,'YYYY-MM-DD') AS data, titulo, cliente, valor, pago, descricao
       FROM jobs WHERE group_id=$1 ${only ? 'AND id=$2' : ''} ORDER BY data, id`, only ? [p.gid, only] : [p.gid]);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const head = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FotoTips//PT-BR//', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      `X-WR-CALNAME:${esc('FotoTips - ' + g[0].nome)}`, 'X-WR-TIMEZONE:America/Sao_Paulo',
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    ].map(fold).join('\r\n');
    const ics = `${head}\r\n${jobs.map((j) => event(j, p.gid, stamp)).join('\r\n')}${jobs.length ? '\r\n' : ''}END:VCALENDAR\r\n`;
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="fototips${only ? '-filmagem' : ''}.ics"`);
    return res.status(200).send(ics);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ erro: 'Erro no servidor. Tente de novo em instantes.' });
  }
}
