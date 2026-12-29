/* ---------- Calendário do iPhone: assinatura (webcal) e "adicionar" por filmagem ---------- */
(function () {
  let calT = null, calG = 0;
  async function calToken() {
    if (calT && calG === S.gid) return calT;
    let r;
    try {
      r = await fetch('/api/cal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, gid: S.gid }) });
    } catch { const e = new Error('Sem conexão'); e.offline = true; throw e; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Erro');
    calT = j.t; calG = S.gid; return calT;
  }
  const feed = (t) => `${location.host}/api/cal?t=${encodeURIComponent(t)}`;

  const baseG = vGrupo;
  vGrupo = function () {
    const h = baseG();
    const card = `<div class="card"><small class="mut">Calendário do iPhone</small>
      <p style="margin:8px 0 0;font-size:14px">Mostra as filmagens deste grupo no app Calendário do iPhone, com alerta às 9h da véspera e às 8h do dia. Atualiza sozinho.</p>
      <button class="btn sm" data-act="calsub">Assinar no iPhone</button><button class="btn sm ghost" data-act="calcopy">Copiar link</button></div>`;
    const k = h.indexOf('<button class="btn ghost danger" data-act="logout">');
    return k < 0 ? h : h.slice(0, k) + card + h.slice(k);
  };

  const baseJ = jobForm;
  jobForm = function (j) {
    baseJ(j);
    if (j && j.id) {
      const c = document.querySelector('#sheet [data-act=canceljob]');
      if (c) c.insertAdjacentHTML('beforebegin', `<button class="btn ghost" data-act="caladd" data-id="${j.id}">Adicionar ao Calendário do iPhone</button>`);
    }
  };

  Object.assign(ACTS, {
    async calsub() { await run(async () => { location.href = 'webcal://' + feed(await calToken()); }); },
    async caladd(d) { await run(async () => { const t = await calToken(); window.open(`/api/cal?t=${encodeURIComponent(t)}&job=${encodeURIComponent(d.id)}`, '_blank'); }); },
    async calcopy() {
      await run(async () => {
        const url = 'https://' + feed(await calToken());
        try { await navigator.clipboard.writeText(url); toast('Link copiado. No iPhone: Ajustes > Calendário > Contas > Adicionar conta > Outra > Adicionar calendário assinado.', true); }
        catch { toast('Não consegui copiar. Use o botão Assinar no iPhone.'); }
      });
    },
  });
})();
