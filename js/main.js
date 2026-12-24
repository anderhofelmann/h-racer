// H-Racer — jogo: loop, voltas, câmeras, painel, menus
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { Car, DT } from './physics.js';
import { Track, STEP } from './track.js';
import { buildWorld } from './scene.js';
import { createCar } from './carmodel.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { loadSettings, saveSettings, LEVELS } from './settings.js';
import { GhostRecorder, loadBest, saveBest, ghostAt, ghostTimeAt } from './ghost.js';

const params = new URLSearchParams(location.search);
const AUTO = params.get('piloto') === 'auto';
const $ = (id) => document.getElementById(id);
const settings = loadSettings();

// ── tempo em texto: 1:31,482 ──
export function fmt(t, sign = false) {
    if (t == null || !isFinite(t)) return '–';
    const neg = t < 0; t = Math.abs(t);
    const m = Math.floor(t / 60), s = t - m * 60;
    const txt = (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(3).replace('.', ',');
    return (sign ? (neg ? '−' : '+') : neg ? '−' : '') + txt;
}

// ── renderização ──
const canvas = $('tela');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !!settings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
function applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(settings.quality >= 1.5 ? Math.min(dpr, 2) : settings.quality >= 1 ? Math.min(dpr, 1.25) : 0.75);
    renderer.setSize(innerWidth, innerHeight, false);
}
applyQuality();

const track = new Track('serra-alta');
const world = buildWorld(track, renderer, settings);
const scene = world.scene;
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 6000);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyQuality(); });

const car = new Car({ fuel: 40 });
const model = createCar({ paint: '#E9EDF3', accent: '#FF6A2B', number: 7 });
scene.add(model.root);
const ghostModel = createCar({ ghost: true, number: 7 });
ghostModel.root.visible = false;
scene.add(ghostModel.root);
const input = new Input();
const sound = new Sound();
sound.setVolume(settings.volume);

// ── estado do jogo ──
const st = {
    screen: 'menu', mode: 'treino', cam: settings.camera, idx: 0, s: 0, time: 0,
    lap: null, last: null, best: loadBest(track.id), toast: 0, prev: { x: 0, z: 0, yaw: 0 }, acc: 0,
    camYaw: 0, camPos: new THREE.Vector3(), lastCmd: { throttle: 0, brake: 0, steer: 0 }, laps: [],
    returnTo: 'menu',
};
const rec = new GhostRecorder();
window.__hracer = { st, car, track, fmt };

function applyAssists() {
    car.assists.abs = settings.abs; car.assists.tc = settings.tc; car.assists.autoGear = settings.autoGear; car.assists.steerHelp = settings.steerHelp;
    if (AUTO) { car.assists.steerHelp = false; car.assists.autoGear = true; car.assists.abs = true; car.assists.tc = true; }
    world.racingLine.visible = !!settings.line;
}

// coloca o carro parado na pista, a "metros" da linha de largada
function placeCar(meters) {
    const i = Math.round(((meters / STEP) % track.n + track.n) % track.n);
    car.reset(track.x[i], track.z[i], track.heading[i]);
    car.fuel = 40;
    st.idx = i; st.s = i * STEP;
    st.prev = { x: car.x, z: car.z, yaw: car.yaw };
    st.camYaw = car.yaw;
    applyAssists();
}

function startSession(mode) {
    st.mode = mode;
    st.screen = 'play';
    st.time = 0; st.lap = null; st.last = null; st.laps = [];
    st.best = loadBest(track.id);
    placeCar(track.def.startOffset);
    rec.reset();
    showScreen('play');
    $('hModo').textContent = mode === 'relogio' ? 'Contra o relógio' : 'Treino livre';
    $('hDeltaCaixa').classList.toggle('escondido', !(mode === 'relogio'));
    sound.start();
    toast(mode === 'relogio' ? 'Volta de saída: o cronômetro começa na linha' : 'Treino livre: boa pilotagem!');
}

