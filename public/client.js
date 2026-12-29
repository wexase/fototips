const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayISO = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); };
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const inputMoney = (c) => (c / 100).toFixed(2).replace('.', ',');
const fmtDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDayLong = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
function parseMoney(s) {
  s = String(s).trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

const now = new Date();
const S = {
  token: store.get('ft_token'), user: null, group: null, members: [], groups: [], gid: Number(store.get('ft_gid')) || 0,
  jobs: [], goals: [], expenses: [],
  tab: 'agenda', y: now.getFullYear(), m: now.getMonth(), sel: todayISO(),
  sheet: null, sig: '',
};

/* ---------- rede ---------- */
async function api(action, payload) {
  let r;
  try {
    r = await fetch('/api/app', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token: S.token, gid: S.gid, ...payload }),
    });
  } catch { const e = new Error('Sem conexão'); e.offline = true; throw e; }
  const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor' }));
  if (r.status === 401 && S.token) { logout(); }
  if (!r.ok) throw new Error(j.erro || 'Erro');
  return j;
}
async function run(fn) {
  try { await fn(); return true; }
  catch (e) { toast(e.offline ? 'Sem conexão. Tente de novo.' : e.message); return false; }
}
let tt;
function toast(m, ok) {
  const t = $('#toast'); t.textContent = m; t.classList.toggle('ok', !!ok); t.classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3500);
}
function setOnline(ok) { $('#off').classList.toggle('hide', ok); }

async function refresh(force) {
  if (!S.token) return;
  try {
    const d = await api('list');
    setOnline(true);
    const sig = JSON.stringify(d);
    if (sig !== S.sig || force) {
      S.sig = sig;
      S.user = d.user; S.group = d.group; S.members = d.members; S.groups = d.groups;
      S.gid = d.group.id; store.set('ft_gid', String(S.gid));
      S.jobs = d.jobs; S.goals = d.goals; S.expenses = d.expenses;
      render();
    }
  } catch (e) { if (e.offline) setOnline(false); }
}

/* ---------- login ---------- */
function showAuth() { $('#shell').classList.add('hide'); $('#auth').classList.remove('hide'); }
function showApp() {
  $('#auth').classList.add('hide'); $('#shell').classList.remove('hide');
  if (!S.group) $('#main').innerHTML = '<div class="empty">Carregando…</div>';
}
function logout() {
  store.del('ft_token'); store.del('ft_gid'); S.token = ''; S.gid = 0; S.sig = ''; S.sheet = null;
  $('#sheet').classList.remove('open'); showAuth();
}
async function doAuth(action, payload) {
  await run(async () => {
    const d = await api(action, payload);
    S.token = d.token; store.set('ft_token', d.token);
    showApp(); S.tab = 'agenda'; await refresh(true);
  });
}
$('#fLogin').addEventListener('submit', (e) => {
  e.preventDefault();
  doAuth('login', { email: $('#l_email').value, senha: $('#l_senha').value });
});
$('#fReg').addEventListener('submit', (e) => {
  e.preventDefault();
  doAuth('register', { nome: $('#r_nome').value, email: $('#r_email').value, senha: $('#r_senha').value, codigo: $('#r_codigo').value, grupo: $('#r_grupo').value });
});

/* ---------- views ---------- */
function monthHead() {
  return `<div class="mh"><button class="ic" data-act="prev">‹</button><h2>${MESES[S.m]} ${S.y}</h2><button class="ic" data-act="next">›</button></div>`;
}
const sum = (a) => a.reduce((s, x) => s + x.valor, 0);
const ymKey = (y, m) => `${y}-${pad(m + 1)}`;

function jobCard(j, withDate) {
  return `<button class="job" data-act="editjob" data-id="${j.id}">
    <div class="jt"><b>${esc(j.titulo)}</b><span>${brl(j.valor)}</span></div>
    <div class="jm">${withDate ? fmtDay(j.data) + ' · ' : ''}${j.cliente ? esc(j.cliente) : 'Sem cliente'} <em class="${j.pago ? 'ok' : 'pend'}">${j.pago ? 'Pago' : 'A receber'}</em></div>
    ${j.descricao ? `<p>${esc(j.descricao)}</p>` : ''}</button>`;
}

