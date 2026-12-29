/* ---------- lembretes na Agenda: hoje, amanhã e próxima filmagem ---------- */
(function () {
  const st = document.createElement('style');
  st.textContent = `.remind{background:linear-gradient(135deg,#12301f,#16181a 70%);border:1px solid #1d5a35;border-radius:18px;padding:14px 16px;margin:4px 0 14px}
.remind h5{margin:0 0 8px;font-size:12px;font-weight:700;color:var(--green);text-transform:uppercase;letter-spacing:.6px}
.remind .rj{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;text-align:left;padding:8px 0;border-top:1px solid #1d3a29}
.remind .rj:first-of-type{border-top:0}
.remind .rj b{display:block;font-size:16px}
.remind .rj small{color:var(--mut);font-size:13px}
.remind .tag{flex-shrink:0;font-size:12px;font-weight:700;padding:4px 10px;border-radius:99px;background:var(--green);color:#06210f}
.remind .tag.soft{background:var(--card2);color:var(--txt)}
.owe{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;background:#2a2110;border:1px solid #4a3a1a;color:var(--amber);border-radius:14px;padding:11px 14px;margin:0 0 14px;font-size:14px}`;
  document.head.appendChild(st);

  const addDays = (iso0, n) => { const d = new Date(iso0 + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };
  const row = (j, tag, soft) => `<button class="rj" data-act="editjob" data-id="${j.id}"><span><b>${esc(j.titulo)}</b><small>${j.cliente ? esc(j.cliente) : 'Sem cliente'} · ${brl(j.valor)}${j.pago ? '' : ' · a receber'}</small></span><span class="tag${soft ? ' soft' : ''}">${tag}</span></button>`;

  function lembretes() {
    const t = todayISO(), am = addDays(t, 1);
    const hoje = S.jobs.filter((j) => j.data === t), amanha = S.jobs.filter((j) => j.data === am);
    let html = '';
    if (hoje.length || amanha.length) {
      html = `<div class="remind"><h5>Atenção</h5>${hoje.map((j) => row(j, 'Hoje')).join('')}${amanha.map((j) => row(j, 'Amanhã', true)).join('')}</div>`;
    } else {
      const prox = S.jobs.filter((j) => j.data > t).sort((a, b) => a.data.localeCompare(b.data))[0];
      if (prox) {
        const n = Math.round((new Date(prox.data + 'T12:00:00') - new Date(t + 'T12:00:00')) / 864e5);
        html = `<div class="remind"><h5>Próxima filmagem</h5>${row(prox, `em ${n} dias`, true)}</div>`;
      }
    }
    const dev = S.jobs.filter((j) => !j.pago && j.data <= t);
    if (dev.length) html += `<button class="owe" data-act="tab" data-tab="clientes"><span>Você tem ${brl(sum(dev))} a receber</span><b>Ver ›</b></button>`;
    return html;
  }

  const base = vAgenda;
  vAgenda = function () {
    const h = base();
    const k = h.indexOf('<div class="card"><div class="wk">');
    return k < 0 ? h : h.slice(0, k) + lembretes() + h.slice(k);
  };
})();