// ── voltas ──
function newLap(t0) {
    st.lap = { n: (st.lap ? st.lap.n : 0) + 1, t0, splits: [], invalid: false };
    rec.reset();
}
function crossLine(tc) {
    if (st.lap) {
        const time = tc - st.lap.t0;
        const splits = st.lap.splits.slice();
        splits[2] = time - (splits[1] ?? time);
        const valid = !st.lap.invalid && splits.length === 3 && splits[0] != null && splits[1] != null;
        st.last = time;
        st.laps.push({ time, valid });
        if (valid && (!st.best || time < st.best.time)) {
            const prevBest = st.best ? st.best.time : null;
            saveBest(track.id, time, rec.frames, splits);
            st.best = loadBest(track.id);
            toast('NOVA MELHOR VOLTA · ' + fmt(time) + (prevBest ? '  (' + fmt(time - prevBest, true) + ')' : ''));
        } else toast((valid ? 'Volta ' : 'Volta inválida · ') + fmt(time));
    }
    newLap(tc);
}

function toast(msg) { const el = $('hToast'); el.textContent = msg; el.classList.remove('escondido'); st.toast = 3.2; }

// ── piloto automático (testes) ──
function autopilot() {
    const v = car.speed, i = st.idx;
    const la = Math.round((7 + v * 0.42) / STEP);
    const j = (i + la) % track.n;
    const [fx, fz] = car.forward(), [lx, lz] = car.left();
    const dx = track.lineX[j] - car.x, dz = track.lineZ[j] - car.z;
    const ang = Math.atan2(dx * lx + dz * lz, dx * fx + dz * fz);
    const target = Math.min(...[0, 4, 8, 12, 16, 20].map((k) => track.refSpeed[(i + Math.round(v * 0.12) + k) % track.n])) * 0.97;
    return { steer: Math.max(-1, Math.min(1, -ang * 2.4)), throttle: v < target ? Math.min(1, (target - v) * 0.35 + 0.35) : 0, brake: v > target + 1.2 ? Math.min(1, (v - target) * 0.22) : 0, drs: true };
}

// ── um passo da física ──
const env = {
    surface: (x, z) => { const n = track.nearest(x, z, st.idx); return track.surface(n.i, n.lat); },
    slope: 0, drsZone: false, draft: 0,
};
function physicsStep(cmd) {
    const [fx, fz] = car.forward();
    env.slope = track.slope(st.idx, fx, fz);
    env.drsZone = track.inDrs(st.idx);
    const c = { ...cmd };
    // ajuda: freio automático antes das curvas
    if (settings.autoBrake && !AUTO) {
        const v = car.speed, target = Math.min(...[0, 10, 20, 30].map((k) => track.refSpeed[(st.idx + Math.round(v * 0.1) + k) % track.n])) * 1.04;
        if (v > target) { c.brake = Math.max(c.brake, Math.min(1, (v - target) * 0.25)); c.throttle = Math.min(c.throttle, 0.2); }
    }
    st.prev.x = car.x; st.prev.z = car.z; st.prev.yaw = car.yaw;
    car.step(c, env);
    const prevS = st.s;
    const n = track.nearest(car.x, car.z, st.idx);
    st.idx = n.i; st.s = n.s;
    // barreira
    const lim = track.wall - 1.1;
    if (Math.abs(n.lat) > lim) {
        const side = Math.sign(n.lat), nx = track.leftX(n.i) * side, nz = track.leftZ(n.i) * side, push = Math.abs(n.lat) - lim;
        car.x -= nx * push; car.z -= nz * push;
        const [wx, wz] = car.worldVel(), vn = wx * nx + wz * nz;
        if (vn > 0) {
            const tx = wx - vn * nx, tz = wz - vn * nz;
            car.setWorldVel(tx * 0.8 - nx * vn * 0.25, tz * 0.8 - nz * vn * 0.25);
            car.r *= 0.4;
            sound.hit(Math.min(1, vn / 18));
        }
    }
    // linha de largada (com o instante exato do cruzamento)
    const L = track.length;
    if (prevS > L - 120 && st.s < 120 && car.vx > 0) {
        const frac = (L - prevS) / Math.max(1e-6, st.s + L - prevS);
        crossLine(st.time + DT * frac);
    } else if (prevS < 120 && st.s > L - 120 && st.lap) st.lap.invalid = true; // voltou para trás da linha
    st.time += DT;
    if (st.lap) {
        const t = st.time - st.lap.t0;
        // setores
        for (let k = 1; k <= 2; k++) {
            const sk = track.sectors[k] * STEP;
            if (st.lap.splits[k - 1] == null && st.s >= sk && st.s < sk + 300) st.lap.splits[k - 1] = k === 1 ? t : t - st.lap.splits[0];
        }
        // cortou caminho: as quatro rodas na grama
        if (car.tires.every((tr) => tr.surface === 'grama')) st.lap.invalid = true;
        rec.add(t, st.s, car.x, track.y[st.idx], car.z, car.yaw);
    }
}