function vAgenda() {
  const by = {}; S.jobs.forEach((j) => (by[j.data] = by[j.data] || []).push(j));
  const first = new Date(S.y, S.m, 1).getDay(), n = new Date(S.y, S.m + 1, 0).getDate(), t = todayISO();
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) {
    const k = iso(S.y, S.m, d), c = (by[k] || []).length;
    cells += `<button class="day${k === t ? ' today' : ''}${k === S.sel ? ' sel' : ''}${c ? ' has' : ''}" data-act="day" data-date="${k}">${d}${c > 1 ? `<i>${c}</i>` : ''}</button>`;
  }
  const jm = S.jobs.filter((j) => j.data.startsWith(ymKey(S.y, S.m)));
  const next = S.jobs.filter((j) => j.data >= t).slice(0, 5);
  return `${monthHead()}
  <div class="card"><div class="wk"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div><div class="grid">${cells}</div></div>
  <div class="stat"><div><small>Filmagens no mês</small><b>${jm.length}</b></div><div><small>Valor do mês</small><b>${brl(sum(jm))}</b></div></div>
  <button class="btn" data-act="newjob" data-date="${S.sel}">+ Marcar filmagem</button>
  <h4>Próximas filmagens</h4>
  ${next.length ? next.map((j) => jobCard(j, true)).join('') : '<div class="empty">Nenhuma filmagem futura marcada.</div>'}`;
}

function vFin() {
  const k = ymKey(S.y, S.m);
  const jm = S.jobs.filter((j) => j.data.startsWith(k)), em = S.expenses.filter((x) => x.data.startsWith(k));
  const ganho = sum(jm), rec = sum(jm.filter((j) => j.pago)), desp = sum(em);
  const gT = sum(S.jobs), dT = sum(S.expenses), recT = sum(S.jobs.filter((j) => j.pago));
  const bars = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(S.y, S.m - i, 1);
    bars.push({ l: MESES[d.getMonth()].slice(0, 3), v: sum(S.jobs.filter((j) => j.data.startsWith(ymKey(d.getFullYear(), d.getMonth())))) });
  }
  const mx = Math.max(1, ...bars.map((b) => b.v));
  return `${monthHead()}
  <div class="card"><small class="mut">Ganho no mês</small><div class="big g">${brl(ganho)}</div>
    <div class="row"><span>Já recebido</span><span>${brl(rec)}</span></div>
    <div class="row"><span>A receber</span><span>${brl(ganho - rec)}</span></div>
    <div class="row"><span>Despesas</span><span>${brl(desp)}</span></div>
    <div class="row"><span><b style="color:var(--txt)">Lucro do mês</b></span><span><b>${brl(ganho - desp)}</b></span></div></div>
  <div class="card"><small class="mut">Ganho total (desde o início)</small><div class="big">${brl(gT)}</div>
    <div class="row"><span>Já recebido</span><span>${brl(recT)}</span></div>
    <div class="row"><span>Despesas totais</span><span>${brl(dT)}</span></div>
    <div class="row"><span><b style="color:var(--txt)">Lucro total</b></span><span><b>${brl(gT - dT)}</b></span></div></div>
  <div class="card"><small class="mut">Últimos 6 meses</small><div class="bars">${bars.map((b) => `<div class="bar" title="${brl(b.v)}"><div style="height:${Math.round((b.v / mx) * 90)}px"></div><small>${b.l}</small></div>`).join('')}</div></div>
  <h4>Despesas do mês</h4>
  ${em.length ? em.map((x) => `<button class="job" data-act="editexp" data-id="${x.id}"><div class="jt"><b>${esc(x.descricao)}</b><span style="color:var(--red)">${brl(x.valor)}</span></div><div class="jm">${fmtDay(x.data)} · ${esc(x.categoria)}</div></button>`).join('') : '<div class="empty">Nenhuma despesa neste mês.</div>'}
  <button class="btn ghost" data-act="newexp">+ Adicionar despesa</button>`;
}

