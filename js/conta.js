// H-Racer — conta do jogador: entrar/cadastrar com e-mail e senha (ou Google, se configurado) e guardar na conta
// tudo o que o jogo salva (ajustes, equipe, acertos, campeonato, recordes com carro fantasma) e as estatísticas.
// O jogo continua lendo e gravando no navegador como antes; este módulo carrega os dados da conta antes de o
// jogo abrir e envia para o servidor cada mudança (com um pequeno atraso, juntando várias de uma vez).
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
const S = { csrf: '', user: null, google: '', offline: false };
const $ = (id) => document.getElementById(id);
const PREFIX = 'hracer.';
const rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;

async function api(path, body, retried) {
    const get = body === undefined;
    const opt = get ? { credentials: 'same-origin', cache: 'no-store' }
        : { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': S.csrf }, body: JSON.stringify(body) };
    try {
        const r = await fetch('api/' + path, opt);
        // sessão nova (outra aba, página em cache): pega o token novo e tenta de novo uma vez
        if (r.status === 403 && !get && !retried) { const me = await api('me.php'); if (me.csrf) { S.csrf = me.csrf; return api(path, body, true); } }
        const ct = r.headers.get('content-type') || '';
        if (!ct.includes('json')) return { error: 'O servidor não respondeu como esperado (o PHP está ativo na hospedagem?).', status: r.status, notPhp: true };
        const j = await r.json(); if (j.csrf) S.csrf = j.csrf; return j;
    } catch (e) { return { error: 'Sem conexão com o servidor. Verifique a internet e tente de novo.', net: true }; }
}

// ── sincronização: cada gravação do jogo em "hracer.*" vai para a conta ──
let pending = {}, timer = 0, sending = false;
function queue(k, v) { pending[k] = v; clearTimeout(timer); timer = setTimeout(flush, 1500); }
async function flush() {
    if (sending || S.offline || !S.user) return;
    const keys = Object.keys(pending); if (!keys.length) return;
    sending = true;
    const batch = {}; keys.slice(0, 20).forEach((k) => { batch[k] = pending[k]; delete pending[k]; });
    const j = await api('save.php', { action: 'kv', items: batch });
    sending = false;
    if (j.error && (j.net || j.status >= 500)) { for (const k in batch) if (!(k in pending)) pending[k] = batch[k]; timer = setTimeout(flush, 8000); return; }   // tenta de novo depois
    if (Object.keys(pending).length) flush();
}
function hook() {
    Storage.prototype.setItem = function (k, v) { rawSet.call(this, k, v); if (this === window.localStorage && String(k).startsWith(PREFIX)) queue(String(k), String(v)); };
    Storage.prototype.removeItem = function (k) { rawRemove.call(this, k); if (this === window.localStorage && String(k).startsWith(PREFIX)) queue(String(k), null); };
    // ao sair da página, manda o que faltou
    const bye = () => { if (!Object.keys(pending).length || !S.user) return; try { fetch('api/save.php', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': S.csrf }, body: JSON.stringify({ action: 'kv', items: pending }) }); pending = {}; } catch {} };
    addEventListener('pagehide', bye); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') bye(); });
}
const localKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));

// carrega a conta no navegador antes de o jogo abrir
function hydrate(user) {
    const kv = user.kv || {}, remote = Object.keys(kv);
    if (!remote.length && localKeys().length) {
        // primeira vez nesta conta e já havia progresso neste aparelho: leva o progresso para a conta
        for (const k of localKeys()) queue(k, localStorage.getItem(k));
    } else {
        for (const k of localKeys()) rawRemove.call(localStorage, k);
        for (const k of remote) rawSet.call(localStorage, k, kv[k]);
    }
    // nome do piloto (usado pelo rádio e nas telas) vem da conta, se ainda não tiver um
    let aj = {}; try { aj = JSON.parse(localStorage.getItem('hracer.ajustes.v1') || '{}') || {}; } catch {}
    if (!aj.playerName) { aj.playerName = user.name.split(/\s+/)[0].slice(0, 16); rawSet.call(localStorage, 'hracer.ajustes.v1', JSON.stringify(aj)); queue('hracer.ajustes.v1', JSON.stringify(aj)); }
}

// ── tela de entrar / cadastrar ──
let regMode = false;
function setMode(reg) {
    regMode = reg; $('ctTabEntrar').classList.toggle('ativo', !reg); $('ctTabCadastrar').classList.toggle('ativo', reg);
    $('ctNomeL').classList.toggle('escondido', !reg); $('ctIr').textContent = reg ? 'Criar conta' : 'Entrar';
    $('ctSenha').autocomplete = reg ? 'new-password' : 'current-password'; $('ctErro').classList.add('escondido');
}
function showAuth() {
    $('carregando').classList.add('escondido'); $('conta').classList.remove('escondido'); setMode(false);
    $('ctTabEntrar').onclick = () => setMode(false); $('ctTabCadastrar').onclick = () => setMode(true);
    $('ctOlho').onclick = () => { const f = $('ctSenha'); f.type = f.type === 'password' ? 'text' : 'password'; };
    $('ctForm').onsubmit = async (ev) => {
        ev.preventDefault(); const err = $('ctErro'), btn = $('ctIr'); err.classList.add('escondido'); btn.disabled = true;
        const email = $('ctEmail').value.trim(), password = $('ctSenha').value, name = $('ctNome').value.trim();
        const j = await api(regMode ? 'register.php' : 'login.php', regMode ? { name, email, password } : { email, password });
        btn.disabled = false;
        if (j.error) { err.textContent = j.error; err.classList.remove('escondido'); return; }
        await afterLogin();
    };
    initGoogle();
}
let gLoaded = false;
function initGoogle() {
    if (!S.google) return;
    const go = () => {
        try {
            window.google.accounts.id.initialize({ client_id: S.google, auto_select: false, callback: async (resp) => {
                const j = await api('google.php', { credential: resp.credential });
                if (j.error) { $('ctErro').textContent = j.error; $('ctErro').classList.remove('escondido'); return; }
                await afterLogin();
            } });
            $('ctGoogleBtn').innerHTML = '';
            window.google.accounts.id.renderButton($('ctGoogleBtn'), { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', locale: 'pt-BR', width: 300 });
            $('ctGoogle').classList.remove('escondido');
        } catch {}
    };
    if (window.google && window.google.accounts) return go();
    if (gLoaded) return; gLoaded = true;
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true; s.onload = go; document.head.appendChild(s);
}
async function afterLogin() {
    const j = await api('me.php');
    if (!j.logged) return showAuth();
    S.user = j.user; startGame();
}

// ── o que o jogo usa ──
window.HR = {
    get user() { return S.user; },
    get offline() { return S.offline; },
    csrf: () => S.csrf,
    api,
    flush,
    // resultado de uma corrida → estatísticas da conta
    async result(r) { if (S.offline || !S.user) return null; const j = await api('save.php', { action: 'result', ...r }); if (j.stats) S.user.stats = j.stats; return j; },
    async rename(name) { const j = await api('save.php', { action: 'name', name }); if (j.name) S.user.name = j.name; return j; },
    async logout() {
        await flush();
        if (!S.offline) await api('logout.php', {});
        for (const k of localKeys()) rawRemove.call(localStorage, k);   // o próximo jogador neste aparelho começa do zero
        location.reload();
    },
};

let started = false;
async function startGame() {
    if (started) return; started = true;
    $('conta').classList.add('escondido'); $('carregando').classList.remove('escondido');
    if (S.user) hydrate(S.user);
    hook();
    await import('./main.js?v=44');
}

(async function boot() {
    const j = await api('me.php');
    // testando no próprio computador sem PHP: o jogo abre sem conta (nada é enviado)
    const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
    if (j.notPhp && local) { S.offline = true; return startGame(); }
    if (j.error && !j.csrf) { $('carregando').querySelector('p').textContent = j.error; return; }
    if (j.error) { $('carregando').querySelector('p').textContent = j.error; return; }
    S.google = j.google_client_id || '';
    if (j.logged) { S.user = j.user; startGame(); } else showAuth();
})();