// ── câmeras ──
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function updateCamera(dt, x, y, z, yaw) {
    const cockpit = st.cam === 'cockpit' && st.screen !== 'menu';
    model.helmet.visible = !cockpit;
    if (cockpit) {
        model.body.updateMatrixWorld(true);
        tmpA.set(-(car.gLat || 0) * 0.004, 0.93, -0.04); model.body.localToWorld(tmpA);
        tmpB.set(0, 0.66, 12); model.body.localToWorld(tmpB);
        camera.position.copy(tmpA); camera.lookAt(tmpB);
        camera.fov = 74;
    } else if (st.screen === 'menu') {
        const a = performance.now() / 9000;
        camera.position.set(x + Math.sin(a) * 8, y + 2.2, z + Math.cos(a) * 8);
        camera.lookAt(x, y + 0.6, z);
        camera.fov = 45;
    } else {
        let d = yaw - st.camYaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        st.camYaw += d * Math.min(1, dt * 7);
        const fx = Math.sin(st.camYaw), fz = Math.cos(st.camYaw);
        const want = tmpA.set(x - fx * 6.6, y + 2.15, z - fz * 6.6);
        st.camPos.lerp(want, Math.min(1, dt * 14));
        if (st.camPos.distanceTo(want) > 20) st.camPos.copy(want);
        camera.position.copy(st.camPos);
        camera.lookAt(x + fx * 3.5, y + 0.85, z + fz * 3.5);
        camera.fov = 60 + Math.min(12, car.speed * 0.13);
    }
    camera.updateProjectionMatrix();
}

// ── painel ──
const hud = {};
for (const id of ['hVolta', 'hTempo', 'hS1', 'hS2', 'hS3', 'hMelhor', 'hUltima', 'hInvalida', 'hDelta', 'hVel', 'hMarcha', 'hGiro', 'hComb', 'hAsa', 'hToast', 'hAjudas']) hud[id] = $(id);
const lights = Array.from({ length: 15 }, () => { const s = document.createElement('span'); $('hLuzes').appendChild(s); return s; });
const tireEls = [...$('hPneus').children];
const cache = new Map();
const setText = (el, v) => { if (cache.get(el) !== v) { cache.set(el, v); el.textContent = v; } };
const setClass = (el, v) => { if (cache.get(el.id + 'c') !== v) { cache.set(el.id + 'c', v); el.className = v; } };