function vMetas() {
  const falta = S.goals.reduce((s, g) => s + Math.max(0, g.alvo - g.guardado), 0);
  return `<div class="mh"><h2>Metas de equipamento</h2></div>
  ${S.goals.length ? `<p class="mut" style="margin:0 2px 14px">Falta juntar ${brl(falta)} para bater todas as metas.</p>` : ''}
  ${S.goals.map((g) => {
    const pct = Math.min(100, Math.round((g.guardado / g.alvo) * 100)), f = Math.max(0, g.alvo - g.guardado);
    return `<div class="card"><div class="goalh"><b>${esc(g.nome)}</b><span class="mut">${pct}%</span></div>
      <div class="prog"><div style="width:${pct}%"></div></div>
      <div class="row"><span>Tenho</span><span>${brl(g.guardado)} de ${brl(g.alvo)}</span></div>
      <div class="row"><span>${f ? 'Faltam' : 'Meta batida!'}</span><span style="color:var(--green)"><b>${f ? brl(f) : '✓'}</b></span></div>
      <button class="btn sm" data-act="deposit" data-id="${g.id}">+ Guardar valor</button><button class="btn sm ghost" data-act="editgoal" data-id="${g.id}">Editar</button></div>`;
  }).join('') || '<div class="empty">Nenhuma meta ainda. Crie a primeira, por exemplo: Câmera R50V.</div>'}
  <button class="btn" data-act="newgoal">+ Nova meta</button>`;
}

function groupListHTML() {
  return S.groups.map((g) => `<button class="job" data-act="switchgroup" data-id="${g.id}"><div class="jt"><b>${esc(g.nome)}</b>${g.id === S.gid ? '<span>Atual</span>' : ''}</div><div class="jm">${g.membros} ${g.membros === 1 ? 'membro' : 'membros'} · código ${esc(g.codigo)}</div></button>`).join('');
}

function vGrupo() {
  return `<div class="mh"><h2>Grupos</h2></div>
  <div class="card"><small class="mut">Grupo atual</small>
    <div style="font-size:19px;font-weight:700;margin:4px 0 0">${esc(S.group?.nome)}</div>
    <p class="mut" style="margin:10px 0 0;font-size:14px">Código para o seu sócio entrar neste grupo:</p>
    <div class="code">${esc(S.group?.codigo)}</div>
    <button class="btn sm" data-act="copycode">Copiar código</button></div>
  <div class="card"><small class="mut">Quem está neste grupo</small>
    ${S.members.map((m) => `<div class="mem">${esc(m.nome)}${m.nome === S.user?.nome ? ' <span class="mut">(você)</span>' : ''}</div>`).join('')}</div>
  <h4>Meus grupos</h4>
  ${groupListHTML()}
  <button class="btn ghost" data-act="newgroup">+ Criar novo grupo</button>
  <button class="btn ghost" data-act="joingroup">Entrar com código</button>
  ${S.groups.length > 1 ? '<button class="btn ghost danger" data-act="leavegroup">Sair deste grupo</button>' : ''}
  <div class="card" style="margin-top:16px"><small class="mut">Dica para iPhone</small>
    <p style="margin:8px 0 0;font-size:14px">No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início". O FotoTips abre como um app, em tela cheia.</p></div>
  <button class="btn ghost danger" data-act="logout">Sair da conta</button>`;
}

function render() {
  $('#hdrGroup').textContent = S.group ? S.group.nome + ' ▾' : '';
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  const view = { agenda: vAgenda, fin: vFin, metas: vMetas, clientes: vClientes, grupo: vGrupo }[S.tab]();
  const main = $('#main'), st = main.scrollTop;
  main.innerHTML = view; main.scrollTop = st;
  if (S.sheet && S.sheet.type === 'day' && !S.dragging) openDay(S.sel);
}

