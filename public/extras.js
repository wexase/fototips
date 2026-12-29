/* ---------- tema claro/escuro e exclusão de grupo ---------- */
(function () {
  const LIGHT = `--bg:#f3f5f4;--card:#ffffff;--card2:#eceff0;--line:#d9dfdd;--txt:#14181a;--mut:#5f6b72;--green:#15a34a;--greenD:#d8f3e3;--red:#d63a3a;--amber:#b36b00`;
  const EXTRA = (sel) => `${sel} nav{background:rgba(255,255,255,.95)}
${sel} .btn{color:#fff}${sel} .btn.ghost{color:var(--txt)}${sel} .btn.danger{color:var(--red)}${sel} .btn.warn{color:#fff}
${sel} em.pend,${sel} #off,${sel} .owe{background:#fdf0d5;border-color:#f0d9a6}
${sel} .pendcard{border-color:#f0d9a6}
${sel} .job p{color:#3b454b}${sel} .grab{background:#c5ccd0}
${sel} #toast{background:#fde8e8;color:#9b1c1c;border-color:#f3b4b4}${sel} #toast.ok{background:#dcf5e6;color:#116b35;border-color:#a6dfbd}
${sel} .sh-bg{background:rgba(20,24,26,.35)}
${sel} .remind{background:linear-gradient(135deg,#dff5e8,#fff 70%);border-color:#a6dfbd}
${sel} .remind .rj{border-top-color:#cfe9d9}${sel} .remind .tag{color:#fff}
${sel} .day.has::after{background:var(--green)}`;
  const st = document.createElement('style');
  st.textContent = `html[data-tema=claro]{${LIGHT}}\n${EXTRA('html[data-tema=claro]')}\n@media (prefers-color-scheme:light){html[data-tema=auto]{${LIGHT}}\n${EXTRA('html[data-tema=auto]')}}`;
  document.head.appendChild(st);

  const meta = document.querySelector('meta[name=theme-color]');
  function aplicar() {
    const t = store.get('ft_tema') || 'escuro';
    document.documentElement.setAttribute('data-tema', t);
    const claro = t === 'claro' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: light)').matches);
    if (meta) meta.setAttribute('content', claro ? '#f3f5f4' : '#0c0d0e');
  }
  aplicar();
  try { window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', aplicar); } catch {}

  const base = vGrupo;
  vGrupo = function () {
    const h = base(), cur = store.get('ft_tema') || 'escuro';
    const opt = (v, l) => `<button data-act="tema" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`;
    const card = `<div class="card"><small class="mut">Aparência</small><div class="seg" style="margin:10px 0 0;grid-template-columns:1fr 1fr 1fr">${opt('escuro', 'Escuro')}${opt('claro', 'Claro')}${opt('auto', 'Automático')}</div></div>`;
    const solo = S.groups.length > 1 && S.members.length === 1;
    const del = solo ? '<button class="btn ghost danger" data-act="delgroup">Excluir este grupo</button>' : '';
    const k = h.indexOf('<button class="btn ghost danger" data-act="logout">');
    return k < 0 ? h : h.slice(0, k) + del + card + h.slice(k);
  };

  Object.assign(ACTS, {
    tema(d) { store.set('ft_tema', d.v); aplicar(); render(); },
    async delgroup() {
      const nome = S.group?.nome || '';
      if (!(await confirmSheet('Excluir este grupo?', `Agenda, finanças e metas de "${nome}" serão apagadas para sempre. Isso não pode ser desfeito.`, 'Excluir grupo'))) return;
      const ok = await run(async () => { await api('delete_group', {}); });
      if (!ok) return;
      S.sig = ''; closeSheet(); await refresh(true); toast('Grupo excluído', true);
    },
  });
})();