// mapa da pista (SVG): o mesmo desenho no menu e no painel
function mapPath(svg, pad = 12) {
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < track.n; i++) { minX = Math.min(minX, track.x[i]); maxX = Math.max(maxX, track.x[i]); minZ = Math.min(minZ, track.z[i]); maxZ = Math.max(maxZ, track.z[i]); }
    const W = 300, H = 170, k = Math.min((W - 2 * pad) / (maxX - minX), (H - 2 * pad) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * k) / 2, oz = (H - (maxZ - minZ) * k) / 2;
    const P = (x, z) => [ox + (x - minX) * k, oz + (z - minZ) * k];
    let d = '';
    for (let i = 0; i < track.n; i += 4) { const [a, b] = P(track.x[i], track.z[i]); d += (i ? 'L' : 'M') + a.toFixed(1) + ' ' + b.toFixed(1); }
    d += 'Z';
    const ns = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d); path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#C4CBD8'); path.setAttribute('stroke-width', '5'); path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    const [sx, sz] = P(track.x[0], track.z[0]);
    const startMark = document.createElementNS(ns, 'circle'); startMark.setAttribute('cx', sx); startMark.setAttribute('cy', sz); startMark.setAttribute('r', 4); startMark.setAttribute('fill', '#FF6A2B');
    svg.appendChild(startMark);
    const dot = (color, r) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('r', r); c.setAttribute('fill', color); c.setAttribute('stroke', '#0A0D12'); c.setAttribute('stroke-width', 2); svg.appendChild(c); return c; };
    return { P, ghost: dot('#B9A6FF', 5), car: dot('#FF6A2B', 7) };
}
const hudMap = mapPath($('hMapa'));
{ const m = mapPath($('pistaMapa'), 14); m.car.style.display = 'none'; m.ghost.style.display = 'none'; }

function updateHud() {
    const lap = st.lap;
    setText(hud.hVolta, lap ? 'VOLTA ' + lap.n : 'VOLTA DE SAÍDA');
    const t = lap ? st.time - lap.t0 : 0;
    setText(hud.hTempo, fmt(t));
    const bs = st.best && st.best.splits;
    for (let k = 0; k < 3; k++) {
        const el = hud['hS' + (k + 1)];
        const v = lap ? lap.splits[k] : null;
        setText(el, 'S' + (k + 1) + ' ' + (v != null ? fmt(v) : '—'));
        let cls = '';
        if (v != null) cls = !bs || v < bs[k] ? 'roxo' : v < bs[k] + 0.25 ? 'verde' : 'amarelo';
        setClass(el, cls);
    }
    setText(hud.hMelhor, st.best ? fmt(st.best.time) : '–');
    setText(hud.hUltima, st.last != null ? fmt(st.last) : '–');
    hud.hInvalida.classList.toggle('escondido', !(lap && lap.invalid));
    if (st.mode === 'relogio') {
        let dtxt = '–', col = '#EEF1F6';
        if (lap && st.best) { const tb = ghostTimeAt(st.best, st.s); if (tb != null && st.s < track.length - 30) { const d = t - tb; dtxt = fmt(d, true); col = d <= 0 ? '#39D98A' : '#FF4B3E'; } }
        setText(hud.hDelta, dtxt); hud.hDelta.style.color = col;
    }
    setText(hud.hVel, String(Math.round(car.kmh)));
    setText(hud.hMarcha, car.speed < 0.5 && st.lastCmd.throttle < 0.05 ? 'N' : String(car.gear));
    setText(hud.hGiro, Math.round(car.rpm).toLocaleString('pt-BR'));
    const lit = Math.max(0, Math.min(15, Math.round((car.rpm - 8500) / 3700 * 15)));
    lights.forEach((el, i) => { el.style.background = i < lit ? (i < 5 ? '#39D98A' : i < 10 ? '#FF4B3E' : '#8B5CF6') : '#2A3140'; });
    setText(hud.hComb, car.fuel.toFixed(1).replace('.', ',') + ' kg');
    car.tires.forEach((tr, i) => {
        const el = tireEls[i], tt = Math.round(tr.temp);
        setText(el, String(tt));
        el.style.background = tt < 80 ? '#7DB7F0' : tt <= 112 ? (tt >= 92 ? '#39D98A' : '#9ADBB9') : '#FF8A5C';
    });
    const zone = track.inDrs(st.idx);
    setText(hud.hAsa, car.drs ? 'ASA ABERTA' : zone ? 'ASA: ESPAÇO' : 'ASA FECHADA');
    setClass(hud.hAsa, 'asa' + (car.drs ? ' aberta' : zone ? ' zona' : ''));
    const aj = [['ABS', settings.abs], ['TRAÇÃO', settings.tc], ['LINHA', settings.line], ['AUTO', settings.autoGear]].map(([n, on]) => `<span class="${on ? 'on' : ''}">${n}</span>`).join('') + '<span class="dica">C: câmera · R: voltar à pista · Esc: pausa</span>';
    if (cache.get('aj') !== aj) { cache.set('aj', aj); hud.hAjudas.innerHTML = aj; }
    // mapa
    const [mx, mz] = hudMap.P(car.x, car.z);
    hudMap.car.setAttribute('cx', mx.toFixed(1)); hudMap.car.setAttribute('cy', mz.toFixed(1));
    hudMap.ghost.style.display = ghostModel.root.visible ? '' : 'none';
    if (ghostModel.root.visible) { const [gx, gz] = hudMap.P(ghostModel.root.position.x, ghostModel.root.position.z); hudMap.ghost.setAttribute('cx', gx.toFixed(1)); hudMap.ghost.setAttribute('cy', gz.toFixed(1)); }
    $('hud').classList.toggle('cockpit', st.cam === 'cockpit' && settings.cockpitHud);
}