/* ---------- sheets ---------- */
let closeTimer;
function sheet(html, type) {
  S.sheet = { type };
  const s = $('#sheet');
  const wasOpen = s.classList.contains('open') && !s.classList.contains('closing');
  clearTimeout(closeTimer); s.classList.remove('closing');
  s.innerHTML = `<div class="sh-bg" data-act="closesheet"></div><div class="sh-box"><div class="grab"></div>${html}</div>`;
  s.classList.toggle('anim', !wasOpen);
  s.classList.add('open');
}
function closeSheet(instant) {
  S.sheet = null;
  if (S.confirmResolve) { const r = S.confirmResolve; S.confirmResolve = null; r(false); }
  const s = $('#sheet');
  if (!s.classList.contains('open')) return;
  clearTimeout(closeTimer);
  if (instant) { s.classList.remove('open', 'closing', 'anim'); return; }
  s.classList.add('closing');
  closeTimer = setTimeout(() => s.classList.remove('open', 'closing', 'anim'), 230);
}
function animateMain() {
  const m = $('#main'); m.classList.remove('enter'); void m.offsetWidth; m.classList.add('enter');
  setTimeout(() => m.classList.remove('enter'), 320);
}
function confirmSheet(title, text, label, back) {
  return new Promise((resolve) => {
    S.confirmBack = back || null;
    sheet(`<h3>${esc(title)}</h3><p class="mut" style="margin:0">${esc(text)}</p>
      <button class="btn warn" data-act="confirmyes">${esc(label)}</button>
      <button class="btn ghost" data-act="confirmno">Cancelar</button>`, 'confirm');
    S.confirmResolve = resolve;
  });
}

/* arrastar a folha para baixo para fechar */
(function () {
  const root = $('#sheet');
  let box = null, y0 = 0, t0 = 0, dy = 0, armed = false, active = false;
  root.addEventListener('touchstart', (e) => {
    box = e.target.closest('.sh-box'); armed = false; active = false; dy = 0;
    if (!box || e.touches.length !== 1) return;
    if (e.target.closest('input,textarea,select')) return;
    if (e.target.closest('.grab') || box.scrollTop <= 0) {
      armed = true; y0 = e.touches[0].clientY; t0 = Date.now(); box.classList.remove('snap');
    }
  }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    if (!armed) return;
    dy = e.touches[0].clientY - y0;
    if (!active) { if (dy > 8 && box.scrollTop <= 0) { active = true; S.dragging = true; } else return; }
    e.preventDefault();
    const d = Math.max(0, dy), bg = root.querySelector('.sh-bg');
    box.style.transform = `translateY(${d}px)`;
    if (bg) bg.style.opacity = String(Math.max(0, 1 - d / (box.offsetHeight * 1.1)));
  }, { passive: false });
  const end = () => {
    if (!armed) return;
    armed = false;
    if (!active) return;
    active = false;
    const speed = dy / Math.max(1, Date.now() - t0), bg = root.querySelector('.sh-bg');
    if (dy > 120 || speed > 0.6) {
      box.style.transition = 'transform .22s cubic-bezier(.4,0,.2,1)'; box.style.transform = 'translateY(100%)';
      if (bg) { bg.style.transition = 'opacity .22s'; bg.style.opacity = '0'; }
      setTimeout(() => { S.dragging = false; closeSheet(true); }, 220);
    } else {
      S.dragging = false; box.classList.add('snap'); box.style.transform = ''; if (bg) bg.style.opacity = '';
    }
  };
  root.addEventListener('touchend', end);
  root.addEventListener('touchcancel', end);
})();

function openDay(date) {
  S.sel = date;
  const js = S.jobs.filter((j) => j.data === date);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  sheet(`<h3>${cap(fmtDayLong(date))}</h3>
    ${js.length ? `<p class="mut" style="margin:-6px 0 12px;font-size:14px">${js.length} ${js.length === 1 ? 'filmagem' : 'filmagens'} · ${brl(sum(js))}</p>` : ''}
    ${js.length ? js.map((j) => jobCard(j)).join('') : '<p class="mut">Nenhuma filmagem marcada neste dia.</p>'}
    <button class="btn" data-act="newjob" data-date="${date}">+ Marcar filmagem</button>`, 'day');
}

