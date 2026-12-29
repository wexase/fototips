/* ---------- clientes e pagamentos pendentes ---------- */
const cKey = (n) => String(n || '').trim().toLowerCase();
const cNome = (n) => String(n || '').trim() || 'Sem cliente';
function clienteNames() {
  const seen = new Map();
  S.jobs.forEach((j) => { const k = cKey(j.cliente); if (k && !seen.has(k)) seen.set(k, String(j.cliente).trim()); });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
function clientesData() {
  const m = new Map();
  S.jobs.forEach((j) => {
    const k = cKey(j.cliente);
    if (!m.has(k)) m.set(k, { key: k, nome: cNome(j.cliente), jobs: [] });
    m.get(k).jobs.push(j);
  });
  return [...m.values()].map((c) => {
    const pend = c.jobs.filter((j) => !j.pago).sort((a, b) => a.data.localeCompare(b.data));
    return { ...c, pend, total: sum(c.jobs), devido: sum(pend), pago: sum(c.jobs.filter((j) => j.pago)) };
  });
}
const daysSince = (d) => Math.round((new Date(todayISO() + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5);
function waitTxt(d) {
  const n = daysSince(d), p = (k) => (k === 1 ? 'dia' : 'dias');
  if (n > 0) return { t: `filmagem há ${n} ${p(n)}`, late: n > 7 };
  if (n === 0) return { t: 'filmagem hoje', late: false };
  return { t: `filmagem em ${-n} ${p(-n)}`, late: false };
}
function pendRow(j, showName) {
  const w = waitTxt(j.data);
  return `<div class="pj"><div><b>${esc(j.titulo)}</b>${showName ? '' : ''}<small class="${w.late ? 'late' : ''}">${fmtDay(j.data)} · ${w.t}</small></div>
    <div style="display:flex;align-items:center;gap:10px"><b style="color:var(--amber)">${brl(j.valor)}</b><button class="btn sm" data-act="markpaid" data-id="${j.id}">Recebi</button></div></div>`;
}

function vClientes() {
  const cs = clientesData(), dev = cs.filter((c) => c.devido > 0).sort((a, b) => b.devido - a.devido);
  const totalDev = sum(dev.map((c) => ({ valor: c.devido })));
  const sorted = [...cs].sort((a, b) => b.total - a.total);
  return `<div class="mh"><h2>Clientes</h2></div>
  <div class="card ${totalDev ? 'pendcard' : ''}"><small class="mut">Total a receber</small>
    <div class="big ${totalDev ? 'amber' : 'g'}">${brl(totalDev)}</div>
    <p class="mut" style="margin:0;font-size:14px">${totalDev ? `${(() => { const n = dev.reduce((k, c) => k + c.pend.length, 0); return `${n} ${n === 1 ? 'pagamento em aberto' : 'pagamentos em aberto'} de ${dev.length} ${dev.length === 1 ? 'cliente' : 'clientes'}.`; })()}` : 'Tudo pago. Nenhum cliente te devendo.'}</p></div>
  ${dev.map((c) => `<div class="card"><div class="goalh"><button data-act="client" data-key="${esc(c.key)}" style="text-align:left"><b>${esc(c.nome)} ›</b></button><b class="amber">${brl(c.devido)}</b></div>
    ${c.pend.map((j) => pendRow(j)).join('')}</div>`).join('')}
  <h4>Todos os clientes</h4>
  ${sorted.length ? sorted.map((c) => `<button class="job" data-act="client" data-key="${esc(c.key)}"><div class="jt"><b>${esc(c.nome)}</b><span>${brl(c.total)}</span></div>
    <div class="jm">${c.jobs.length} ${c.jobs.length === 1 ? 'filmagem' : 'filmagens'}${c.devido ? ` <em class="pend">deve ${brl(c.devido)}</em>` : ' <em class="ok">Em dia</em>'}</div></button>`).join('') : '<div class="empty">Seus clientes aparecem aqui quando você marcar filmagens.</div>'}`;
}

function clientSheet(key) {
  const c = clientesData().find((x) => x.key === key);
  if (!c) { closeSheet(); return; }
  S.csel = key;
  const hist = [...c.jobs].sort((a, b) => b.data.localeCompare(a.data));
  sheet(`<h3>${esc(c.nome)}</h3>
    <div class="stat3"><div><small>Faturado</small><b>${brl(c.total)}</b></div><div><small>Recebido</small><b>${brl(c.pago)}</b></div><div><small>A receber</small><b class="${c.devido ? 'amber' : ''}">${brl(c.devido)}</b></div></div>
    ${c.pend.length ? `<h4 style="margin-top:14px">Em aberto</h4>${c.pend.map((j) => pendRow(j)).join('')}${c.pend.length > 1 ? `<button class="btn ghost" data-act="markall" data-key="${esc(key)}">Marcar tudo como pago</button>` : ''}` : '<p class="mut" style="margin:10px 0 0">Nenhum pagamento em aberto.</p>'}
    <h4>Histórico</h4>${hist.map((j) => jobCard(j, true)).join('')}
    <button class="btn ghost" data-act="closesheet">Fechar</button>`, 'client');
}

async function setPaid(j) {
  const job = { id: j.id, data: j.data, titulo: j.titulo, cliente: j.cliente, valor: j.valor, pago: true, descricao: j.descricao };
  await api('save_job', { job });
}
Object.assign(ACTS, {
  client(d) { clientSheet(d.key || ''); },
  async markpaid(d) {
    const j = byId(S.jobs, d.id); if (!j) return;
    const ok = await run(() => setPaid(j));
    if (!ok) return;
    await refresh(true); toast('Marcado como pago', true);
    if (S.sheet && S.sheet.type === 'client') clientSheet(S.csel);
  },
  async markall(d) {
    const c = clientesData().find((x) => x.key === (d.key || '')); if (!c) return;
    const back = () => clientSheet(c.key);
    if (!(await confirmSheet('Marcar tudo como pago?', `${c.pend.length} filmagens de ${c.nome}, ${brl(c.devido)} no total.`, 'Marcar como pago', back))) return;
    const ok = await run(async () => { for (const j of c.pend) await setPaid(j); });
    await refresh(true);
    if (ok) { toast('Tudo marcado como pago', true); closeSheet(); }
  },
});