// visor do volante (cockpit)
let dispT = 0;
function drawWheelDisplay() {
    const c = model.dispCanvas, x = c.getContext('2d');
    x.fillStyle = '#05070A'; x.fillRect(0, 0, 256, 128);
    const lit = Math.max(0, Math.min(12, Math.round((car.rpm - 8500) / 3700 * 12)));
    for (let i = 0; i < 12; i++) { x.fillStyle = i < lit ? (i < 4 ? '#39D98A' : i < 8 ? '#FF4B3E' : '#8B5CF6') : '#1a1e26'; x.fillRect(16 + i * 19, 6, 15, 9); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#FF6A2B'; x.font = '800 72px "Barlow Condensed", Arial'; x.fillText(car.speed < 0.5 ? 'N' : String(car.gear), 128, 70);
    x.fillStyle = '#EEF1F6'; x.font = '700 30px "Barlow Condensed", Arial'; x.fillText(String(Math.round(car.kmh)), 46, 64);
    x.font = '600 13px Inter, Arial'; x.fillStyle = '#A8B1C2'; x.fillText('KM/H', 46, 88);
    let d = null;
    if (st.lap && st.best) { const tb = ghostTimeAt(st.best, st.s); if (tb != null) d = (st.time - st.lap.t0) - tb; }
    x.fillStyle = d == null ? '#A8B1C2' : d <= 0 ? '#39D98A' : '#FF4B3E'; x.font = '700 26px "Barlow Condensed", Arial';
    x.fillText(d == null ? '–' : (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2).replace('.', ','), 210, 64);
    x.font = '600 13px Inter, Arial'; x.fillStyle = '#A8B1C2'; x.fillText(car.drs ? 'ASA ABERTA' : 'DIFERENÇA', 210, 88);
    x.fillText((st.lap ? 'V' + st.lap.n + ' · ' : '') + fmt(st.lap ? st.time - st.lap.t0 : 0), 128, 116);
    model.dispTex.needsUpdate = true;
}

// ── telas ──
function showScreen(name) {
    st.screen = name;
    $('menu').classList.toggle('escondido', name !== 'menu');
    $('ajustes').classList.toggle('escondido', name !== 'ajustes');
    $('pausa').classList.toggle('escondido', name !== 'pause');
    $('hud').classList.toggle('escondido', !(name === 'play' || name === 'pause'));
}
function menuInfo() {
    $('pistaNome').textContent = track.name;
    $('pistaKm').textContent = (track.length / 1000).toFixed(2).replace('.', ',') + ' km';
    let turns = 0; for (let i = 0; i < track.n; i++) if (track.hasKerb[i] && !track.hasKerb[(i - 1 + track.n) % track.n]) turns++;
    $('pistaCurvas').textContent = String(turns);
    const b = loadBest(track.id);
    $('pistaRecorde').textContent = b ? fmt(b.time) : 'sem tempo';
}
document.querySelectorAll('[data-acao]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.acao;
    sound.start();
    if (a === 'treino' || a === 'relogio') startSession(a);
    else if (a === 'ajustes') { st.returnTo = st.screen === 'pause' ? 'pause' : 'menu'; renderSettings(); showScreen('ajustes'); }
    else if (a === 'voltar') { saveSettings(settings); applyAssists(); showScreen(st.returnTo); if (st.returnTo === 'menu') menuInfo(); }
    else if (a === 'continuar') showScreen('play');
    else if (a === 'reiniciar') startSession(st.mode);
    else if (a === 'sair') { showScreen('menu'); menuInfo(); placeCar(-30); }
}));