function jobForm(j) {
  const e = !!j.id;
  sheet(`<h3>${e ? 'Editar filmagem' : 'Nova filmagem'}</h3>
    <label>Data<input id="f_data" type="date" value="${j.data || S.sel}"></label>
    <label>Título<input id="f_titulo" maxlength="120" placeholder="Ex.: Casamento Ana e João" value="${esc(j.titulo || '')}"></label>
    <label>Cliente<input id="f_cliente" maxlength="120" list="cl_list" autocomplete="off" value="${esc(j.cliente || '')}"></label><datalist id="cl_list">${clienteNames().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <label>Valor cobrado (R$)<input id="f_valor" inputmode="decimal" placeholder="0,00" value="${e ? inputMoney(j.valor) : ''}"></label>
    <label class="chk"><input id="f_pago" type="checkbox" ${j.pago ? 'checked' : ''}> Já recebi o pagamento</label>
    <label>Descrição do trabalho<textarea id="f_desc" rows="4" maxlength="2000" placeholder="Local, horário, equipamentos, detalhes combinados...">${esc(j.descricao || '')}</textarea></label>
    ${e && j.autor ? `<p class="hint">Última alteração por ${esc(j.autor)}</p>` : ''}
    <button class="btn" data-act="savejob" data-id="${j.id || ''}">Salvar</button>
    ${e ? `<button class="btn ghost danger" data-act="deljob" data-id="${j.id}">Excluir</button>` : ''}
    <button class="btn ghost" data-act="canceljob">Cancelar</button>`, 'form');
}

