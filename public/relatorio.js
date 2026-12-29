/* ---------- relatório mensal: PDF (imprimir) e planilha CSV ---------- */
(function () {
  const st = document.createElement('style');
  st.textContent = `#printarea{display:none}
@media print{
  body>*:not(#printarea){display:none!important}
  html,body{background:#fff!important;height:auto!important}
  #printarea{display:block;color:#111;font:13px/1.45 -apple-system,Segoe UI,Roboto,sans-serif;padding:8px}
  #printarea h1{font-size:20px;margin:0 0 2px}#printarea h2{font-size:14px;margin:18px 0 6px}
  #printarea table{width:100%;border-collapse:collapse}
  #printarea th,#printarea td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left}
  #printarea td.r,#printarea th.r{text-align:right}
  #printarea .sum td{border:0;padding:2px 6px}
}`;
  document.head.appendChild(st);
  const pa = document.createElement('div'); pa.id = 'printarea'; document.body.appendChild(pa);

  const mesDados = () => {
    const k = ymKey(S.y, S.m);
    const jobs = S.jobs.filter((j) => j.data.startsWith(k)).sort((a, b) => a.data.localeCompare(b.data));
    const exps = S.expenses.filter((x) => x.data.startsWith(k)).sort((a, b) => a.data.localeCompare(b.data));
    const ganho = sum(jobs), rec = sum(jobs.filter((j) => j.pago)), desp = sum(exps);
    return { jobs, exps, ganho, rec, desp, lucro: ganho - desp };
  };
  const dBR = (d) => d.split('-').reverse().join('/');
  const titulo = () => `${MESES[S.m]} ${S.y}`;

  function relatorioSheet() {
    const d = mesDados();
    sheet(`<h3>Relatório de ${titulo()}</h3>
      <div class="stat3"><div><small>Ganho</small><b>${brl(d.ganho)}</b></div><div><small>Despesas</small><b>${brl(d.desp)}</b></div><div><small>Lucro</small><b>${brl(d.lucro)}</b></div></div>
      <p class="mut" style="margin:6px 0 0;font-size:14px">${d.jobs.length} ${d.jobs.length === 1 ? 'filmagem' : 'filmagens'} e ${d.exps.length} ${d.exps.length === 1 ? 'despesa' : 'despesas'} neste mês. Para outro mês, troque na tela de Finanças.</p>
      <button class="btn" data-act="relpdf">Salvar como PDF / imprimir</button>
      <button class="btn ghost" data-act="relcsv">Planilha (CSV, abre no Excel)</button>
      <button class="btn ghost" data-act="closesheet">Fechar</button>`, 'report');
  }

  function printHTML() {
    const d = mesDados();
    const lin = (a) => a.join('');
    return `<h1>Relatório de ${titulo()}</h1><div>${esc(S.group?.nome || '')}</div>
    <h2>Resumo</h2><table class="sum"><tr><td>Ganho do mês</td><td class="r">${brl(d.ganho)}</td></tr><tr><td>Já recebido</td><td class="r">${brl(d.rec)}</td></tr><tr><td>A receber</td><td class="r">${brl(d.ganho - d.rec)}</td></tr><tr><td>Despesas</td><td class="r">${brl(d.desp)}</td></tr><tr><td><b>Lucro</b></td><td class="r"><b>${brl(d.lucro)}</b></td></tr></table>
    <h2>Filmagens</h2><table><tr><th>Data</th><th>Título</th><th>Cliente</th><th>Situação</th><th class="r">Valor</th></tr>${d.jobs.length ? lin(d.jobs.map((j) => `<tr><td>${dBR(j.data)}</td><td>${esc(j.titulo)}</td><td>${esc(j.cliente || '')}</td><td>${j.pago ? 'Pago' : 'A receber'}</td><td class="r">${brl(j.valor)}</td></tr>`)) : '<tr><td colspan="5">Nenhuma filmagem.</td></tr>'}</table>
    <h2>Despesas</h2><table><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="r">Valor</th></tr>${d.exps.length ? lin(d.exps.map((x) => `<tr><td>${dBR(x.data)}</td><td>${esc(x.descricao)}</td><td>${esc(x.categoria)}</td><td class="r">${brl(x.valor)}</td></tr>`)) : '<tr><td colspan="4">Nenhuma despesa.</td></tr>'}</table>`;
  }

  const csvCell = (v) => { v = String(v ?? ''); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const num = (c) => (c / 100).toFixed(2).replace('.', ',');
  function csvText() {
    const d = mesDados();
    const rows = [['Tipo', 'Data', 'Título / Descrição', 'Cliente / Categoria', 'Situação', 'Valor (R$)']];
    d.jobs.forEach((j) => rows.push(['Filmagem', dBR(j.data), j.titulo, j.cliente || '', j.pago ? 'Pago' : 'A receber', num(j.valor)]));
    d.exps.forEach((x) => rows.push(['Despesa', dBR(x.data), x.descricao, x.categoria, '', num(-x.valor)]));
    rows.push([], ['Ganho', '', '', '', '', num(d.ganho)], ['Despesas', '', '', '', '', num(-d.desp)], ['Lucro', '', '', '', '', num(d.lucro)]);
    return '\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  }

  const baseFin = vFin;
  vFin = function () {
    const h = baseFin();
    return h + '<button class="btn ghost" data-act="relatorio">Exportar relatório do mês</button>';
  };

  Object.assign(ACTS, {
    relatorio() { relatorioSheet(); },
    relpdf() {
      pa.innerHTML = printHTML();
      const t = document.title; document.title = `Relatorio FotoTips ${MESES[S.m]} ${S.y}`;
      setTimeout(() => { try { window.print(); } catch { toast('Não foi possível abrir a impressão neste navegador.'); } document.title = t; }, 150);
    },
    async relcsv() {
      const nome = `fototips-${S.y}-${pad(S.m + 1)}.csv`;
      const file = new File([csvText()], nome, { type: 'text/csv' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nome }); return; }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = nome;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
  });
})();