// ajustes
const ASSISTS = [
    ['abs', 'Freio ABS', 'As rodas não travam numa freada forte'],
    ['tc', 'Controle de tração', 'As rodas de trás não patinam ao acelerar'],
    ['line', 'Linha ideal na pista', 'Verde para acelerar, vermelha para frear'],
    ['autoGear', 'Câmbio automático', 'Desligado: E e Q (ou A e X no controle) trocam a marcha'],
    ['steerHelp', 'Direção suavizada', 'O volante vira menos em alta (bom no teclado)'],
    ['autoBrake', 'Freio automático nas curvas', 'Só para aprender o traçado'],
];
function renderSettings() {
    const list = $('listaAjudas');
    list.innerHTML = '';
    for (const [key, name, hint] of ASSISTS) {
        const b = document.createElement('button');
        b.className = 'ajuda' + (settings[key] ? ' ligado' : '');
        b.setAttribute('aria-pressed', String(!!settings[key]));
        b.innerHTML = `<span><b>${name}</b><small>${hint}</small></span><i class="trilho"></i>`;
        b.onclick = () => { settings[key] = !settings[key]; settings.level = ''; saveSettings(settings); renderSettings(); };
        list.appendChild(b);
    }
    document.querySelectorAll('[data-nivel]').forEach((b) => {
        b.classList.toggle('ativo', settings.level === b.dataset.nivel);
        b.onclick = () => { Object.assign(settings, LEVELS[b.dataset.nivel]); settings.level = b.dataset.nivel; saveSettings(settings); renderSettings(); };
    });
    document.querySelectorAll('[data-camera]').forEach((b) => {
        b.classList.toggle('ativo', settings.camera === b.dataset.camera);
        b.onclick = () => { settings.camera = st.cam = b.dataset.camera; saveSettings(settings); renderSettings(); };
    });
    document.querySelectorAll('[data-qualidade]').forEach((b) => {
        b.classList.toggle('ativo', Math.abs(settings.quality - +b.dataset.qualidade) < 0.01);
        b.onclick = () => { settings.quality = +b.dataset.qualidade; saveSettings(settings); applyQuality(); renderSettings(); };
    });
    const sh = $('optSombras'); sh.checked = !!settings.shadows;
    sh.onchange = () => { settings.shadows = sh.checked; renderer.shadowMap.enabled = sh.checked; world.sun.castShadow = sh.checked; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); saveSettings(settings); };
    const vol = $('optVolume'); vol.value = settings.volume;
    vol.oninput = () => { settings.volume = +vol.value; sound.setVolume(settings.volume); saveSettings(settings); };
    $('tabelaControles').innerHTML = [['COMANDO', 'TECLADO', 'CONTROLE'], ['Acelerar', '↑ ou W', 'Gatilho direito'], ['Frear', '↓ ou S', 'Gatilho esquerdo'], ['Virar', '← → ou A D', 'Alavanca esquerda'],
        ['Marcha + / −', 'E / Q', 'A / X'], ['Asa móvel (na zona)', 'Espaço', 'B'], ['Câmera', 'C', 'Y'], ['Voltar à pista', 'R', 'Select'], ['Pausa', 'Esc', 'Start']]
        .map((r) => '<div>' + r.map((c) => `<span>${c}</span>`).join('') + '</div>').join('');
}