const CATS = ['Equipamento', 'Deslocamento', 'Software', 'Alimentação', 'Outros'];
function expForm(x) {
  const e = !!x.id;
  sheet(`<h3>${e ? 'Editar despesa' : 'Nova despesa'}</h3>
    <label>Data<input id="x_data" type="date" value="${x.data || todayISO()}"></label>
    <label>Descrição<input id="x_desc" maxlength="120" placeholder="Ex.: Bateria extra" value="${esc(x.descricao || '')}"></label>
    <label>Categoria<select id="x_cat">${CATS.map((c) => `<option${c === (x.categoria || 'Outros') ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Valor (R$)<input id="x_valor" inputmode="decimal" placeholder="0,00" value="${e ? inputMoney(x.valor) : ''}"></label>
    <button class="btn" data-act="saveexp" data-id="${x.id || ''}">Salvar</button>
    ${e ? `<button class="btn ghost danger" data-act="delexp" data-id="${x.id}">Excluir</button>` : ''}
    <button class="btn ghost" data-act="closesheet">Cancelar</button>`, 'form');
}

function goalForm(g) {
  const e = !!g.id;
  sheet(`<h3>${e ? 'Editar meta' : 'Nova meta'}</h3>
    <label>O que você quer comprar<input id="g_nome" maxlength="80" placeholder="Ex.: Câmera R50V" value="${esc(g.nome || '')}"></label>
    <label>Valor necessário (R$)<input id="g_alvo" inputmode="decimal" placeholder="5000,00" value="${e ? inputMoney(g.alvo) : ''}"></label>
    <label>Quanto já tenho (R$)<input id="g_tenho" inputmode="decimal" placeholder="0,00" value="${e ? inputMoney(g.guardado) : ''}"></label>
    <button class="btn" data-act="savegoal" data-id="${g.id || ''}">Salvar</button>
    ${e ? `<button class="btn ghost danger" data-act="delgoal" data-id="${g.id}">Excluir meta</button>` : ''}
    <button class="btn ghost" data-act="closesheet">Cancelar</button>`, 'form');
}

function depositForm(g) {
  sheet(`<h3>Guardar para: ${esc(g.nome)}</h3>
    <p class="mut" style="margin:0">Hoje você tem ${brl(g.guardado)} de ${brl(g.alvo)}.</p>
    <label>Valor a adicionar (R$)<input id="d_valor" inputmode="decimal" placeholder="0,00"></label>
    <button class="btn" data-act="savedeposit" data-id="${g.id}">Adicionar</button>
    <button class="btn ghost" data-act="closesheet">Cancelar</button>`, 'form');
}

function openGroups() {
  sheet(`<h3>Meus grupos</h3>
    ${groupListHTML()}
    <button class="btn ghost" data-act="newgroup">+ Criar novo grupo</button>
    <button class="btn ghost" data-act="joingroup">Entrar com código</button>
    <button class="btn ghost" data-act="closesheet">Fechar</button>`, 'groups');
}
function newGroupForm() {
  sheet(`<h3>Novo grupo</h3>
    <p class="mut" style="margin:0">Cada grupo tem agenda, finanças e metas separadas dos outros.</p>
    <label>Nome do grupo<input id="ng_nome" maxlength="60" placeholder="Ex.: Casamentos"></label>
    <button class="btn" data-act="savegroup">Criar grupo</button>
    <button class="btn ghost" data-act="groups">Voltar</button>`, 'form');
}
function joinGroupForm() {
  sheet(`<h3>Entrar em um grupo</h3>
    <p class="mut" style="margin:0">Peça o código de 6 letras para quem criou o grupo.</p>
    <label>Código do grupo<input id="jg_codigo" maxlength="12" autocapitalize="characters" placeholder="Ex.: 4G6AQW"></label>
    <button class="btn" data-act="savejoin">Entrar</button>
    <button class="btn ghost" data-act="groups">Voltar</button>`, 'form');
}
async function switchGroup(id) {
  S.gid = Number(id); store.set('ft_gid', String(S.gid));
  S.sig = ''; S.sheet = null; $('#sheet').classList.remove('open');
  S.sel = todayISO(); const t = new Date(); S.y = t.getFullYear(); S.m = t.getMonth();
  await refresh(true);
  $('#main').scrollTop = 0; animateMain();
}

/* ---------- ações ---------- */
const byId = (arr, id) => arr.find((x) => String(x.id) === String(id));
const v = (id) => $(id).value;

async function mutate(action, payload, after) {
  const ok = await run(() => api(action, payload));
  if (ok) { closeSheet(); await refresh(true); if (after) after(); }
}

const ACTS = {
  tab(d, el) { S.tab = el.dataset.tab; closeSheet(); render(); $('#main').scrollTop = 0; animateMain(); },
  prev() { S.m--; if (S.m < 0) { S.m = 11; S.y--; } render(); },
  next() { S.m++; if (S.m > 11) { S.m = 0; S.y++; } render(); },
  day(d) { S.sel = d.date; S.sheet = { type: 'day' }; render(); },
  newjob(d) { jobForm({ data: d.date || S.sel }); },
  editjob(d) { const j = byId(S.jobs, d.id); if (j) jobForm(j); },
  canceljob() { openDay(S.sel); },
  async savejob(d) {
    const valor = parseMoney(v('#f_valor') || '0');
    if (Number.isNaN(valor)) return toast('Valor inválido');
    const job = { id: d.id || undefined, data: v('#f_data'), titulo: v('#f_titulo'), cliente: v('#f_cliente'), valor, pago: $('#f_pago').checked, descricao: v('#f_desc') };
    await mutate('save_job', { job }, () => {
      S.sel = job.data;
      const dt = new Date(job.data + 'T12:00:00'); S.y = dt.getFullYear(); S.m = dt.getMonth();
      S.sheet = { type: 'day' }; render();
    });
  },
  async deljob(d) {
    if (!(await confirmSheet('Excluir esta filmagem?', 'Ela some da agenda para você e para o seu sócio.', 'Excluir', () => openDay(S.sel)))) return;
    await mutate('del_job', { id: d.id }, () => { S.sheet = { type: 'day' }; render(); });
  },
  newexp() { expForm({}); },
  editexp(d) { const x = byId(S.expenses, d.id); if (x) expForm(x); },
  async saveexp(d) {
    const valor = parseMoney(v('#x_valor') || '0');
    if (Number.isNaN(valor)) return toast('Valor inválido');
    await mutate('save_expense', { expense: { id: d.id || undefined, data: v('#x_data'), descricao: v('#x_desc'), categoria: v('#x_cat'), valor } });
  },
  async delexp(d) { if (await confirmSheet('Excluir esta despesa?', 'Ela será removida deste grupo.', 'Excluir')) await mutate('del_expense', { id: d.id }); },
  newgoal() { goalForm({}); },
  editgoal(d) { const g = byId(S.goals, d.id); if (g) goalForm(g); },
  async savegoal(d) {
    const alvo = parseMoney(v('#g_alvo')), guardado = parseMoney(v('#g_tenho') || '0');
    if (Number.isNaN(alvo) || Number.isNaN(guardado)) return toast('Confira os valores');
    await mutate('save_goal', { goal: { id: d.id || undefined, nome: v('#g_nome'), alvo, guardado } });
  },
  async delgoal(d) { if (await confirmSheet('Excluir esta meta?', 'Ela será removida deste grupo.', 'Excluir')) await mutate('del_goal', { id: d.id }); },
  deposit(d) { const g = byId(S.goals, d.id); if (g) depositForm(g); },
  async savedeposit(d) {
    const valor = parseMoney(v('#d_valor'));
    if (Number.isNaN(valor) || valor <= 0) return toast('Informe um valor');
    await mutate('deposit_goal', { id: d.id, valor });
  },
  async copycode() {
    try { await navigator.clipboard.writeText(S.group.codigo); toast('Código copiado', true); }
    catch { toast('Código: ' + S.group.codigo); }
  },
  closesheet() { closeSheet(); },
  groups() { openGroups(); },
  async switchgroup(d) { if (Number(d.id) === S.gid) closeSheet(); else await switchGroup(d.id); },
  newgroup() { newGroupForm(); },
  joingroup() { joinGroupForm(); },
  async savegroup() { await run(async () => { const r = await api('create_group', { nome: v('#ng_nome') }); await switchGroup(r.gid); toast('Grupo criado', true); }); },
  async savejoin() { await run(async () => { const r = await api('join_group', { codigo: v('#jg_codigo') }); await switchGroup(r.gid); toast('Você entrou no grupo', true); }); },
  async leavegroup() {
    if (!(await confirmSheet('Sair deste grupo?', 'Você deixa de ver os dados de "' + (S.group?.nome || '') + '".', 'Sair do grupo'))) return;
    await run(async () => { await api('leave_group', {}); S.sig = ''; closeSheet(); await refresh(true); });
  },
  async logout() { if (await confirmSheet('Sair da conta?', 'Você vai precisar entrar de novo com e-mail e senha.', 'Sair')) logout(); },
  confirmyes() { const r = S.confirmResolve; S.confirmResolve = null; if (r) r(true); },
  confirmno() { const r = S.confirmResolve; S.confirmResolve = null; if (r) r(false); const b = S.confirmBack; S.confirmBack = null; if (b) b(); else closeSheet(); },
  authtab(d) {
    document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.t === d.t));
    $('#fLogin').classList.toggle('hide', d.t !== 'login');
    $('#fReg').classList.toggle('hide', d.t !== 'reg');
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTS[el.dataset.act];
  if (!fn) return;
  if (el.classList.contains('btn')) { el.disabled = true; Promise.resolve(fn(el.dataset, el)).finally(() => { el.disabled = false; }); }
  else fn(el.dataset, el);
});

/* ---------- início ---------- */
setInterval(() => { if (S.token && !document.hidden) refresh(); }, 6000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('online', () => refresh());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

if (S.token) { showApp(); refresh(true); } else { showAuth(); }