// ── loop ──
let last = performance.now();
function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let cmd = input.poll(dt);
    if (st.screen === 'play') {
        if (AUTO) cmd = Object.assign(cmd, autopilot());
        st.lastCmd = cmd;
        if (cmd.pause) showScreen('pause');
        if (cmd.camera) { st.cam = st.cam === 'cockpit' ? 'atras' : 'cockpit'; sound.click(); }
        if (cmd.reset) {
            const i = st.idx;
            car.reset(track.x[i], track.z[i], track.heading[i]); applyAssists();
            if (st.lap) st.lap.invalid = true;
            toast('De volta à pista');
        }
        if (cmd.upshift || cmd.downshift) sound.click();
        st.acc += dt;
        let steps = 0;
        while (st.acc >= DT && steps < 48) { physicsStep(cmd); st.acc -= DT; steps++; }
        if (steps >= 48) st.acc = 0;
    } else if (st.screen === 'pause' && cmd.pause) showScreen('play');
    // desenho (interpolado entre os passos da física)
    const a = st.screen === 'play' ? st.acc / DT : 1;
    let dy = car.yaw - st.prev.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    const x = st.prev.x + (car.x - st.prev.x) * a, z = st.prev.z + (car.z - st.prev.z) * a, yaw = st.prev.yaw + dy * a;
    // altura: pista + tremor na zebra e na grama
    const bump = car.tires.reduce((s, tr) => s + (tr.surface === 'grama' ? 1 : tr.surface === 'zebra' ? 0.5 : 0), 0);
    const y = track.y[st.idx] + (bump ? Math.sin(now * 0.09) * 0.006 * bump * Math.min(1, car.speed / 10) : 0);
    model.sync({ ...car, x, z, yaw, vx: car.vx, steerAngle: car.steerAngle, gLat: car.gLat, gLon: car.gLon }, y, st.screen === 'play' ? dt : 0);
    // fantasma (contra o relógio)
    let gp = null;
    if (st.mode === 'relogio' && st.screen !== 'menu' && st.lap && st.best) gp = ghostAt(st.best, st.time - st.lap.t0);
    ghostModel.root.visible = !!gp;
    if (gp) ghostModel.place(gp);
    // sol acompanha o carro (sombras nítidas por perto)
    world.sun.position.set(x - 120, y + 260, z + 90); world.sun.target.position.set(x, y, z);
    updateCamera(dt, x, y, z, yaw);
    if (st.screen === 'play' || st.screen === 'pause') {
        updateHud();
        if (st.cam === 'cockpit' && (dispT += dt) > 0.07) { dispT = 0; drawWheelDisplay(); }
        if (st.toast > 0 && (st.toast -= dt) <= 0) $('hToast').classList.add('escondido');
    }
    sound.update(car, st.lastCmd.throttle || 0, st.screen !== 'play');
    renderer.render(scene, camera);
}

// começo
placeCar(-30);
menuInfo();
renderSettings();
$('carregando').classList.add('escondido');
showScreen('menu');
if (params.get('modo')) startSession(params.get('modo') === 'relogio' ? 'relogio' : 'treino');
if (params.get('camera')) st.cam = params.get('camera');
requestAnimationFrame(frame);
