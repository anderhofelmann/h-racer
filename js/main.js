// H-Racer — jogo: telas, loop, câmeras, painel e corrida
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { DT, COMPOUNDS, applySetup, SETUP_DEFAULT, SPEC } from './physics.js';
import { Track, TRACKS } from './track.js';
import { buildWorld, applyAtmosphere } from './scene.js';
import { createCar } from './carmodel.js';
import { createMoto } from './moto.js';
import { paraMoto } from './vocab.js';
import { Input, calibrateWheel } from './input.js';
import { Sound } from './audio.js';
import { loadSettings, saveSettings, LEVELS } from './settings.js';
import { GhostRecorder, loadBest, saveBest, ghostAt, ghostTimeAt } from './ghost.js';
import { Race } from './race.js';
import { ReplayRecorder, tvCameras } from './replay.js';
import { Effects } from './effects.js';
import { QualiSim } from './qualify.js';
import { PitCrews } from './pitcrew.js';
import { Rescue } from './rescue.js';
import { Marshals, FLAG_NAMES } from './marshals.js';
import { buildBillboards } from './billboards.js';
import { Radio, Engineer } from './radio.js';
import { DIFFICULTY, TEAMS as TEAMS_LIST, DRIVERS } from './ai.js';
import { newSeason, addResult, driverStandings, teamStandings, gridOrder, racePoints, loadSeason, saveSeason, driverByShort } from './championship.js';

const params = new URLSearchParams(location.search);
const AUTO = params.get('piloto') === 'auto';
const $ = (id) => document.getElementById(id);
const settings = Object.assign({ track: 'serra-alta', opponents: 11, laps: 3, difficulty: 'medio', grid: 'meio', campOpponents: 11, campLaps: 3, campDifficulty: 'medio', campQuali: true, gridMode: 'manual', vibration: true, autoQuality: true, mirrors: true, startCompound: 'medio', wear: 1, damage: 1, setups: {}, playerName: '', radio: true, radioVoice: true, carStyle: 'original', team: null, mix: { motor: 0.8, efeitos: 0.8, carros: 0.8, radio: 1, musica: 0.6 }, weather: 'seco', time: 'dia', halo: 'olhos', wheelRotation: 900, touchSteer: 'arrastar', wheel: null }, loadSettings());
const TRACK_IDS = Object.keys(TRACKS);
// categoria: carro de fórmula ou moto — recordes, fantasma, telemetria e ranking são separados
const isMoto = () => settings.vehicle === 'moto';
const vkey = (id = track.id) => id + (isMoto() ? '-moto' : '');
const createModel = (opts) => (isMoto() ? createMoto(opts) : createCar(opts));
if (params.get('pista') && TRACKS[params.get('pista')]) settings.track = params.get('pista');
if (!TRACKS[settings.track]) settings.track = TRACK_IDS[0];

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
let resScale = 1;   // redução automática da resolução quando o jogo trava
function applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    const base = settings.quality >= 1.5 ? Math.min(dpr, 2) : settings.quality >= 1 ? Math.min(dpr, 1.25) : 0.75;
    renderer.setPixelRatio(base * (settings.autoQuality ? (resScale || 1) : 1));
    renderer.setSize(innerWidth, innerHeight, false);
}
applyQuality();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 6000);
window.__camera = camera;
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyQuality(); });

const input = new Input(settings);
// o navegador só libera o som depois de um toque, clique ou tecla: qualquer um deles serve
for (const evName of ['pointerdown', 'keydown', 'touchend', 'mousedown']) addEventListener(evName, () => sound.start(), { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && sound.ctx) sound.start(); });
const TOUCH = Input.isTouchDevice();
if (TOUCH) { input.attachTouch($('toque')); document.body.classList.add('toque-ativo'); }
const sound = new Sound();
sound.setVolume(settings.volume);
settings.mix = Object.assign({ motor: 0.8, efeitos: 0.8, carros: 0.8, radio: 1, musica: 0.6 }, settings.mix);
settings.musicOn = Object.assign({ menu: false, corrida: true, chegada: false }, settings.musicOn);   // padrão: música só durante a corrida   // canal de música novo nos ajustes antigos
sound.setMix(settings.mix);
// rádio da equipe: legenda no painel + voz do navegador
const radio = new Radio(sound, settings, (text) => {
    const el = $('hRadio');
    if (text) { el.querySelector('span').textContent = text; el.classList.remove('escondido'); } else el.classList.add('escondido');
});
radio.adapt = (t) => (isMoto() ? paraMoto(t) : t);
const firstName = () => ((settings.playerName || '').trim().split(/\s+/)[0]) || 'piloto';

// ── pista e mundo (trocam no menu) ──
let track, world, scene, hudMap;
// sua equipe (garagem): nome, cores, capacete, número e patrocinadores — vale para você e para o companheiro de equipe
const TEAM_DEFAULT = { name: 'Höfelmann Racing', paint: '#E9EDF3', accent: '#FF6A2B', helmet: '#FF6A2B', helmet2: '#FFFFFF', number: 7, lateral: 'casas', motor: 'brise', asa: 'andersoft', custom: '' };
const myTeam = () => ({ ...TEAM_DEFAULT, ...(settings.team || {}) });
const spId = (v, t) => (v === 'custom' ? (t.custom ? 'txt:' + t.custom : 'nenhum') : v);
const HOFELMANN_SPONSORS = { lateral: 'casas', motor: 'brise', asa: 'andersoft' };
function applyTeam() {
    const t = myTeam();
    Object.assign(TEAMS_LIST[0], { name: t.name || TEAM_DEFAULT.name, paint: t.paint, accent: t.accent });
    HOFELMANN_SPONSORS.lateral = spId(t.lateral, t); HOFELMANN_SPONSORS.motor = spId(t.motor, t); HOFELMANN_SPONSORS.asa = spId(t.asa, t);
}
const OTHER_SPONSORS = ['PNEUS ROCHA', 'CAFÉ TROPEIRO', 'BANCO SOL', 'OLEO VALE', 'TELECOM SUL', 'LUZ ENERGIA', 'MOTO PEÇAS', 'AGRO VERDE', 'SEGUROS ALFA'];
const sponsorsFor = (team) => team === 0 ? { ...HOFELMANN_SPONSORS } : { lateral: OTHER_SPONSORS[team % 9], motor: OTHER_SPONSORS[(team + 3) % 9], asa: OTHER_SPONSORS[(team + 6) % 9] };
applyTeam();
const playerCarOpts = () => { const t = myTeam(); return { paint: t.paint, accent: t.accent, number: TEAMS_LIST[0].playerNumber, helmet: t.helmet, helmet2: t.helmet2, sponsors: { ...HOFELMANN_SPONSORS }, style: settings.carStyle }; };
let playerModel = createModel(playerCarOpts());
// troca o visual dos carros (Ajustes): refaz o seu carro na hora; os adversários na próxima largada
function rebuildPlayerModel() {
    const old = playerModel;
    applyTeam();
    playerModel = createModel(playerCarOpts());
    if (scene) { scene.remove(old.root); scene.add(playerModel.root); }
    if (st.race) st.race.player.model = playerModel;
}
let ghostModel = createModel({ ghost: true, number: TEAMS_LIST[0].playerNumber });
ghostModel.root.visible = false;
let aiModels = [];   // [{entity, model}]

function disposeScene(sc) {
    sc.traverse((o) => {
        if (o === playerModel.root || o === ghostModel.root) return;
        if (o.geometry && !aiModels.some((m) => m.model.root === o)) o.geometry.dispose();
        if (o.material) for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); }
    });
}
function loadTrack(id) {
    if (scene) { scene.remove(playerModel.root, ghostModel.root); disposeScene(scene); }
    track = new Track(id);
    track.setVehicle(isMoto());   // ritmo dos adversários e cores da linha ideal
    world = buildWorld(track, renderer, settings);
    scene = world.scene;
    scene.add(playerModel.root, ghostModel.root);
    st.fx = new Effects(scene, track, settings.quality);
    st.crews = new PitCrews(scene, track);
    st.rescue = new Rescue(scene, track);
    st.marshals = new Marshals(scene, track);
    buildBillboards(scene, track);
    previewAtmosphere();
    hudMap = mapPath($('hMapa'));
    const m = mapPath($('pistaMapa'), 14); m.car.style.display = 'none'; m.ghost.style.display = 'none';
}

// ── estado ──
const st = { screen: 'menu', mode: 'treino', cam: settings.camera, toast: 0, acc: 0, camYaw: 0, camPos: new THREE.Vector3(), lastCmd: { throttle: 0 },
    returnTo: 'menu', best: null, race: null, resultsT: -1, lastLights: 0, goT: 0 };
const rec = new GhostRecorder();
window.__hracer = { st, fmt, sound, radio, get scene() { return scene; }, renderer, get track() { return track; }, get race() { return st.race; }, get car() { return st.race ? st.race.player.car : null; } };

function assistsFromSettings() {
    return { abs: settings.abs, tc: settings.tc, autoGear: settings.autoGear, steerHelp: AUTO ? false : settings.steerHelp, spinHelp: AUTO ? false : settings.spinHelp !== false };
}

function clearAiModels() { for (const { model } of aiModels) scene.remove(model.root); aiModels = []; }

// clima da prévia no menu (sorteado aparece seco até a largada)
function previewAtmosphere() {
    const w = settings.weather === 'chuva' ? 'chuva' : 'seco';
    applyAtmosphere(world, renderer, w, settings.time);
    st.fx.setRain(w === 'chuva', settings.quality);
}
function startSession(mode, champ = false, keepWeather = false) {
    st.mode = mode;
    if (!(mode === 'relogio' && champ)) st.qsim = null;   // fora da classificação
    // clima da sessão: sorteado = 35% de chance de chuva (mantido da classificação para a corrida)
    if (!keepWeather || !st.weather) st.weather = settings.weather === 'aleatorio' ? (Math.random() < 0.35 ? 'chuva' : 'seco') : settings.weather;
    applyAtmosphere(world, renderer, st.weather, settings.time);
    st.fx.setRain(st.weather === 'chuva', settings.quality);
    st.champ = champ ? loadSeason() : null;
    st.champSaved = false;
    st.best = loadBest(vkey());
    clearAiModels();
    const c = st.champ;
    st.race = new Race(track, c
        ? { mode, moto: isMoto(), laps: c.laps, gridOrder: st.qualiOrder || gridOrder(c), difficulty: c.difficulty, traffic: mode === 'relogio' && st.qctx && st.qctx.pending ? st.qctx.traffic : undefined, assists: assistsFromSettings(), autopilot: AUTO, weather: st.weather, startCompound: settings.startCompound, wearMul: settings.wear, damage: settings.damage !== 0, setup: setupFor(track.id) }
        : { mode, moto: isMoto(), laps: settings.laps, opponents: settings.opponents, difficulty: settings.difficulty, grid: settings.grid, gridOrder: mode === 'corrida' && st.qualiOrder ? st.qualiOrder : undefined, traffic: mode === 'relogio' && st.qctx && st.qctx.pending ? st.qctx.traffic : undefined, assists: assistsFromSettings(), autopilot: AUTO, weather: st.weather, startCompound: settings.startCompound, wearMul: settings.wear, damage: settings.damage !== 0, setup: setupFor(track.id) });
    if (st.qctx) st.qctx.pending = false;   // o tráfego vale só para a sessão de classificação que acabou de começar
    for (const e of st.race.entities) {
        if (e.isPlayer) { e.model = playerModel; continue; }
        const model = createModel({ paint: e.team.paint, accent: e.team.accent, number: e.driver.number, sponsors: sponsorsFor(e.driver.team), style: settings.carStyle, ...(e.driver.team === 0 ? { helmet: myTeam().helmet, helmet2: myTeam().helmet2 } : {}) });
        scene.add(model.root);
        e.model = model;
        aiModels.push({ entity: e, model });
    }
    radio.stop();
    st.eng = new Engineer(radio, { race: st.race, track, name: firstName(), mode, champ: !!st.champ, quali: false });
    st.rec = new ReplayRecorder(st.race.entities);
    st.teleCur = []; st.teleK = -1; st.teleLast = null;
    try { st.teleBest = JSON.parse(localStorage.getItem(TELE_KEY(vkey())) || 'null'); } catch { st.teleBest = null; }
    st.fx.clear();
    if (st.rescue) st.rescue.clear();
    $('acidente').classList.add('escondido');
    st.tvCams = tvCameras(track);
    const p = st.race.player;
    st.camYaw = p.car.yaw; st.camPos.set(p.car.x, 2, p.car.z);
    rec.reset();
    st.resultsT = -1; st.lastLights = 0; st.goT = 0; st.finishing = null; st.statSent = false; st.finishedMusic = false; st.chkRecT = null;
    world.racingLine.visible = !!settings.line;
    showScreen('play');
    $('hModo').textContent = (mode === 'relogio' ? 'Contra o relógio' : mode === 'corrida' ? 'Corrida' : 'Treino livre') + (st.weather === 'chuva' ? ' · chuva' : '');
    $('hDeltaCaixa').classList.toggle('escondido', mode !== 'relogio');
    $('hTorre').classList.toggle('escondido', mode !== 'corrida');
    $('hPos').classList.add('escondido'); st.lastBigPos = null;
    $('hLargada').classList.toggle('escondido', mode !== 'corrida');
    sound.start();
    if (st.weather === 'chuva') toast('Pista molhada: freie antes e acelere com cuidado', 4);
    else if (mode === 'relogio') toast('Volta de saída: o cronômetro começa na linha');
    else if (mode === 'treino') toast('Treino livre: boa pilotagem!');
}

function toast(msg, secs = 3.2) { const el = $('hToast'); el.textContent = isMoto() ? paraMoto(msg) : msg; el.classList.remove('escondido'); st.toast = secs; }

// ── eventos da sessão ──
function handleEvents() {
    const race = st.race;
    for (const ev of race.events) {
        if (ev.type === 'luz') sound.beep(440, 0.18);
        else if (ev.type === 'largada') { sound.beep(880, 0.35); st.goT = 1.2; }
        else if (ev.type === 'batida' || ev.type === 'muro') {
            const c = race.player.car;
            for (let k = 0; k < Math.min(40, ev.v * 3); k++) st.fx.emit(c.x + (Math.random() - 0.5) * 2, track.y[race.player.idx] + 0.3, c.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 8, 1 + Math.random() * 3, (Math.random() - 0.5) * 8, 1, 0.65 + Math.random() * 0.25, 0.2, 0.9, 0.18, 0.5, 0);
            sound.hit(Math.min(1, ev.v / 18)); input.rumble(Math.min(1, ev.v / 12), 0.6, 220); }
        else if (ev.type === 'volta' && ev.entity.isPlayer) {
            teleLap(ev);
            if (st.qsim) {
                st.qLaps++;
                if (ev.valid && (st.qBest == null || ev.time < st.qBest)) st.qBest = ev.time;
                toast(`Volta ${st.qLaps} de 3 · ${ev.valid ? fmt(ev.time) : 'inválida'}${st.qBest != null ? '  ·  seu melhor ' + fmt(st.qBest) : ''}`, 4);
                if (ev.valid && (!st.best || ev.time < st.best.time)) { saveBest(vkey(), ev.time, rec.frames, ev.splits); st.best = loadBest(vkey()); }
                if (st.qLaps >= 3) finishQuali();
            } else if (st.mode !== 'corrida') {
                ev.best = ev.valid && (!st.best || ev.time < st.best.time); ev.delta = st.best && ev.valid ? ev.time - st.best.time : null;
                if (ev.valid && (!st.best || ev.time < st.best.time)) {
                    const prev = st.best ? st.best.time : null;
                    saveBest(vkey(), ev.time, rec.frames, ev.splits);
                    st.best = loadBest(vkey());
                    if (st.mode === 'relogio' && st.weather !== 'chuva') submitRanking(ev.time, ev.splits);
                    toast('NOVA MELHOR VOLTA · ' + fmt(ev.time) + (prev ? '  (' + fmt(ev.time - prev, true) + ')' : ''));
                } else toast((ev.valid ? 'Volta ' : 'Volta inválida · ') + fmt(ev.time));
            } else if (!race.player.finished) toast('Volta ' + fmt(ev.time) + (race.player.lap === st.race.opts.laps ? '  ·  ÚLTIMA VOLTA' : ''));
        } else if (ev.type === 'box-entrada' && ev.entity.isPlayer) toast('Entrando nos boxes · limite de 80 km/h');
        else if (ev.type === 'box-troca' && ev.entity.isPlayer) { toast('Parada de ' + ev.stop.toFixed(1).replace('.', ',') + ' s · pneus ' + COMPOUNDS[ev.compound].name.toUpperCase() + ' (frios: cuidado na primeira volta)', 4); sound.beep(660, 0.15); }
        else if (ev.type === 'dano') {
            // pedaços de carbono e da pintura voando da frente do carro
            const c = ev.entity.car, [fx, fz] = c.forward(), col = new THREE.Color(ev.entity.team.paint);
            if ((c.x - camera.position.x) ** 2 + (c.z - camera.position.z) ** 2 < 150 * 150)
                for (let k = 0, nose = ev.entity.car.moto ? 0.9 : 2.7; k < (ev.entity.car.moto ? 14 : 26); k++) {
                    const paintBit = k % 3 === 0, sx = (Math.random() - 0.5) * 2;
                    st.fx.emit(c.x + fx * nose + (Math.random() - 0.5) * 1.6, track.y[ev.entity.idx] + 0.25, c.z + fz * nose + (Math.random() - 0.5) * 1.6,
                        fx * c.speed * 0.5 + sx * 5, 1.5 + Math.random() * 4, fz * c.speed * 0.5 + (Math.random() - 0.5) * 5,
                        paintBit ? col.r : 0.09, paintBit ? col.g : 0.1, paintBit ? col.b : 0.11, 1, 0.12 + Math.random() * 0.1, 1.4, 0);
                }
            if (ev.entity.isPlayer) {
                const WN = ['dianteira esquerda', 'dianteira direita', 'traseira esquerda', 'traseira direita'];
                const msg = { 'asa': ev.damage > 0.6 ? 'ASA DIANTEIRA DESTRUÍDA · vá para os boxes (B)' : 'Asa dianteira danificada · o carro sai de frente',
                    'asa-traseira': ev.damage > 0.5 ? 'ASA TRASEIRA QUEBRADA · sem asa móvel, a traseira escapa' : 'Asa traseira danificada · cuidado com a traseira',
                    'suspensao': 'Suspensão ' + WN[ev.wheel] + ' danificada · o carro puxa para o lado',
                    'furo': 'PNEU FURADO (' + WN[ev.wheel] + ') · vá para os boxes (B)',
                    'motor': ev.damage > 0.6 ? 'MOTOR MUITO DANIFICADO · alivie o giro' : 'Motor danificado por giro alto · troque de marcha antes' }[ev.part || 'asa'];
                const motoMsg = c.moto && { 'asa': ev.damage > 0.6 ? 'CARENAGEM DESTRUÍDA · vá para os boxes (B)' : 'Carenagem danificada · a moto perde velocidade na reta',
                    'asa-traseira': 'Rabeta danificada', 'suspensao': 'GARFO TORTO · a moto puxa para o lado, vá para os boxes (B)',
                    'motor': 'Motor danificado na queda · menos potência' }[ev.part || 'asa'];
                if (!(c.moto && c.fall)) toast(motoMsg || msg, 4);   // caído, vale o aviso da queda
                input.rumble(1, 1, 300);
            }
        }
        else if (ev.type === 'aviso' && ev.entity.isPlayer) { toast('LIMITE DE PISTA · aviso ' + ev.n + ' de 3'); input.rumble(0.3, 0.3, 150); }
        else if (ev.type === 'punicao' && ev.entity.isPlayer) { toast('PUNIÇÃO: +5 s por cortar curvas' + (ev.total > 5 ? ' (total ' + ev.total + ' s)' : ''), 4); sound.beep(330, 0.4); }
        else if (ev.type === 'bandeirada') toast('BANDEIRA QUADRICULADA · vence ' + ev.entity.driver.name);
        else if (ev.type === 'queda') {
            if (ev.entity.isPlayer) { toast('VOCÊ CAIU · aguarde o piloto levantar a moto', 3.5); input.rumble(1, 1, 600); sound.beep(200, 0.35); }
            else { const c = ev.entity.car, p = race.player.car; if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 < 400 * 400) toast(ev.entity.driver.name + ' caiu!', 3); }
        }
        else if (ev.type === 'levantou' && ev.entity.isPlayer) { toast('De volta à pista' + (ev.entity.car.dmg.front > 0.55 ? ' · moto avariada, boxes (B)' : ''), 3); sound.beep(660, 0.12); }
        else if (ev.type === 'acidente') crashEvent(ev);
        else if (ev.type === 'roda-solta') looseWheel(ev);
        else if (ev.type === 'investigacao') toast('COMISSÁRIOS · incidente entre ' + ev.a.driver.name + ' e ' + ev.b.driver.name + ' sob investigação', 4);
        else if (ev.type === 'decisao') stewardsDecision(ev);
        else if (ev.type === 'roda-aviso' && ev.entity.isPlayer) toast('A SUSPENSÃO NÃO VAI AGUENTAR · vá para os boxes (B) antes que a roda se solte', 5);
        else if (ev.type === 'quebra') toast(ev.entity.driver.name + ' com problema de ' + ev.reason + ', perdendo ritmo', 4);
        else if (ev.type === 'abandono') toast('ABANDONO · ' + ev.entity.driver.name + ' (' + ev.reason + ')', 4);
        else if (ev.type === 'rodada' && ev.entity !== race.player) { const c = ev.entity.car, p = race.player.car; if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 < 400 * 400) toast(ev.entity.driver.name + ' rodou!', 3); }
        else if (ev.type === 'chegada' && ev.entity.isPlayer) { toast('Você terminou em ' + ev.entity.pos + 'º'); st.resultsT = 3; st.finishedMusic = true; music('chegada'); }
    }
    if (st.eng) for (const ev of race.events) st.eng.event(ev);
    race.events.length = 0;
}

// ── câmeras ──
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function updateCamera(dt, x, y, z, yaw, car) {
    const cockpit = st.cam === 'cockpit' && st.screen !== 'menu' && !car.fall;   // na queda, a câmera sai para fora
    playerModel.helmet.visible = !cockpit || !!car.fall;
    playerModel.setHaloView(cockpit ? settings.halo : null);
    if (cockpit) {
        playerModel.body.updateMatrixWorld(true);
        tmpA.set(isMoto() ? 0 : -(car.gLat || 0) * 0.004, playerModel.eyeY, playerModel.eyeZ ?? -0.04); playerModel.body.localToWorld(tmpA);
        tmpB.set(0, playerModel.eyeY - (isMoto() ? 1.5 : 0.27), isMoto() ? 7 : 12); playerModel.body.localToWorld(tmpB);
        camera.position.copy(tmpA); camera.lookAt(tmpB);
        if (isMoto()) camera.rotateZ(-playerModel.leanAngle * 0.3);   // o horizonte deita junto
        camera.fov = 74;
    } else if (st.screen === 'menu' || st.screen === 'prep' || st.screen === 'garagem') {
        const a = performance.now() / 9000;
        camera.position.set(x + Math.sin(a) * 8, y + 2.2, z + Math.cos(a) * 8);
        camera.lookAt(x, y + 0.6, z);
        camera.fov = 45;
    } else {
        // a câmera segue a TRAJETÓRIA do carro (direção da velocidade), não a carroceria:
        // assim um toque no volante vira o bico para a curva, sem a traseira "balançar" na tela
        const [wvx, wvz] = car.worldVel ? car.worldVel() : [0, 0];
        const spd = Math.hypot(wvx, wvz);
        let course = spd > 6 && car.vx > 0 ? Math.atan2(wvx, wvz) : yaw;
        let dc = course - yaw; while (dc > Math.PI) dc -= 2 * Math.PI; while (dc < -Math.PI) dc += 2 * Math.PI;
        course = yaw + Math.max(-0.5, Math.min(0.5, dc));   // rodando de lado: não deixa a câmera virar demais
        let d = course - st.camYaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        st.camYaw += d * Math.min(1, dt * 9);
        const fx = Math.sin(st.camYaw), fz = Math.cos(st.camYaw);
        // ponto de apoio no eixo traseiro: o carro gira em volta dele na tela (o bico entra na curva, a traseira fica firme)
        const moto = isMoto(), axle = moto ? 0.73 : 1.98;
        const ax = x - Math.sin(yaw) * axle, az = z - Math.cos(yaw) * axle;
        const want = tmpA.set(ax - fx * (moto ? 3.4 : 4.6), y + (moto ? 1.75 : 2.15), az - fz * (moto ? 3.4 : 4.6));
        st.camPos.lerp(want, Math.min(1, dt * 16));
        if (st.camPos.distanceTo(want) > 20) st.camPos.copy(want);
        camera.position.copy(st.camPos);
        camera.lookAt(ax + fx * 5.5, y + (moto ? 0.8 : 0.85), az + fz * 5.5);
        if (moto && !car.fall) camera.rotateZ(-playerModel.leanAngle * 0.1);
        camera.fov = 60 + Math.min(12, car.speed * 0.13);
    }
    camera.updateProjectionMatrix();
}

// ── painel ──
const hud = {};
for (const id of ['hVolta', 'hTempo', 'hS1', 'hS2', 'hS3', 'hMelhor', 'hUltima', 'hInvalida', 'hDelta', 'hVel', 'hMarcha', 'hGiro', 'hComb', 'hAsa', 'hToast', 'hAjudas', 'hTorre', 'hLargada']) hud[id] = $(id);
const lights = Array.from({ length: 15 }, () => { const s = document.createElement('span'); $('hLuzes').appendChild(s); return s; });
const tireEls = [...$('hPneus').children];
const startLights = [...hud.hLargada.children];
const cache = new Map();
const setText = (el, v) => { if (cache.get(el) !== v) { cache.set(el, v); el.textContent = v; } };
const setClass = (el, v) => { if (cache.get(el.id + 'c') !== v) { cache.set(el.id + 'c', v); el.className = v; } };
const setHtml = (el, v) => { if (cache.get(el.id + 'h') !== v) { cache.set(el.id + 'h', v); el.innerHTML = v; } };

// cor da equipe que aparece bem no fundo escuro (a mais clara entre pintura e detalhe, sem ser branca)
function teamColor(team) {
    const lum = (h) => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
    const c = [team.accent, team.paint].filter((h) => lum(h) < 235).sort((a, b) => lum(b) - lum(a));
    return c[0] || '#C4CBD8';
}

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
    const others = document.createElementNS(ns, 'g'); svg.appendChild(others);
    const dot = (color, r) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('r', r); c.setAttribute('fill', color); c.setAttribute('stroke', '#0A0D12'); c.setAttribute('stroke-width', 2); svg.appendChild(c); return c; };
    return { P, others, ns, ghost: dot('#B9A6FF', 5), car: dot('#FF6A2B', 7) };
}

function updateHud() {
    const race = st.race, p = race.player, car = p.car;
    const isRace = st.mode === 'corrida';
    const lapNum = p.lap;
    const lapText = isRace ? (race.phase !== 'running' ? 'NO GRID' : p.finished ? 'CHEGADA' : 'VOLTA ' + Math.max(1, Math.min(lapNum, st.race.opts.laps)) + '/' + st.race.opts.laps) : lapNum > 0 ? 'VOLTA ' + lapNum : 'VOLTA DE SAÍDA';
    const standings = isRace ? race.standings() : null;
    setText(hud.hVolta, (isRace && race.phase === 'running' ? 'P' + p.pos + '/' + race.entities.length + '  ·  ' : '') + lapText);
    const t = lapNum > 0 && !p.finished ? race.time - p.lapStart : 0;
    setText(hud.hTempo, isRace && race.phase === 'running' ? fmt(race.time) : fmt(t));
    const bs = st.best && st.best.splits;
    for (let k = 0; k < 3; k++) {
        const el = hud['hS' + (k + 1)];
        const v = lapNum > 0 ? p.splits[k] : null;
        setText(el, 'S' + (k + 1) + ' ' + (v != null ? fmt(v) : '—'));
        setClass(el, v == null ? '' : !bs || v < bs[k] ? 'roxo' : v < bs[k] + 0.25 ? 'verde' : 'amarelo');
    }
    setText(hud.hMelhor, isRace ? fmt(p.bestLap) : st.best ? fmt(st.best.time) : '–');
    setText(hud.hUltima, p.lastLap != null ? fmt(p.lastLap) : '–');
    hud.hInvalida.classList.toggle('escondido', !(lapNum > 0 && p.invalid && !isRace));
    if (st.mode === 'relogio') {
        let dtxt = '–', col = '#EEF1F6';
        if (lapNum > 0 && st.best) { const tb = ghostTimeAt(st.best, p.s); if (tb != null && p.s < track.length - 30) { const d = t - tb; dtxt = fmt(d, true); col = d <= 0 ? '#39D98A' : '#FF4B3E'; } }
        setText(hud.hDelta, dtxt); hud.hDelta.style.color = col;
    }
    setText(hud.hVel, String(Math.round(car.kmh)));
    setText(hud.hMarcha, car.gear === -1 ? 'R' : car.speed < 0.5 && st.lastCmd.throttle < 0.05 ? 'N' : String(car.gear));
    setText(hud.hGiro, Math.round(car.rpm).toLocaleString('pt-BR'));
    const lit = Math.max(0, Math.min(15, Math.round((car.rpm - car.s.rpmMax * 0.68) / (car.s.rpmMax * 0.296) * 15)));
    lights.forEach((el, i) => { el.style.background = i < lit ? (i < 5 ? '#39D98A' : i < 10 ? '#FF4B3E' : '#8B5CF6') : '#2A3140'; });
    setText(hud.hComb, car.fuel.toFixed(1).replace('.', ',') + ' kg');
    // pneu: composto, desgaste e pedido de box
    const comp = COMPOUNDS[car.compound], wearPct = Math.round(Math.max(...car.tires.map((t) => t.wear)) * 100);
    setText($('hComp'), comp.name); $('hComp').style.color = comp.color;
    setText($('hGasto'), wearPct + '% gasto'); $('hGasto').style.color = wearPct > 72 ? '#FF6B5C' : wearPct > 50 ? '#F2C744' : '';
    const boxTxt = p.pit ? (p.pit.phase === 'parado' ? 'TROCANDO OS PNEUS…' : 'NOS BOXES · 80 KM/H') : p.boxReq ? 'BOX NESTA VOLTA · ' + COMPOUNDS[p.nextCompound].name.toUpperCase() : '';
    // danos por peça: só o que está quebrado
    const D = car.dmg, WN = ['DE', 'DD', 'TE', 'TD'], parts = [];
    if (D.front > 0.04) parts.push((car.moto ? 'CARENAGEM ' : 'ASA DIANT. ') + Math.round(D.front * 100) + '%');
    if (D.rear > 0.04) parts.push((car.moto ? 'RABETA ' : 'ASA TRAS. ') + Math.round(D.rear * 100) + '%');
    D.susp.forEach((v, i) => { if (D.wheelOff && D.wheelOff[i]) parts.push('RODA SOLTA ' + WN[i]); else if (v > 0.04) parts.push('SUSP. ' + WN[i] + (v >= 0.9 ? ' QUEBRADA' : '')); });
    D.flat.forEach((f, i) => { if (f) parts.push('FURO ' + WN[i]); });
    if (D.engine > 0.04) parts.push('MOTOR ' + Math.round(D.engine * 100) + '%');
    if ((car.engStress || 0) > 0.6) parts.push('MOTOR QUENTE · ALIVIE O GIRO');
    setText($('hDano'), parts.join(' · ')); $('hDano').classList.toggle('escondido', !parts.length);
    setText($('hBox'), boxTxt); $('hBox').classList.toggle('escondido', !boxTxt);
    car.tires.forEach((tr, i) => {
        const el = tireEls[i], tt = Math.round(tr.temp);
        setText(el, String(tt));
        el.style.background = tt < 80 ? '#7DB7F0' : tt <= 112 ? (tt >= 92 ? '#39D98A' : '#9ADBB9') : '#FF8A5C';
    });
    const zone = track.inDrs(p.idx), allowed = zone && (!isRace || (p.drsOk && p.lap >= 2));
    setText(hud.hAsa, car.drs ? 'ASA ABERTA' : allowed ? 'ASA: ESPAÇO' : zone && isRace ? 'ASA: > 1 s' : 'ASA FECHADA');
    setClass(hud.hAsa, 'asa' + (car.drs ? ' aberta' : allowed ? ' zona' : '') + (car.moto ? ' escondido' : ''));
    const aj = [['ABS', settings.abs], ['TRAÇÃO', settings.tc], ['LINHA', settings.line], ['AUTO', settings.autoGear]].map(([n, on]) => `<span class="${on ? 'on' : ''}">${n}</span>`).join('') + '<span class="dica">C: câmera · R: voltar à pista · Esc: pausa</span>';
    setHtml(hud.hAjudas, aj);
    // mapa
    const [mx, mz] = hudMap.P(car.x, car.z);
    hudMap.car.setAttribute('cx', mx.toFixed(1)); hudMap.car.setAttribute('cy', mz.toFixed(1));
    hudMap.ghost.style.display = ghostModel.root.visible ? '' : 'none';
    if (ghostModel.root.visible) { const [gx, gz] = hudMap.P(ghostModel.root.position.x, ghostModel.root.position.z); hudMap.ghost.setAttribute('cx', gx.toFixed(1)); hudMap.ghost.setAttribute('cy', gz.toFixed(1)); }
    // posição e volta bem grandes no alto da tela (corrida); na classificação, só a volta
    if (isRace || st.qsim) {
        const pb = $('hPos');
        const show = isRace ? race.phase === 'running' && !p.finished : true;
        pb.classList.toggle('escondido', !show);
        const total = isRace ? race.opts.laps : 3, lapN = isRace ? Math.max(1, Math.min(p.lap, total)) : st.qLaps + 1;
        const last = isRace && lapN === total;
        const lapHtml = !isRace && p.lap < 1 ? '<em class="vt">VOLTA DE SAÍDA</em>'
            : `<em class="vt${last ? ' ultima' : ''}">${last ? 'ÚLTIMA VOLTA' : 'VOLTA'}</em><b class="vn${last ? ' ultima' : ''}">${Math.min(lapN, total)}</b><span>/${total}</span>`;
        if (show && !isRace) setHtml(pb, lapHtml);
        if (show && isRace) {
            setHtml(pb, `<b>P${p.pos}</b><span>/${race.entities.length}</span><i class="sep"></i>${lapHtml}`);
            if (st.lastBigPos != null && p.pos !== st.lastBigPos) { pb.classList.remove('ganhou', 'perdeu'); void pb.offsetWidth; pb.classList.add(p.pos < st.lastBigPos ? 'ganhou' : 'perdeu'); }
            st.lastBigPos = p.pos;
        }
    }
    // pontos dos adversários no mapa (corrida e tráfego da classificação)
    if (aiModels.length) {
        if (hudMap.others.childElementCount !== aiModels.length) {
            hudMap.others.innerHTML = '';
            for (const { entity } of aiModels) { const c = document.createElementNS(hudMap.ns, 'circle'); c.setAttribute('r', 3.6); c.setAttribute('fill', entity.team.paint); c.setAttribute('stroke', entity.team.accent); c.setAttribute('stroke-width', 1.4); hudMap.others.appendChild(c); }
        }
        aiModels.forEach(({ entity }, k) => { const [ax, az] = hudMap.P(entity.car.x, entity.car.z); const c = hudMap.others.children[k]; c.setAttribute('cx', ax.toFixed(1)); c.setAttribute('cy', az.toFixed(1)); });
    }
    if (isRace) {
        // torre de posições: líderes e quem está perto de você
        const rows = [];
        const pi = p.pos - 1, show = new Set([0, 1, 2]);
        for (let k = pi - 2; k <= pi + 2; k++) if (k >= 0 && k < standings.length) show.add(k);
        let lastK = -1;
        for (const k of [...show].sort((a, b) => a - b)) {
            if (lastK >= 0 && k > lastK + 1) rows.push('<div><span></span><span>···</span><span></span></div>');
            const e = standings[k], leader = standings[0];
            let gap = 'Líder';
            if (k > 0) {
                if (e.finished && leader.finished && e.finishLaps < leader.finishLaps) gap = '+' + (leader.finishLaps - e.finishLaps) + ' V';
                else if (e.finished && leader.finished) gap = fmt(e.finishTime - leader.finishTime, true);
                else { const laps = Math.floor((leader.progress - e.progress) / track.length); gap = laps >= 1 ? '+' + laps + ' V' : '+' + ((leader.progress - e.progress) / Math.max(20, e.car.speed)).toFixed(1).replace('.', ','); }
            }
            if (e.pit) gap = 'BOX';
            rows.push(`<div class="${e.isPlayer ? 'voce' : ''}"><b>${k + 1}</b><span><i style="background:${teamColor(e.team)}"></i>${e.driver.short}</span><span>${gap}</span></div>`);
            lastK = k;
        }
        setHtml(hud.hTorre, rows.join(''));
        // luzes de largada
        const on = race.phase === 'lights' ? race.lights : 0;
        if (cache.get('lz') !== on + '|' + (st.goT > 0)) {
            cache.set('lz', on + '|' + (st.goT > 0));
            startLights.forEach((el, i) => el.classList.toggle('on', i < on));
            hud.hLargada.classList.toggle('vai', st.goT > 0);
            hud.hLargada.classList.toggle('escondido', !(race.phase !== 'running' || st.goT > 0));
        }
    }
    $('hud').classList.toggle('cockpit', st.cam === 'cockpit' && settings.cockpitHud && !isMoto());
}

let dispT = 0;
function drawWheelDisplay() {
    const race = st.race, p = race.player, car = p.car;
    const c = playerModel.dispCanvas, x = c.getContext('2d');
    x.fillStyle = '#05070A'; x.fillRect(0, 0, 256, 128);
    const lit = Math.max(0, Math.min(12, Math.round((car.rpm - car.s.rpmMax * 0.68) / (car.s.rpmMax * 0.296) * 12)));
    for (let i = 0; i < 12; i++) { x.fillStyle = i < lit ? (i < 4 ? '#39D98A' : i < 8 ? '#FF4B3E' : '#8B5CF6') : '#1a1e26'; x.fillRect(16 + i * 19, 6, 15, 9); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#FF6A2B'; x.font = '800 72px "Barlow Condensed", Arial'; x.fillText(car.gear === -1 ? 'R' : car.speed < 0.5 ? 'N' : String(car.gear), 128, 70);
    x.fillStyle = '#EEF1F6'; x.font = '700 30px "Barlow Condensed", Arial'; x.fillText(String(Math.round(car.kmh)), 46, 64);
    x.font = '600 13px Inter, Arial'; x.fillStyle = '#A8B1C2'; x.fillText('KM/H', 46, 88);
    let right = '–', rcol = '#A8B1C2', rlab = 'DIFERENÇA';
    if (st.mode === 'corrida') { right = 'P' + (p.pos || '-'); rcol = '#EEF1F6'; rlab = 'POSIÇÃO'; }
    else if (p.lap > 0 && st.best) { const tb = ghostTimeAt(st.best, p.s); if (tb != null) { const d = (race.time - p.lapStart) - tb; right = (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2).replace('.', ','); rcol = d <= 0 ? '#39D98A' : '#FF4B3E'; } }
    x.fillStyle = rcol; x.font = '700 26px "Barlow Condensed", Arial'; x.fillText(right, 210, 64);
    x.font = '600 13px Inter, Arial'; x.fillStyle = '#A8B1C2'; x.fillText(car.drs ? 'ASA ABERTA' : rlab, 210, 88);
    x.fillText(st.mode === 'corrida' ? 'V' + Math.max(1, Math.min(p.lap, st.race.opts.laps)) + '/' + st.race.opts.laps + ' · ' + fmt(race.time) : (p.lap > 0 ? 'V' + p.lap + ' · ' : '') + fmt(p.lap > 0 ? race.time - p.lapStart : 0), 128, 116);
    playerModel.dispTex.needsUpdate = true;
}

// ── resultado ──
function showResults() {
    const race = st.race, rows = race.standings(), leader = rows[0];
    const fastestE = rows.reduce((b, e) => (e.bestLap != null && (b == null || e.bestLap < b.bestLap) ? e : b), null);
    let pts = null;
    if (st.champ && !st.champSaved) {
        // guarda o resultado na temporada (uma vez só)
        pts = addResult(st.champ, track.id, rows.map((e) => e.driver.short), fastestE && fastestE.driver.short, rows.filter((e) => e.out).map((e) => e.driver.short));
        saveSeason(st.champ); st.champSaved = true; st.champPts = pts; st.qualiOrder = null;
    } else if (st.champ) pts = st.champPts;
    // estatísticas da conta (uma vez por corrida)
    if (!st.statSent && window.HR && (st.mode === 'corrida')) {
        st.statSent = true;
        const me = race.player, finished = !me.out && (me.finished || me.pos > 0);
        let champion = false;
        if (st.champ && st.champ.done) champion = driverStandings(st.champ)[0].short === 'VOC';
        window.HR.result({ track: track.id, pos: finished ? me.pos : 0, field: rows.length, laps: race.opts.laps, points: pts ? (pts.VOC || 0) : 0,
            pole: me.gridPos === 0, fastest: fastestE === me, season_done: !!(st.champ && st.champ.done), champion });
    }
    $('resBotoesQuali').classList.add('escondido');
    $('resBotoes').classList.toggle('escondido', !!st.champ);
    $('resBotoesCamp').classList.toggle('escondido', !st.champ);
    $('resTabela').classList.toggle('com-pontos', !!pts);
    $('resTitulo').textContent = race.player.pos === 1 ? 'VITÓRIA!' : 'RESULTADO · ' + race.player.pos + 'º LUGAR';
    $('resSub').textContent = (st.champ ? 'Campeonato · etapa ' + st.champ.round + ' de ' + st.champ.tracks.length + ' · ' : '') + track.name + ' · ' + race.opts.laps + (race.opts.laps === 1 ? ' volta · ' : ' voltas · ') + DIFFICULTY[race.opts.difficulty].label;
    const fastest = Math.min(...rows.map((e) => e.bestLap ?? 1e9));
    $('resTabela').innerHTML = '<div><span>POS</span><span>PILOTO</span><span>EQUIPE</span><span>TEMPO</span><span>MELHOR</span>' + (pts ? '<span>PTS</span>' : '') + '</div>' + rows.map((e, k) => {
        let time;
        const pen = e.penalty ? ` <small style="color:#FF8A5C">(+${e.penalty} s)</small>` : '';
        if (k === 0) time = fmt(e.finishTime + e.penalty) + pen;
        else if (e.out === 'desclassificado') time = '<span style="color:#FF8A80">DESCLASSIFICADO</span>';
        else if (e.out) time = '<span style="color:#FF8A80">ABANDONO · ' + e.out + '</span>';
        else if (e.finished && e.finishLaps < leader.finishLaps) { const n = leader.finishLaps - e.finishLaps; time = '+' + n + (n > 1 ? ' voltas' : ' volta') + pen; }
        else if (e.finished) time = fmt(e.finishTime + e.penalty - leader.finishTime - leader.penalty, true) + pen;
        else { const laps = Math.floor((leader.progress - e.progress) / track.length); time = laps >= 1 ? '+' + laps + (laps > 1 ? ' voltas' : ' volta') : '+' + ((leader.progress - e.progress) / Math.max(20, e.car.speed)).toFixed(1).replace('.', ',') + ' (na pista)'; }
        const col = teamColor(e.team);
        return `<div class="${e.isPlayer ? 'voce' : ''}"><span>${k + 1}º</span><span><i style="background:${col}"></i>${e.driver.name}${e.pitStops ? ` <small class="cinza">· ${e.pitStops} parada${e.pitStops > 1 ? 's' : ''}</small>` : ''}</span><span class="cinza">${e.team.name}</span><span>${time}</span><span${e.bestLap === fastest ? ' style="color:#B9A6FF;font-weight:700"' : ''}>${fmt(e.bestLap)}</span>${pts ? `<span>${pts[e.driver.short] ? '+' + pts[e.driver.short] : ''}</span>` : ''}</div>`;
    }).join('');
    showScreen('resultado');
}

// ── retrovisores: câmera olhando para trás, desenhada numa textura pequena ──
let mirrorRT = null, mirrorCam = null, mirrorTick = 0;
function renderMirrors(car) {
    if (!mirrorRT) {
        mirrorRT = new THREE.WebGLRenderTarget(384, 128);
        mirrorRT.texture.colorSpace = THREE.SRGBColorSpace;
        mirrorCam = new THREE.PerspectiveCamera(34, 3, 0.5, 900);
    }
    if ((mirrorTick = (mirrorTick + 1) % 2) !== 0) return;   // um quadro sim, um não
    playerModel.body.updateMatrixWorld(true);
    tmpA.set(0, 1.05, -0.3); playerModel.body.localToWorld(tmpA);
    tmpB.set(0, 0.75, -30); playerModel.body.localToWorld(tmpB);
    mirrorCam.position.copy(tmpA); mirrorCam.lookAt(tmpB);
    playerModel.root.visible = false;
    renderer.setRenderTarget(mirrorRT);
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    playerModel.root.visible = true;
    void car;
}

// ── ranking online (precisa do PHP da hospedagem; sem ele, simplesmente não aparece) ──
const RANK_URL = 'api/ranking.php';
async function loadRanking() {
    const box = $('pistaRanking'), id = vkey();
    try {
        const r = await fetch(RANK_URL + '?pista=' + encodeURIComponent(id), { cache: 'no-store' });
        const d = await r.json();
        if (id !== vkey() || !Array.isArray(d.tempos)) return;
        const u = window.HR && window.HR.user, parts = u ? u.name.trim().split(/\s+/) : [], me = (parts[0] + (parts.length > 1 ? ' ' + parts[parts.length - 1][0] + '.' : '')).toLowerCase();
        box.querySelector('ol').innerHTML = d.tempos.length
            ? d.tempos.slice(0, 5).map((t) => `<li class="${t.nome.toLowerCase() === me ? 'voce' : ''}"><span>${t.nome.replace(/[<>&]/g, '')}</span><b>${fmt(t.tempo)}</b></li>`).join('')
            : '<li style="counter-increment:none"><span class="cinza">Ninguém ainda: faça o primeiro tempo no Contra o relógio</span></li>';
        box.classList.remove('escondido');
    } catch { box.classList.add('escondido'); }
}
async function submitRanking(time, splits) {
    // o tempo vai com o nome da conta (o servidor só aceita de quem está logado)
    if (!window.HR || !window.HR.user) return;
    try {
        const d = await window.HR.api('ranking.php', { pista: vkey(), tempo: time, setores: splits });
        if (d.ok && d.melhorou) setTimeout(() => toast(`Ranking online: você está em ${d.posicao}º de ${d.total}`, 4), 3500);
    } catch {}
}

// ── telemetria: velocidade, acelerador e freio a cada 5 m da volta ──
const TELE_KEY = (id) => 'hracer.tele.' + id;
function teleSample(p, cmd) {
    if (p.lap < 1 || p.pit) return;
    const k = Math.floor(p.s / 5);
    if (k === st.teleK) return;
    st.teleK = k;
    st.teleCur.push([Math.round(p.s), Math.round(p.car.kmh), Math.round((cmd.throttle || 0) * 100), Math.round((cmd.brake || 0) * 100)]);
}
function teleLap(ev) {
    const pts = st.teleCur.filter((p, k) => !(k < 5 && p[0] > track.length - 60)).sort((a, b) => a[0] - b[0]); st.teleCur = []; st.teleK = -1;   // tira as amostras de antes da linha
    if (pts.length < 50) return;
    st.teleLast = { pts, time: ev.time, splits: ev.splits, valid: ev.valid };
    if (ev.valid && (!st.teleBest || ev.time < st.teleBest.time)) {
        st.teleBest = st.teleLast;
        try { localStorage.setItem(TELE_KEY(vkey()), JSON.stringify(st.teleBest)); } catch {}
    }
}
function drawTele() {
    const box = $('teleCaixa'), L = st.teleLast;
    box.classList.toggle('escondido', !L);
    if (!L) return;
    const B = st.teleBest && st.teleBest !== L ? st.teleBest : null;
    const c = $('teleGrafico'), x = c.getContext('2d'), W = c.width, H = c.height, len = track.length;
    const top = 20, sp = 280, pedal = 110, gap = 30;
    x.clearRect(0, 0, W, H);
    const X = (s) => 40 + (s / len) * (W - 60);
    const Y = (v) => top + sp - (v / 360) * sp;
    // grade e setores
    x.strokeStyle = '#222937'; x.lineWidth = 1; x.fillStyle = '#7C8596'; x.font = '20px Inter, Arial';
    for (const v of [100, 200, 300]) { x.beginPath(); x.moveTo(40, Y(v)); x.lineTo(W - 20, Y(v)); x.stroke(); x.fillText(String(v), 2, Y(v) + 6); }
    for (let k = 1; k <= 2; k++) { const sx = X(track.sectors[k] * 2); x.setLineDash([6, 6]); x.beginPath(); x.moveTo(sx, top); x.lineTo(sx, H - 10); x.stroke(); x.setLineDash([]); x.fillText('S' + (k + 1), sx + 6, top + 18); }
    x.fillText('S1', 46, top + 18);
    const line = (pts, i, color, base, scale, w) => {
        x.strokeStyle = color; x.lineWidth = w; x.beginPath();
        pts.forEach((p, k) => { const px = X(p[0]), py = base(p[i] * scale); if (k) x.lineTo(px, py); else x.moveTo(px, py); });
        x.stroke();
    };
    if (B) line(B.pts, 1, '#B9A6FF', Y, 1, 3);
    line(L.pts, 1, '#FF6A2B', Y, 1, 3);
    // acelerador (verde) e freio (vermelho) da última volta
    const py0 = top + sp + gap, PY = (v) => py0 + pedal - (v / 100) * pedal;
    x.fillStyle = '#7C8596'; x.fillText('pedais', 2, py0 + 18);
    line(L.pts, 2, '#39D98A', PY, 1, 2);
    line(L.pts, 3, '#FF4B3E', PY, 1, 2);
    // resumo: onde ganhou ou perdeu
    let txt = `Última volta <b>${fmt(L.time)}</b>${L.valid ? '' : ' (inválida)'}. Velocidade máxima ${Math.max(...L.pts.map((p) => p[1]))} km/h.`;
    if (B && B.splits && L.splits) {
        const d = [0, 1, 2].map((k) => (L.splits[k] ?? 0) - (B.splits[k] ?? 0));
        const worst = d.indexOf(Math.max(...d));
        txt += ` Contra a melhor (${fmt(B.time)}): ` + d.map((v, k) => `S${k + 1} ${fmt(v, true)}`).join(' · ') + '.';
        if (d[worst] > 0.05) txt += ` Mais tempo perdido no <b>setor ${worst + 1}</b>: compare onde a linha laranja fica abaixo da roxa.`;
    }
    $('teleResumo').innerHTML = txt;
}

// música (protegido: um audio.js antigo em cache não tem a função)
function music(name) { if (!sound.playMusic) return; sound.playMusic(name && (settings.musicOn || {})[name] === false ? null : name); }

// ── teste de som no mixer: toca cada canal sem precisar correr ──
let previewUntil = 0;
function previewSound(kind) {
    sound.start(); sound.setMix(settings.mix);
    if (kind === 'musica') { const cur = sound.musicCur || 'menu'; sound.musicCur = null; music(cur); return; }
    const dur = kind === 'radio' ? 0 : kind === 'tudo' ? 6.5 : 3.2;
    const t0 = performance.now(); previewUntil = t0 + dur * 1000;
    if (kind === 'radio' || kind === 'tudo') setTimeout(() => radio.say(`Rádio check, ${firstName()}. Está me ouvindo bem? Pneus na temperatura, carro pronto.`, { prio: 3, force: true }), kind === 'tudo' ? 900 : 0);
    if (!dur) return;
    const fake = { rpm: 5000, speed: 0, kmh: 0, gear: 2, tires: [0, 1, 2, 3].map(() => ({ surface: 'asfalto', slip: 0, lock: false })), brakeIn: 0 };
    const tick = () => {
        const now = performance.now(), e = (now - t0) / 1000;
        if (now > previewUntil) { sound.update(fake, 0, true); return; }
        const motor = kind === 'motor' || kind === 'tudo', fx = kind === 'efeitos' || kind === 'tudo', cars = kind === 'carros' || kind === 'tudo';
        // motor: acelera subindo as marchas, depois alivia (com estouros)
        const ph = e % 3.2;
        fake.rpm = motor ? (ph < 2.4 ? 6000 + ((ph * 3) % 1) * 6200 : 12000 - (ph - 2.4) * 7000) : 5000;
        fake.gear = motor ? 2 + Math.floor(ph * 3) : 2;
        fake.speed = 40 + e * 8;
        fake.tires.forEach((t, i) => { t.surface = fx && e > 0.4 && e < 1.6 ? 'zebra' : 'asfalto'; t.slip = fx && e > 1.8 && e < 2.6 ? 1 : 0; t.lock = fx && e > 1.8 && e < 2.6 && i < 2; });
        fake.brakeIn = fx && e > 1.7 && e < 2.8 ? 1 : 0;
        sound.update(fake, motor ? (ph < 2.4 ? 1 : 0) : 0, false);
        if (!motor) sound.engBus && sound.engBus.gain.setTargetAtTime(0, sound.ctx.currentTime, 0.02);
        // um carro passando da esquerda para a direita
        if (cars) { const u = (e % 3.2) / 3.2; sound.othersUpdate([{ rpm: 11000, level: Math.max(0, 1 - Math.abs(u - 0.5) * 2.2), doppler: u < 0.5 ? 1.12 : 0.9, pan: u * 2 - 1 }]); }
        else sound.othersUpdate([]);
        requestAnimationFrame(tick);
    };
    tick();
}

// ── acerto do carro (por pista) ──
function setupFor(id) { return { ...SETUP_DEFAULT, ...(settings.setups[id] || {}) }; }
function renderSetup() {
    const s = setupFor(track.id);
    $('acPista').textContent = track.name + ' · o acerto fica salvo para esta pista';
    const bind = (id, key, fmtV) => {
        const el = $(id); el.value = s[key]; $(id + 'V').textContent = fmtV(s[key]);
        el.oninput = () => {
            s[key] = +el.value; $(id + 'V').textContent = fmtV(s[key]);
            settings.setups[track.id] = { ...s }; saveSettings(settings);
            if (st.race) st.race.player.car.s = applySetup(s);
            summary();
        };
    };
    const summary = () => {
        const sp = applySetup(s);
        $('acResumo').textContent = `Pressão aerodinâmica ${Math.round(sp.clA / 4.4 * 100)}% · arrasto ${Math.round(sp.cdA / 1.3 * 100)}% · ${Math.round(sp.brakeFront * 100)}% do freio na frente`;
    };
    bind('acAsa', 'wing', (v) => String(v));
    bind('acFreio', 'brakeBias', (v) => v + '%');
    bind('acMarchas', 'gearing', (v) => (v > 0 ? '+' : '') + v);
    summary();
}

// ── garagem: personalizar a sua equipe ──
function renderGarage() {
    const t = myTeam(), f = $('garagemForm');
    const T0 = TEAMS_LIST[0];
    $('gNumero').textContent = `${T0.playerNumber} (número da sua equipe; ela foi ${T0.lastRank}ª na temporada passada, com ${T0.lastPoints} pontos)`;
    const set = (k, v) => { settings.team = { ...myTeam(), [k]: v }; saveSettings(settings); rebuildPlayerModel(); };
    f.querySelectorAll('[data-eq]').forEach((el) => {
        const k = el.dataset.eq; el.value = t[k];
        el.oninput = el.onchange = () => set(k, el.type === 'number' ? Math.max(1, Math.min(99, +el.value || 1)) : el.value);
    });
}

// ── telas ──
function showScreen(name) {
    st.screen = name;
    for (const [id, s] of [['menu', 'menu'], ['ajustes', 'ajustes'], ['pausa', 'pause'], ['prep', 'prep'], ['resultado', 'resultado'], ['camp', 'camp'], ['acerto', 'acerto'], ['garagem', 'garagem']]) $(id).classList.toggle('escondido', name !== s);
    $('hud').classList.toggle('escondido', !(name === 'play' || name === 'pause'));
    $('toque').classList.toggle('escondido', !(TOUCH && name === 'play'));
    $('replay').classList.toggle('escondido', name !== 'replay');
    sound.setReplay(name === 'replay');
    // música: menu nas telas do menu; corrida pilotando; a da vitória a partir da linha de chegada até o resultado
    if (name === 'play') music(st.finishedMusic ? 'chegada' : 'corrida');
    else if (name === 'resultado' || name === 'replay') { if (!st.finishedMusic) music('menu'); }
    else if (name !== 'pause' && !((name === 'ajustes' || name === 'acerto') && st.returnTo === 'pause')) { st.finishedMusic = false; music('menu'); }
    if (name === 'pause') drawTele();
    if (name === 'pause') document.querySelector('#pausa [data-acao="reiniciar"]').textContent = st.qsim ? 'Encerrar a classificação' : st.mode === 'corrida' ? 'Recomeçar a corrida' : 'Recomeçar a volta';
    document.body.classList.toggle('jogando', name === 'play');
    if (TOUCH && name === 'play' && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
}
function menuInfo() {
    $('pistaNome').textContent = track.name;
    $('pistaNum').textContent = (TRACK_IDS.indexOf(track.id) + 1) + ' de ' + TRACK_IDS.length;
    $('pistaKm').textContent = (track.length / 1000).toFixed(2).replace('.', ',') + ' km';
    let turns = 0; for (let i = 0; i < track.n; i++) if (track.hasKerb[i] && !track.hasKerb[(i - 1 + track.n) % track.n]) turns++;
    $('pistaCurvas').textContent = String(turns);
    const b = loadBest(vkey());
    $('pistaRecorde').textContent = b ? fmt(b.time) : 'sem tempo';
    loadRanking();
}
function idleCar() {
    if (st.fx) previewAtmosphere();
    // no menu: só o seu carro, parado no grid
    clearAiModels();
    st.race = new Race(track, { mode: 'treino', moto: isMoto(), assists: assistsFromSettings() });
    st.race.placeAt(st.race.player, -30, 0);
    ghostModel.root.visible = false;
}
// ── campeonato ──
let campConfirm = false;
function renderCamp() {
    const season = loadSeason();
    const el = $('campCorpo');
    const tc = (team) => teamColor(team);
    if (!season) {
        const opt = (key, vals) => vals.map(([v, l]) => `<button data-camp="${key}" data-v="${v}" class="${String(settings[key]) === String(v) ? 'ativo' : ''}">${l}</button>`).join('');
        el.innerHTML = `<p class="cinza">Uma temporada nas ${TRACK_IDS.length} pistas: ${TRACK_IDS.map((id) => TRACKS[id].name).join(', ')}. Pontos para os dez primeiros (25, 18, 15, 12, 10, 8, 6, 4, 2, 1) e mais 1 para a volta mais rápida. O grid de cada etapa segue a classificação.</p>
          <div class="grupo"><span class="rotulo">ADVERSÁRIOS</span><div class="tres">${opt('campOpponents', [[5, '5'], [11, '11'], [19, '19']])}</div></div>
          <div class="grupo"><span class="rotulo">VOLTAS POR CORRIDA</span><div class="tres">${opt('campLaps', [[3, '3'], [5, '5'], [10, '10']])}</div></div>
          <div class="grupo"><span class="rotulo">DIFICULDADE</span><div class="tres">${opt('campDifficulty', [['facil', 'Fácil'], ['medio', 'Médio'], ['dificil', 'Difícil']])}</div></div>
          <div class="grupo"><span class="rotulo">LARGADA DE CADA ETAPA</span><div class="dois">${opt('campQuali', [[true, 'Classificação na pista (até 3 voltas)'], [false, 'Grid definido pela tabela']])}</div></div>
          <div class="botoes"><button class="principal" data-campacao="comecar">Começar a temporada</button><button data-campacao="voltar">Voltar</button></div>`;
    } else {
        const ds = driverStandings(season), ts = teamStandings(season), R = season.tracks.length;
        const head = season.done
            ? `<div class="campeao">CAMPEÃO: ${ds[0].driver.name} · ${ds[0].points} pontos${ds[0].short === 'VOC' ? ' · PARABÉNS!' : ''}</div>`
            : `<div class="etapa">Etapa ${season.round + 1} de ${R} · ${TRACKS[season.tracks[season.round]].name}</div><div class="cinza">${season.laps} ${season.laps === 1 ? 'volta' : 'voltas'} · ${DIFFICULTY[season.difficulty].label} · ${season.field.length} carros</div>`;
        const rows = ds.map((r, k) => `<div class="${r.short === 'VOC' ? 'voce' : ''}"><span>${k + 1}</span><span><i style="background:${tc({ paint: driverTeam(r).paint, accent: driverTeam(r).accent })}"></i>${r.driver.name}</span>${Array.from({ length: R }, (_, i) => { const p = r.results[i]; return `<span class="${p <= 3 ? 'r' + p : ''}">${p ? p + 'º' : '·'}</span>`; }).join('')}<b>${r.points}</b></div>`).join('');
        const trows = ts.map((t, k) => `<div><span>${k + 1}</span><span><i style="background:${tc(t.team)}"></i>${t.team.name}</span><b>${t.points}</b></div>`).join('');
        const short = (id) => TRACKS[id].name.replace(/^(Circuito|Autódromo|Oval)( de Rua)?( do| de)? /, '').slice(0, 5);
        el.innerHTML = `${head}
          <div class="colunas">
            <div class="tabela-camp" style="--rounds:${R}"><div><span>#</span><span>PILOTOS</span>${season.tracks.map((id) => `<span>${short(id)}</span>`).join('')}<b>PTS</b></div>${rows}</div>
            <div class="tabela-camp equipes"><div><span>#</span><span>EQUIPES</span><b>PTS</b></div>${trows}</div>
          </div>
          <div class="botoes">${season.done ? '<button class="principal" data-campacao="nova">Nova temporada</button>' : `<button class="principal" data-campacao="correr">Correr a etapa ${season.round + 1}</button>`}
            <button data-campacao="abandonar">${campConfirm ? 'Tem certeza? Clique de novo' : season.done ? 'Apagar temporada' : 'Abandonar a temporada'}</button><button data-campacao="voltar">Voltar ao menu</button></div>`;
    }
    el.querySelectorAll('[data-camp]').forEach((b) => b.onclick = () => { const v = b.dataset.v; settings[b.dataset.camp] = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v; saveSettings(settings); renderCamp(); });
    el.querySelectorAll('[data-campacao]').forEach((b) => b.onclick = () => {
        const a = b.dataset.campacao;
        if (a === 'comecar' || a === 'nova') { saveSeason(Object.assign(newSeason(TRACK_IDS, { opponents: settings.campOpponents, laps: settings.campLaps, difficulty: settings.campDifficulty }), { quali: !!settings.campQuali, moto: isMoto() })); campConfirm = false; renderCamp(); }
        else if (a === 'correr') { const s = loadSeason(); setVehicle(s.moto ? 'moto' : 'carro'); if (s.quali !== false) { startQuali(true); return; } if (track.id !== s.tracks[s.round]) loadTrack(s.tracks[s.round]); st.qualiOrder = null; startSession('corrida', true); }
        else if (a === 'abandonar') { if (campConfirm) { saveSeason(null); campConfirm = false; } else campConfirm = true; renderCamp(); }
        else if (a === 'voltar') { campConfirm = false; if (track.id !== settings.track) { loadTrack(settings.track); } idleCar(); showScreen('menu'); menuInfo(); }
    });
}
function driverTeam(r) { return TEAMS_LIST[r.driver.team]; }

function renderPrep() {
    $('prepPista').textContent = track.name;
    const q = settings.gridMode === 'quali';
    $('prepGridManual').classList.toggle('escondido', q); $('prepGridQuali').classList.toggle('escondido', !q);
    document.querySelector('[data-acao="largar"]').textContent = q ? 'Ir para a classificação' : 'Ir para o grid';
    document.querySelectorAll('[data-opcao]').forEach((g) => {
        const key = g.dataset.opcao;
        g.querySelectorAll('button').forEach((b) => {
            b.classList.toggle('ativo', String(settings[key]) === b.dataset.v);
            b.onclick = () => { settings[key] = /^\d+$/.test(b.dataset.v) ? +b.dataset.v : b.dataset.v; saveSettings(settings); renderPrep(); };
        });
    });
}
// troca de categoria: refaz o seu veículo, o fantasma e a pista (a linha ideal muda)
function setVehicle(v) {
    if ((settings.vehicle || 'carro') === v) return;
    settings.vehicle = v; saveSettings(settings);
    clearAiModels();
    scene.remove(ghostModel.root);
    ghostModel = createModel({ ghost: true, number: TEAMS_LIST[0].playerNumber });
    ghostModel.root.visible = false;
    rebuildPlayerModel();
    loadTrack(track.id); idleCar(); menuInfo();
}
function renderVehicle() {
    document.querySelectorAll('[data-veiculo]').forEach((b) => {
        b.classList.toggle('ativo', (settings.vehicle || 'carro') === b.dataset.veiculo);
        b.onclick = () => { setVehicle(b.dataset.veiculo); renderVehicle(); };
    });
    // menus que citam o carro
    for (const el of document.querySelectorAll('[data-acao="garagem"] small, [data-acao="acerto"] b, [data-acao="acerto"] small, button[data-acao="acerto"], [data-camera="atras"], [data-mix="carros"]')) {
        const alvo = el.matches('[data-mix]') ? el.parentElement.querySelector('span') : el;
        if (!alvo || alvo.children.length) continue;
        alvo.dataset.carro = alvo.dataset.carro || alvo.textContent;
        alvo.textContent = isMoto() ? paraMoto(alvo.dataset.carro).replace('Asa, freio', 'Freio') : alvo.dataset.carro;
    }
}
function renderClima() {
    document.querySelectorAll('[data-clima]').forEach((g) => g.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('ativo', settings[g.dataset.clima] === b.dataset.v);
        b.onclick = () => { settings[g.dataset.clima] = b.dataset.v; saveSettings(settings); renderClima(); previewAtmosphere(); };
    }));
}
document.querySelectorAll('[data-pista]').forEach((b) => b.addEventListener('click', () => {
    const k = (TRACK_IDS.indexOf(track.id) + +b.dataset.pista + TRACK_IDS.length) % TRACK_IDS.length;
    settings.track = TRACK_IDS[k]; saveSettings(settings);
    loadTrack(settings.track); idleCar(); menuInfo();
}));
document.querySelectorAll('[data-acao]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.acao;
    sound.start();
    if (a === 'treino' || a === 'relogio') startSession(a);
    else if (a === 'corrida') { renderPrep(); showScreen('prep'); }
    else if (a === 'campeonato') { campConfirm = false; renderCamp(); showScreen('camp'); }
    else if (a === 'camp-continuar') { idleCar(); renderCamp(); showScreen('camp'); }
    else if (a === 'largar' || a === 'correr-de-novo') { if (settings.gridMode === 'quali') startQuali(false); else { st.qualiOrder = null; startSession('corrida'); } }
    else if (a === 'voltar-menu') showScreen('menu');
    else if (a === 'ajustes') { st.returnTo = st.screen === 'pause' ? 'pause' : 'menu'; renderSettings(); showScreen('ajustes'); }
    else if (a === 'voltar') { saveSettings(settings); if (st.race) Object.assign(st.race.player.car.assists, assistsFromSettings()); world.racingLine.visible = !!settings.line; showScreen(st.returnTo); if (st.returnTo === 'menu') menuInfo(); }
    else if (a === 'continuar') showScreen('play');
    else if (a === 'reiniciar' && st.qsim) { finishQuali(); showScreen('play'); }
    else if (a === 'reiniciar') startSession(st.mode, !!st.champ, !!st.champ);
    else if (a === 'quali-largar') startSession('corrida', !!(st.qctx && st.qctx.champ), true);
    else if (a === 'sair') { st.qsim = null; radio.stop(); idleCar(); showScreen('menu'); menuInfo(); }
    else if (a === 'ver-replay') startReplay();
    else if (a === 'garagem') { renderGarage(); showScreen('garagem'); }
    else if (a === 'garagem-padrao') { settings.team = null; saveSettings(settings); rebuildPlayerModel(); renderGarage(); }
    else if (a === 'garagem-ok') { showScreen('menu'); menuInfo(); }
    else if (a === 'acerto') { st.returnTo = st.screen === 'pause' ? 'pause' : 'menu'; renderSetup(); showScreen('acerto'); }
    else if (a === 'acerto-padrao') { delete settings.setups[track.id]; saveSettings(settings); if (st.race) st.race.player.car.s = applySetup(SETUP_DEFAULT); renderSetup(); }
    else if (a === 'acerto-ok') showScreen(st.returnTo);
    else if (a === 'perfil') renderProfile();
}));

// ── perfil do jogador: estatísticas guardadas na conta ──
function renderProfile() {
    const box = $('perfilConteudo'), H = window.HR, u = H && H.user;
    const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    if (!u) {
        box.innerHTML = `<h2>Sem conta</h2><p class="cinza">O jogo está aberto sem conta (teste no próprio computador, sem o PHP). Nada é guardado no servidor.</p><div class="perfil-botoes"><button data-perfil="fechar">Fechar</button></div>`;
    } else {
        const s = u.stats || {}, desde = u.created_at ? new Date(u.created_at * 1000).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : '';
        const recs = TRACK_IDS.map((id) => {
            const b = loadBest(vkey(id)), bt = (s.by_track || {})[id] || {};
            return `<tr><td>${esc(TRACKS[id].name)}</td><td>${b ? fmt(b.time) : '–'}</td><td>${bt.races || 0}</td><td>${bt.wins || 0}</td><td>${bt.best_finish ? bt.best_finish + 'º' : '–'}</td></tr>`;
        }).join('');
        box.innerHTML = `<div class="linha"><h2>${esc(u.name)}</h2><span class="cinza">${esc(u.email)}${u.via === 'google' ? ' · Google' : ''}</span></div>
          ${desde ? `<span class="cinza" style="font-size:13px;margin-top:-6px">Piloto desde ${esc(desde)}</span>` : ''}
          <div class="perfil-kpis">
            <div><b>${s.races || 0}</b>corridas</div><div><b>${s.wins || 0}</b>vitórias</div><div><b>${s.podiums || 0}</b>pódios</div><div><b>${s.titles || 0}</b>títulos</div>
            <div><b>${s.poles || 0}</b>poles</div><div><b>${s.fastest_laps || 0}</b>voltas mais rápidas</div><div><b>${s.points || 0}</b>pontos no campeonato</div><div><b>${Math.round(s.km || 0).toLocaleString('pt-BR')}</b>km em corrida</div>
          </div>
          <span class="rotulo">POR PISTA</span>
          <table class="perfil-tabela"><thead><tr><th>PISTA</th><th>RECORDE</th><th>CORRIDAS</th><th>VITÓRIAS</th><th>MELHOR</th></tr></thead><tbody>${recs}</tbody></table>
          <p class="cinza" style="margin:0;font-size:12.5px">Ajustes, equipe, acertos, campeonato em andamento e recordes com o carro fantasma ficam guardados na conta: entre de qualquer aparelho e continue de onde parou.</p>
          <div class="perfil-botoes"><button class="sair" data-perfil="sair">Sair da conta</button><button data-perfil="fechar">Fechar</button></div>`;
    }
    box.querySelectorAll('[data-perfil]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.perfil === 'fechar') $('perfil').classList.add('escondido');
        else if (b.dataset.perfil === 'sair') { b.disabled = true; b.textContent = 'Saindo…'; window.HR.logout(); }
    }));
    $('perfil').classList.remove('escondido');
}
// nome no menu
if (window.HR && window.HR.user) $('perfilNomeMenu').textContent = window.HR.user.name.split(/\s+/)[0];

const ASSISTS = [
    ['abs', 'Freio ABS', 'As rodas não travam numa freada forte'],
    ['tc', 'Controle de tração', 'As rodas de trás não patinam ao acelerar'],
    ['line', 'Linha ideal na pista', 'Verde para acelerar, vermelha para frear'],
    ['autoGear', 'Câmbio automático', 'Desligado: E e Q (ou A e X no controle) trocam a marcha'],
    ['steerHelp', 'Direção suavizada', 'O volante vira menos em alta (bom no teclado)'],
    ['spinHelp', 'Ajuda contra rodopio', 'O carro volta para a direção da pista quando começa a rodar'],
    ['autoDrs', 'Asa móvel automática', 'Abre sozinha na zona quando permitido e fecha ao frear'],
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
    document.querySelectorAll('[data-visual]').forEach((b) => {
        b.classList.toggle('ativo', settings.carStyle === b.dataset.visual);
        if (b.dataset.visual === 'moderno') b.textContent = isMoto() ? 'Moderna' : 'Fórmula moderna';
        if (b.dataset.visual === 'anguloso') b.textContent = isMoto() ? 'Angulosa' : 'Moderna angulosa';
        b.onclick = () => { if (settings.carStyle === b.dataset.visual) return; settings.carStyle = b.dataset.visual; saveSettings(settings); rebuildPlayerModel(); renderSettings(); };
    });
    document.querySelectorAll('[data-halo]').forEach((b) => {
        b.classList.toggle('ativo', settings.halo === b.dataset.halo);
        b.onclick = () => { settings.halo = b.dataset.halo; saveSettings(settings); renderSettings(); };
    });
    document.querySelectorAll('[data-qualidade]').forEach((b) => {
        b.classList.toggle('ativo', Math.abs(settings.quality - +b.dataset.qualidade) < 0.01);
        b.onclick = () => { settings.quality = +b.dataset.qualidade; saveSettings(settings); applyQuality(); renderSettings(); };
    });
    const nm = $('optNome'); nm.value = settings.playerName || '';
    nm.onchange = () => { settings.playerName = nm.value.trim().slice(0, 16); saveSettings(settings); };
    const aq = $('optAuto'); aq.checked = !!settings.autoQuality;
    aq.onchange = () => { settings.autoQuality = aq.checked; resScale = 1; applyQuality(); saveSettings(settings); };
    const mi = $('optEspelhos'); mi.checked = !!settings.mirrors;
    mi.onchange = () => { settings.mirrors = mi.checked; saveSettings(settings); };
    const sh = $('optSombras'); sh.checked = !!settings.shadows;
    sh.onchange = () => { settings.shadows = sh.checked; renderer.shadowMap.enabled = sh.checked; world.sun.castShadow = sh.checked; scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); saveSettings(settings); };
    document.querySelectorAll('[data-mix]').forEach((el) => {
        el.value = settings.mix[el.dataset.mix] ?? 0.8;
        el.oninput = () => { settings.mix[el.dataset.mix] = +el.value; sound.setMix(settings.mix); saveSettings(settings); };
    });
    // quando tocar música: só na corrida, corrida e chegada, sempre ou nunca
    const MQ = { corrida: { menu: false, corrida: true, chegada: false }, 'corrida-chegada': { menu: false, corrida: true, chegada: true }, sempre: { menu: true, corrida: true, chegada: true }, nunca: { menu: false, corrida: false, chegada: false } };
    const mq = $('optMusicaQuando'), m0 = settings.musicOn;
    mq.value = Object.keys(MQ).find((k) => ['menu', 'corrida', 'chegada'].every((s) => MQ[k][s] === (m0[s] !== false))) || 'corrida';
    mq.onchange = () => {
        settings.musicOn = { ...MQ[mq.value] }; saveSettings(settings);
        // aplica já na música da tela atual (aqui nos ajustes: menu, ou corrida se veio da pausa)
        const cur = st.returnTo === 'pause' ? (st.finishedMusic ? 'chegada' : 'corrida') : 'menu';
        music(cur);
    };
    document.querySelectorAll('[data-teste]').forEach((b) => { b.onclick = (ev) => { ev.preventDefault(); previewSound(b.dataset.teste); }; });
    const vol = $('optVolume'); vol.value = settings.volume;
    vol.oninput = () => { settings.volume = +vol.value; sound.setVolume(settings.volume); saveSettings(settings); };
    // volante
    const w = settings.wheel;
    $('volStatus').textContent = w ? 'Calibrado: ' + w.id.replace(/\(.*?\)/g, '').trim().slice(0, 34) : 'Nenhum volante calibrado';
    const giro = $('volGiro'); giro.value = settings.wheelRotation; $('volGiroTxt').textContent = settings.wheelRotation + '°';
    giro.oninput = () => { settings.wheelRotation = +giro.value; $('volGiroTxt').textContent = giro.value + '°'; saveSettings(settings); };
    $('volCalibrar').onclick = async () => {
        const ctl = new AbortController(); $('volCancelar').onclick = () => ctl.abort();
        $('volCalib').classList.remove('escondido'); $('volCalibrar').disabled = true;
        const res = await calibrateWheel((txt, k, n) => { $('volPasso').textContent = txt; $('volBarra').style.width = (k / n * 100) + '%'; }, ctl.signal);
        $('volCalib').classList.add('escondido'); $('volCalibrar').disabled = false;
        if (res) { settings.wheel = res; saveSettings(settings); toast('Volante calibrado'); }
        renderSettings();
    };
    const ra = $('optRadio'); ra.checked = !!settings.radio;
    ra.onchange = () => { settings.radio = ra.checked; saveSettings(settings); if (!ra.checked) radio.stop(); };
    const vz = $('optVoz'); vz.checked = settings.radioVoice !== false; vz.disabled = !radio.hasVoice;
    vz.onchange = () => { settings.radioVoice = vz.checked; saveSettings(settings); };
    const vib = $('optVibrar'); vib.checked = !!settings.vibration;
    vib.onchange = () => { settings.vibration = vib.checked; saveSettings(settings); if (vib.checked) input.rumble(0.6, 0.6, 150); };
    document.querySelectorAll('[data-toque-dir]').forEach((b) => {
        b.classList.toggle('ativo', settings.touchSteer === b.dataset.toqueDir);
        b.onclick = async () => {
            // no iPhone, o sensor de inclinação precisa de permissão
            if (b.dataset.toqueDir === 'inclinar' && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
                try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
            }
            settings.touchSteer = b.dataset.toqueDir; saveSettings(settings); renderSettings();
        };
    });
    $('tabelaControles').innerHTML = [['COMANDO', 'TECLADO', 'CONTROLE'], ['Acelerar', '↑ ou W', 'Gatilho direito'], ['Frear', '↓ ou S', 'Gatilho esquerdo'], ['Virar', '← → ou A D', 'Alavanca esquerda'],
        ['Marcha + / −', 'E / Q', 'A / X'], ['Ré', 'Parado: segure ↓ (ou Q no manual)', 'Parado: segure o freio'], ['Asa móvel (na zona)', 'Espaço', 'B'], ['Câmera', 'C', 'Y'], ['Voltar à pista', 'R', 'Select'], ['Pedir box / trocar pneu', 'B / N', 'Cruz ↑ / ↓'], ['Pausa', 'Esc', 'Start']]
        .map((r) => '<div>' + r.map((c) => `<span>${c}</span>`).join('') + '</div>').join('');
}

// ajuda: freio automático antes das curvas
function autoBrake(cmd, e) {
    if (!settings.autoBrake || AUTO) return cmd;
    const v = e.car.speed, target = Math.min(...[0, 10, 20, 30].map((k) => track.refSpeed[(e.idx + Math.round(v * 0.1) + k) % track.n])) * 1.04;
    if (v > target) return { ...cmd, brake: Math.max(cmd.brake, Math.min(1, (v - target) * 0.25)), throttle: Math.min(cmd.throttle, 0.2) };
    return cmd;
}

// ── classificação (campeonato ou corrida avulsa) ──
function startQuali(champ) {
    let field, difficulty, label;
    if (champ) {
        const s = loadSeason();
        if (track.id !== s.tracks[s.round]) loadTrack(s.tracks[s.round]);
        field = s.field; difficulty = s.difficulty; label = 'Etapa ' + (s.round + 1) + ' de ' + s.tracks.length + ' · ';
    } else {
        // os mesmos adversários que a corrida vai ter
        const n = Math.max(0, Math.min(19, settings.opponents ?? 11));
        field = ['VOC', ...DRIVERS.slice().sort((a, b) => b.skill - a.skill).slice(0, n).map((d) => d.short)];
        difficulty = settings.difficulty; label = 'Corrida · ';
    }
    // parte do grid fica na pista junto com você (tráfego de verdade); os outros fazem as voltas em outro momento (simulados)
    const others = field.filter((x) => x !== 'VOC'), nT = Math.max(2, Math.min(5, Math.round(others.length * 0.3)));
    const traffic = others.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(nT, others.length));
    st.qctx = { champ, field, label, traffic, pending: true };
    st.qualiOrder = null;
    startSession('relogio', champ);
    st.qsim = new QualiSim(track, others.filter((x) => !traffic.includes(x)), difficulty, st.weather, isMoto());
    st.qBest = null; st.qLaps = 0; st.qFinishing = false;
    st.eng.c.quali = true;
    st.eng.c.qualiPos = () => {
        const ts = [...Object.values(st.qsim ? st.qsim.times : {}), ...(st.race ? st.race.entities.filter((e) => e.traffic).map((e) => e.bestLap) : [])].filter((x) => x != null);
        return { pos: 1 + ts.filter((x) => x < st.qBest).length, total: field.length };
    };
    $('hModo').textContent = 'Classificação' + (st.weather === 'chuva' ? ' · chuva' : '');
    toast('Classificação: até 3 voltas lançadas, vale a melhor', 4);
}
function finishQuali() { if (st.qsim && !st.qFinishing) { st.qFinishing = true; } }
function showQualiResults() {
    const q = st.qctx, sim = st.qsim;
    // quem estava na pista com você: vale a melhor volta da sessão; quem não fez volta válida, simula agora
    const onTrack = {}; for (const e of st.race.entities) if (e.traffic) onTrack[e.driver.short] = e.bestLap;
    const missing = Object.keys(onTrack).filter((sh) => onTrack[sh] == null);
    if (missing.length) { const extra = new QualiSim(track, missing, sim.difficulty, st.weather, isMoto()); let n = 0; while (!extra.run(20000) && n++ < 200); Object.assign(onTrack, extra.times); }
    const rows = q.field.map((sh) => ({ sh, d: driverByShort(sh), t: sh === 'VOC' ? st.qBest : sh in onTrack ? onTrack[sh] : sim.times[sh] }));
    rows.sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9));
    st.qualiOrder = rows.map((r) => r.sh);
    const pos = st.qualiOrder.indexOf('VOC') + 1, best = rows[0].t;
    $('resTitulo').textContent = 'CLASSIFICAÇÃO · ' + (pos === 1 ? 'POLE POSITION!' : pos + 'º NO GRID');
    $('resSub').textContent = q.label + track.name + (st.weather === 'chuva' ? ' · chuva' : '');
    $('resTabela').classList.remove('com-pontos');
    $('resTabela').innerHTML = '<div><span>POS</span><span>PILOTO</span><span>EQUIPE</span><span>TEMPO</span><span>DIFERENÇA</span></div>' + rows.map((r, k) =>
        `<div class="${r.sh === 'VOC' ? 'voce' : ''}"><span>${k + 1}º</span><span><i style="background:${teamColor(TEAMS_LIST[r.d.team])}"></i>${r.d.name}</span><span class="cinza">${TEAMS_LIST[r.d.team].name}</span><span>${r.t != null ? fmt(r.t) : 'sem tempo'}</span><span>${k && r.t != null ? fmt(r.t - best, true) : ''}</span></div>`).join('');
    for (const [id, on] of [['resBotoes', false], ['resBotoesCamp', false], ['resBotoesQuali', true]]) $(id).classList.toggle('escondido', !on);
    st.qsim = null;
    showScreen('resultado');
}

// ── replay ──
const rp = { t: 0, speed: 1, playing: true, cam: 'tv', focus: 0, camIdx: -1, camHold: 0, from: 'resultado', drag: false };
const RP_SPEEDS = [0.25, 0.5, 1, 2, 4], RP_CAMS = { tv: 'TV', perseguicao: 'ATRÁS', bordo: 'A BORDO' };
function startReplay() {
    if (!st.rec || st.rec.frames.length < 2) return;
    rp.from = st.screen; rp.t = 0; rp.playing = true; rp.speed = 1; rp.cam = 'tv'; rp.camIdx = -1;
    rp.focus = st.race.entities.indexOf(st.race.player);
    ghostModel.root.visible = false;
    playerModel.setMirrorTexture(null);
    showScreen('replay'); rpUi();
}
function rpUi() {
    const e = st.race.entities[rp.focus];
    $('rpCarro').innerHTML = `<span><i style="background:${teamColor(e.team)}"></i>${e.driver.name} · ${e.team.name}</span>`;
    $('rpPlay').textContent = rp.playing ? 'II' : '▶';
    $('rpVel').textContent = String(rp.speed).replace('.', ',') + '×';
    $('rpCam').textContent = RP_CAMS[rp.cam];
}
document.querySelectorAll('[data-rp]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.rp, n = st.race.entities.length;
    if (a === 'play') rp.playing = !rp.playing;
    else if (a === 'voltar') rp.t = Math.max(0, rp.t - 10);
    else if (a === 'avancar') rp.t = Math.min(st.rec.duration, rp.t + 10);
    else if (a === 'vel') rp.speed = RP_SPEEDS[(RP_SPEEDS.indexOf(rp.speed) + 1) % RP_SPEEDS.length];
    else if (a === 'cam') { const ks = Object.keys(RP_CAMS); rp.cam = ks[(ks.indexOf(rp.cam) + 1) % ks.length]; rp.camIdx = -1; }
    else if (a === 'ant' || a === 'prox') { rp.focus = (rp.focus + (a === 'prox' ? 1 : -1) + n) % n; rp.camIdx = -1; }
    else if (a === 'sair') { showScreen(rp.from === 'replay' ? 'resultado' : rp.from); return; }
    rpUi();
}));
$('rpLinha').addEventListener('input', (e) => { rp.t = +e.target.value / 1000 * st.rec.duration; rp.drag = true; });
$('rpLinha').addEventListener('change', () => { rp.drag = false; });
function replayFrame(dt) {
    const rec = st.rec, race = st.race;
    if (input.hit('pause')) { showScreen(rp.from); return; }
    if (rp.playing && !rp.drag) rp.t = Math.min(rec.duration, rp.t + dt * rp.speed);
    if (rp.t >= rec.duration) { rp.playing = false; rpUi(); }
    race.entities.forEach((e, i) => {
        const s = rec.at(i, rp.t);
        const rn = track.nearest(s.x, s.z, s.idx), rt = onTrack(rn.i, rn.lat, s.yaw);
        e.model.sync({ ...e.car, x: s.x, z: s.z, yaw: s.yaw, roll: rt.roll, vx: s.kmh / 3.6, steerAngle: s.steerAngle, gLat: 0, gLon: 0, replay: true, fall: null, curva: forcaCurva(rn.i, s.kmh / 3.6) }, rt.y, rp.playing ? dt * rp.speed : 0);
        if (e.model.setLow) e.model.setLow(false);
        // danos e pneus como estavam naquele instante da corrida
        if (e.model.setDamage) { e.model.setDamage(s.dmg); e.model.setCompound(s.compound); }
        // acidente grave: antes do instante do acidente o carro está inteiro; depois, capota, perde rodas e some
        // quando o resgate termina (uns 25 s depois)
        const m = e.model; m.root.rotation.x = 0; m.root.visible = true;
        if (m.wheels && !m.lowOn) m.wheels.forEach((w) => { w.pivot.visible = !w.off; });
        if (e.crash && e.crashRecT != null && rp.t >= e.crashRecT) { const tc = rp.t - e.crashRecT; if (tc > 25) m.root.visible = false; else crashVisual(e, m, tc); }
    });
    const f = rec.at(rp.focus, rp.t), fy = track.heightAt(f.idx, track.nearest(f.x, f.z, f.idx).lat);
    const focusModel = race.entities[rp.focus].model;
    playerModel.helmet.visible = !(rp.cam === 'bordo' && focusModel === playerModel);
    for (const e of race.entities) e.model.setHaloView && e.model.setHaloView(rp.cam === 'bordo' && e.model === focusModel ? settings.halo : null);
    if (rp.cam === 'tv') {
        // câmera de TV mais próxima, com um tempo mínimo em cada uma para não ficar trocando
        let best = 0, bd = 1e12;
        st.tvCams.forEach((c, k) => { const d = (c.x - f.x) ** 2 + (c.z - f.z) ** 2; if (d < bd) { bd = d; best = k; } });
        rp.camHold -= dt;
        if (rp.camIdx < 0 || (best !== rp.camIdx && rp.camHold <= 0)) { rp.camIdx = best; rp.camHold = 1.2; }
        const c = st.tvCams[rp.camIdx], dist = Math.hypot(c.x - f.x, c.z - f.z, c.y - fy);
        camera.position.set(c.x, c.y, c.z);
        camera.lookAt(f.x, fy + 0.6, f.z);
        camera.fov = Math.max(6, Math.min(55, 2 * Math.atan(9 / Math.max(1, dist)) * 180 / Math.PI));
    } else if (rp.cam === 'perseguicao') {
        const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
        camera.position.set(f.x - fx * 6.6, fy + 2.15, f.z - fz * 6.6);
        camera.lookAt(f.x + fx * 3.5, fy + 0.85, f.z + fz * 3.5);
        camera.fov = 62;
    } else {
        focusModel.body.updateMatrixWorld(true);
        tmpA.set(0, focusModel.moto ? focusModel.eyeY : 1.12, focusModel.moto ? focusModel.eyeZ : 0.35); focusModel.body.localToWorld(tmpA);
        tmpB.set(0, 0.8, 14); focusModel.body.localToWorld(tmpB);
        camera.position.copy(tmpA); camera.lookAt(tmpB); camera.fov = 70;
    }
    camera.updateProjectionMatrix();
    world.sun.position.set(f.x + world.sunOffset.x, fy + world.sunOffset.y, f.z + world.sunOffset.z); world.sun.target.position.set(f.x, fy, f.z);
    st.fx.rainUpdate(dt, camera.position);
    // fiscal da chegada no replay: verde no começo, quadriculada a partir do mesmo instante da corrida
    if (st.marshals) st.marshals.update(rp.playing ? dt * rp.speed : 0, null, null, { 0: st.chkRecT != null && rp.t >= st.chkRecT ? 'quadriculada' : rp.t < 6 ? 'verde' : null });
    if (!rp.drag) $('rpLinha').value = String(Math.round(rp.t / Math.max(0.01, rec.duration) * 1000));
    setText($('rpTempo'), fmt(rp.t).replace(/,\d+$/, '') + ' / ' + fmt(rec.duration).replace(/,\d+$/, ''));
    sound.update({ moto: isMoto(), rpm: f.rpm, speed: f.kmh / 3.6, kmh: f.kmh, gear: 5, tires: [], drs: false }, rp.playing ? 0.3 : 0, !rp.playing);
    renderer.render(scene, camera);
}

// ── decisão dos comissários ──
function stewardsDecision(ev) {
    const e = ev.entity, o = ev.other;
    if (ev.verdict === 'nada') { toast('COMISSÁRIOS · incidente de corrida, sem punição', 4); return; }
    if (ev.verdict === 'tempo') { toast('COMISSÁRIOS · ' + e.driver.name + ': +' + ev.secs + ' s por ' + (ev.intentional ? 'manobra intencional contra ' : 'causar colisão com ') + o.driver.name, 5); return; }
    toast('BANDEIRA PRETA · ' + e.driver.name + ' desclassificado por ' + (ev.repeated ? 'causar colisões seguidas' : 'jogar o carro de propósito em ' + o.driver.name), 6);
    if (e.isPlayer) {
        const box = $('acidente');
        box.querySelector('.rotulo').textContent = 'BANDEIRA PRETA';
        box.querySelector('h2').textContent = 'Você foi desclassificado';
        const ps = box.querySelectorAll('p');
        ps[0].innerHTML = ev.repeated ? 'Os comissários analisaram as imagens: você causou colisões <b>seguidas</b> nesta corrida. Por direção perigosa, você está fora da prova.'
            : 'Os comissários analisaram as imagens e concluíram que a batida com <b>' + o.driver.name + '</b> foi <b>intencional</b>. Por direção perigosa, você está fora da prova.';
        ps[1].textContent = 'A corrida continua sem você. Em instantes aparece o resultado final.';
        box.classList.remove('escondido'); setTimeout(() => box.classList.add('escondido'), 9000);
        st.resultsT = 9;
    }
}

// ── roda que se solta: sai rolando e quicando ──
const looseWheels = [];
function looseWheel(ev) {
    const e = ev.entity, c = e.car, w = ev.wheel, [fx, fz] = c.forward(), [lx, lz] = c.left();
    const side = w % 2 === 0 ? 1 : -1, lon = w < 2 ? SPEC.a : -SPEC.b;
    const geo = new THREE.CylinderGeometry(SPEC.wheelR, SPEC.wheelR, 0.38, 18); geo.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.85 }));
    mesh.castShadow = true;
    mesh.position.set(c.x + fx * lon + lx * side * 0.8, track.y[e.idx] + SPEC.wheelR, c.z + fz * lon + lz * side * 0.8);
    mesh.rotation.y = c.yaw; scene.add(mesh);
    const [wx, wz] = c.worldVel();
    looseWheels.push({ mesh, vx: wx * 0.9 + lx * side * 6, vy: 4, vz: wz * 0.9 + lz * side * 6, spin: c.speed / SPEC.wheelR, t: 0 });
    for (let k = 0; k < 20; k++) st.fx.emit(mesh.position.x, mesh.position.y, mesh.position.z, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6, 1, 0.75, 0.3, 1, 0.06, 0.5, 0);
    if (e.isPlayer) { toast('PERDEMOS A RODA! · o carro está muito instável, vá para os boxes (B)', 5); input.rumble(1, 1, 500); }
    else toast(e.driver.name + ' perdeu uma roda!', 4);
}
function updateLooseWheels(dt) {
    for (let k = looseWheels.length - 1; k >= 0; k--) {
        const w = looseWheels[k]; w.t += dt;
        w.vy -= 9.8 * dt; w.mesh.position.x += w.vx * dt; w.mesh.position.y += w.vy * dt; w.mesh.position.z += w.vz * dt;
        if (w.mesh.position.y < SPEC.wheelR) { w.mesh.position.y = SPEC.wheelR; w.vy = Math.abs(w.vy) * 0.45; w.vx *= 0.9; w.vz *= 0.9; }
        w.mesh.rotateX(w.spin * dt); w.spin *= 0.995;
        if (w.t > 7) { scene.remove(w.mesh); looseWheels.splice(k, 1); }
    }
}

// ── acidente grave: destroços, fumaça, resgate e aviso ao piloto ──
function crashEvent(ev) {
    const e = ev.entity, c = e.car, y = track.y[e.idx], col = new THREE.Color(e.team.paint);
    const near = (c.x - camera.position.x) ** 2 + (c.z - camera.position.z) ** 2 < 260 * 260;
    if (near) {
        // chuva de pedaços de carbono, da pintura e faíscas
        for (let k = 0; k < 90; k++) {
            const paintBit = k % 3 === 0, spark = k % 5 === 0, a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 12;
            st.fx.emit(c.x, y + 0.5, c.z, Math.cos(a) * sp, 2 + Math.random() * 7, Math.sin(a) * sp,
                spark ? 1 : paintBit ? col.r : 0.09, spark ? 0.75 : paintBit ? col.g : 0.1, spark ? 0.3 : paintBit ? col.b : 0.11, 1, spark ? 0.06 : 0.1 + Math.random() * 0.18, spark ? 0.6 : 2.2, 0);
        }
        for (let k = 0; k < 12; k++) st.fx.emit(c.x + (Math.random() - 0.5) * 2, y + 0.6, c.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.35, 0.35, 0.36, 0.4, 1.0, 2.4, 1.6);
        input.rumble(1, 1, 700);
    }
    sound.beep(220, 0.5);
    st.rescue.start(e, () => { if (e.model) e.model.root.visible = false; });
    if (st.rec) e.crashRecT = st.rec.duration;   // instante do acidente no replay
    if (e.isPlayer) {
        const box = $('acidente');
        box.querySelector('.rotulo').textContent = 'BANDEIRA VERMELHA PARA VOCÊ'; box.querySelector('h2').textContent = 'Sua corrida acabou';
        const ps = box.querySelectorAll('p');
        ps[0].innerHTML = c.moto ? 'Você sofreu uma <b>queda grave</b> e a moto ficou destruída. A equipe de resgate chegou em seguida e levou você, com <b>lesões no corpo</b>, ao centro médico do circuito para exames.' : 'O carro sofreu <b>dano irrecuperável</b> no acidente. A equipe de resgate chegou em seguida: você foi retirado do carro com <b>lesões no corpo</b> e levado ao centro médico do circuito para exames.';
        ps[1].textContent = 'A corrida continua sem você. Em instantes aparece o resultado final, com o seu abandono.';
        // primeiro o piloto vê a batida; depois o aviso
        setTimeout(() => { if (st.race && st.race.player === e) $('acidente').classList.remove('escondido'); }, 2500);
        setTimeout(() => $('acidente').classList.add('escondido'), 11000);
        st.resultsT = 10;   // depois do aviso, o resto da corrida é simulado e aparece o resultado
    } else toast('BANDEIRA AMARELA · acidente forte com ' + e.driver.name + ', resgate na pista', 5);
}
// carro destruído: capota ou rodopia no ar, perde rodas e fica soltando fumaça até o resgate
function crashVisual(e, model, tAt) {
    const cr = e.crash; if (!cr || !st.race) return;
    const t = tAt ?? st.race.time - e.outT, root = model.root;
    if (model.moto) {
        model.setDown(cr.rollDir || 1, true);
        if (root.visible && Math.random() < (t < 1 ? 0.3 : 0.05)) st.fx.emit(e.car.x, track.y[e.idx] + 0.4, e.car.z, (Math.random() - 0.5) * 0.6, 1.4 + Math.random(), (Math.random() - 0.5) * 0.6, 0.32, 0.32, 0.34, 0.22, 0.5, 2.4, 1.2);
        return;
    }
    if (cr.flip) {
        const u = Math.min(1, t / 1.5);
        root.position.y += 2.6 * cr.sev * Math.sin(Math.PI * u);           // voa e cai
        root.rotation.z += cr.rollDir * Math.PI * (u < 1 ? u * u * (3 - 2 * u) : 1);   // termina de cabeça para baixo
        root.rotation.x = -0.5 * cr.sev * Math.sin(Math.PI * u);
    } else {
        const k = Math.exp(-t * 1.5);
        root.position.y += 0.6 * cr.sev * Math.abs(Math.sin(t * 7)) * k;     // quica
        root.rotation.z += cr.rollDir * 0.45 * Math.sin(t * 6) * k;
    }
    if (model.wheels && !model.lowOn) cr.lostWheels.forEach((i) => { model.wheels[i].pivot.visible = false; });
    // fumaça fina subindo do carro (densa só no primeiro segundo)
    if (root.visible && Math.random() < (t < 1 ? 0.3 : 0.06)) {
        const c = e.car;
        st.fx.emit(c.x, track.y[e.idx] + 0.6, c.z, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, 0.32, 0.32, 0.34, 0.22, 0.6, 2.8, 1.2);
    }
}

// carro parado na vaga: sobe no macaco e as rodas saem e voltam no meio da parada
function pitVisual(e, model) {
    const pt = e.pit, stopped = pt && pt.phase === 'parado';
    const u = stopped ? pt.t / pt.stopT : 0;
    const off = stopped && u > 0.2 && u < 0.62;
    if (!model.wheels) return;
    model.root.position.y += stopped ? 0.05 : 0;
    if (!model.lowOn) model.wheels.forEach((w) => { w.pivot.visible = !off && !w.off; });
}

// altura e inclinação do carro sobre a pista (curvas inclinadas)
function onTrack(idx, lat, yaw) {
    const b = track.bank[idx] || 0;
    return { y: track.heightAt(idx, lat), roll: b * Math.cos(yaw - track.heading[idx]) };
}

// força que a curva da pista pede ali (m/s²): a moto só deita para não ser jogada para fora
function forcaCurva(idx, v) {
    let c = 0;
    for (let k = -8; k <= 20; k++) c = Math.max(c, Math.abs(track.curv[(idx + k + track.n) % track.n]));
    return v * v * c;
}

// ── loop ──
let last = performance.now();
function lerpEntity(e, a) {
    const c = e.car, pv = e.prev || { x: c.x, z: c.z, yaw: c.yaw };
    let dy = c.yaw - pv.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    return { x: pv.x + (c.x - pv.x) * a, z: pv.z + (c.z - pv.z) * a, yaw: pv.yaw + dy * a };
}
function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const cmd = input.poll(dt);
    // controle ou volante: um botão também tenta ligar o som; e avisa se continuar mudo
    if (!sound.running) {
        if (input.source === 'controle' || input.source === 'volante') sound.start();
        if (st.screen === 'play' && settings.volume > 0 && (st.muteWarnT = (st.muteWarnT || 0) + dt) > 3 && !st.muteWarned) {
            st.muteWarned = true; toast(TOUCH ? 'Sem som? Toque na tela para ativar' : 'Sem som? Clique na tela ou aperte uma tecla para ativar', 4);
        }
    }
    if (st.screen === 'replay') { replayFrame(dt); return; }
    const race = st.race, p = race.player;
    if (st.screen === 'play') {
        st.lastCmd = cmd;
        if (cmd.pause) showScreen('pause');
        if (cmd.camera) { st.cam = st.cam === 'cockpit' ? 'atras' : 'cockpit'; sound.click(); }
        if (cmd.reset && race.phase === 'running' && !p.pit && !p.car.fall) { race.recover(p); toast('De volta à pista'); }
        // boxes: B pede/cancela a parada; N escolhe o pneu
        if (cmd.box && race.moto && race.mode !== 'corrida') toast('Boxes só na corrida');
        else if (cmd.box && race.phase === 'running' && !p.pit && !p.finished) {
            p.boxReq = !p.boxReq;
            if (p.boxReq && !p.nextCompound) p.nextCompound = race.suggestCompound(p);
            if (st.eng) st.eng.boxRequest(p.boxReq, p.nextCompound);
            toast(p.boxReq ? 'BOX nesta volta · pneu ' + COMPOUNDS[p.nextCompound].name.toUpperCase() + (TOUCH ? '' : ' (N troca o pneu)') : 'Parada cancelada');
            sound.click();
        }
        if (cmd.tyre && p.boxReq) {
            const ks = Object.keys(COMPOUNDS); p.nextCompound = ks[(ks.indexOf(p.nextCompound) + 1) % ks.length];
            if (st.eng) st.eng.boxRequest(true, p.nextCompound);
            toast('Pneu da parada: ' + COMPOUNDS[p.nextCompound].name.toUpperCase()); sound.click();
        }
        if (cmd.upshift || cmd.downshift) sound.click();
        st.acc += dt;
        let steps = 0;
        while (st.acc >= DT && steps < 48) {
            race.step(autoBrake(settings.autoDrs && !AUTO ? { ...cmd, drs: true } : cmd, p));   // asa automática: a física só abre onde pode
            st.rec.step(DT);
            teleSample(p, p.cmd || cmd);
            if (st.mode === 'relogio' && p.lap > 0) rec.add(race.time - p.lapStart, p.s, p.car.x, track.y[p.idx], p.car.z, p.car.yaw);
            st.acc -= DT; steps++;
        }
        if (steps >= 48) st.acc = 0;
        handleEvents();
        if (st.eng) st.eng.update(dt);
        if (st.goT > 0) st.goT -= dt;
        if (st.resultsT > 0 && (st.resultsT -= dt) <= 0) st.finishing = 0;
    } else if (st.screen === 'pause' && cmd.pause) showScreen('play');
    // classificação: os adversários fazem as voltas deles aos poucos, sem travar o jogo
    if (st.qsim && st.screen === 'play') {
        if (st.qFinishing) {
            if (st.qsim.run(20000)) showQualiResults();
            else toast('Fechando os tempos dos adversários…', 1);
        } else st.qsim.run(1500);
    }
    // depois da sua chegada: os outros completam a volta em alta velocidade, sem desenhar
    if (st.finishing != null && st.screen === 'play') {
        const r = st.race;
        for (let k = 0; k < 2400 && !r.entities.every((e) => e.finished || e.out); k++) { r.step({}); st.rec.step(DT); st.finishing++; }
        r.events.length = 0;
        if (r.entities.every((e) => e.finished || e.out) || st.finishing > 240 * 150) { st.finishing = null; showResults(); }
        else toast('Esperando os outros pilotos cruzarem a linha…', 1);
    }
    // vibração na zebra
    if (st.screen === 'play' && (st.kerbT = (st.kerbT || 0) - dt) <= 0) {
        const c = st.race.player.car, n = c.tires.filter((x) => x.surface === 'zebra').length;
        if (n && c.speed > 12) { input.rumble(0, 0.25 * n, 90); st.kerbT = 0.1; }
    }
    const a = st.screen === 'play' ? st.acc / DT : 1;
    const pp = lerpEntity(p, a);
    const car = p.car;
    const bump = car.tires.reduce((s, tr) => s + (tr.surface === 'grama' ? 1 : tr.surface === 'brita' ? 0.8 : tr.surface === 'zebra' ? 0.5 : 0), 0);
    const pt = onTrack(p.idx, p.lat, pp.yaw);
    const y = pt.y + (bump ? Math.sin(now * 0.09) * 0.006 * bump * Math.min(1, car.speed / 10) : 0);
    playerModel.setDamage(car.dmg); playerModel.setCompound(car.compound);
    for (const { entity: e, model } of aiModels) { model.setDamage(e.car.dmg); model.setCompound(e.car.compound); }
    playerModel.sync({ ...car, x: pp.x, z: pp.z, yaw: pp.yaw, roll: pt.roll, vx: car.vx, steerAngle: car.steerAngle, gLat: car.gLat, gLon: car.gLon, curva: forcaCurva(p.idx, car.speed) }, y, st.screen === 'play' ? dt : 0);
    pitVisual(p, playerModel);
    if (p.out) crashVisual(p, playerModel); else playerModel.root.visible = true;
    // adversários (versão simples quando longe)
    // moto arrastando no chão: faíscas no asfalto, terra na grama
    if (st.screen === 'play' && st.race && st.race.moto) for (const e of st.race.entities) {
        const c = e.car;
        if (!c.fall || c.speed < 4) continue;
        const dirt = c.tires[2].surface !== 'asfalto' && c.tires[2].surface !== 'zebra';
        for (let k = 0; k < 4; k++) st.fx.emit(c.x + (Math.random() - 0.5), track.y[e.idx] + 0.12, c.z + (Math.random() - 0.5), (Math.random() - 0.5) * 5, 0.5 + Math.random() * 2, (Math.random() - 0.5) * 5,
            dirt ? 0.4 : 1, dirt ? 0.32 : 0.72, dirt ? 0.2 : 0.25, 0.9, dirt ? 0.3 : 0.05, dirt ? 1.2 : 0.4, dirt ? 1.5 : 0);
    }
    // motor danificado: fumaça saindo pela traseira
    if (st.screen === 'play' && st.race) for (const e of st.race.entities) {
        const en = e.car.dmg.engine;
        const bike = e.car.moto;
        if (en > (bike ? 0.5 : 0.35) && !(bike && (e.car.fall || e.out)) && Math.random() < dt * (bike ? 12 : 30) * en) {
            const [fx, fz] = e.car.forward(), g = en > 0.75 ? 0.25 : 0.55, tail = bike ? 0.9 : 2.5;
            st.fx.emit(e.car.x - fx * tail, track.y[e.idx] + 0.55, e.car.z - fz * tail, -fx * e.car.speed * 0.1, 1 + Math.random(), -fz * e.car.speed * 0.1, g, g, g, 0.4, 0.8, 1.6, 2.4);
        }
    }
    // nos boxes: equipe trabalhando, carro no macaco e rodas saindo e voltando
    if (st.crews && st.race) st.crews.update(dt, st.race.entities);
    if (st.rescue && st.screen === 'play') st.rescue.update(dt);
    if (st.screen === 'play') updateLooseWheels(dt);
    // fiscais de bandeira e a bandeira que o jogador está vendo
    if (st.marshals) {
        const racing = st.race && (st.screen === 'play' || st.screen === 'pause');
        st.marshals.update(dt, racing ? st.race : null, st.rescue);
        if (racing && st.rec && st.chkRecT == null && st.marshals.posts[0].cur === 'quadriculada') st.chkRecT = st.rec.duration;   // para o replay
        // perigo à frente (carro parado/atravessado/acidentado): aviso com o lado, e o rádio chama uma vez por carro
        const hz = racing ? st.marshals.hazardAhead(st.race) : null;
        let f = racing ? st.marshals.flagFor(st.race) : null, label = f ? FLAG_NAMES[f] : '';
        if (hz && (!f || f === 'verde' || f === 'amarela' || f === 'azul')) {
            f = 'amarela';
            const what = { acidente: 'acidente', parado: 'carro parado', atravessado: 'carro atravessado', lento: 'carro lento', rodou: 'carro rodou' }[hz.why];
            const lugar = hz.where === 'meio' ? 'no meio da pista' : hz.onTrack ? 'à ' + hz.where + ' da pista' : 'fora da pista, à ' + hz.where;
            label = 'BANDEIRA AMARELA · ' + what + ' ' + lugar + ' a ' + Math.round(hz.dist / 10) * 10 + ' m' + (hz.onTrack ? ' · passe pela ' + hz.pass : '');
            if (st.warnedHazard !== hz.e && st.screen === 'play') {
                st.warnedHazard = hz.e;
                radio.say(`Amarela! ${hz.e.driver.name}, ${what} ${lugar}, ${hz.dist < 250 ? 'logo à frente' : 'mais à frente'}.${hz.onTrack ? ` Tire o pé e passe pela ${hz.pass}.` : ' Tire o pé no trecho.'}`, { key: 'perigo', cooldown: 4, prio: 3 });
            }
        } else if (!hz) st.warnedHazard = null;
        if (f !== st.flagShown || label !== st.flagLabel) { st.flagShown = f; st.flagLabel = label; const hb = $('hBandeira'); hb.className = 'bandeira' + (f ? ' b-' + f : ' escondido'); hb.textContent = label; }
    }
    for (const { entity: e, model } of aiModels) {
        const q = lerpEntity(e, a);
        const qt = onTrack(e.idx, e.lat, q.yaw);
        model.sync({ ...e.car, x: q.x, z: q.z, yaw: q.yaw, roll: qt.roll, vx: e.car.vx, steerAngle: e.car.steerAngle, gLat: e.car.gLat, gLon: e.car.gLon, curva: forcaCurva(e.idx, e.car.speed) }, qt.y, st.screen === 'play' ? dt : 0);
        model.setLow((q.x - pp.x) ** 2 + (q.z - pp.z) ** 2 > 110 * 110);
        pitVisual(e, model);
        if (e.out) crashVisual(e, model); else model.root.visible = true;
    }
    // fantasma
    let gp = null;
    if (st.mode === 'relogio' && (st.screen === 'play' || st.screen === 'pause') && p.lap > 0 && st.best) gp = ghostAt(st.best, race.time - p.lapStart);
    ghostModel.root.visible = !!gp;
    if (gp) ghostModel.place(gp);
    world.sun.position.set(pp.x + world.sunOffset.x, y + world.sunOffset.y, pp.z + world.sunOffset.z); world.sun.target.position.set(pp.x, y, pp.z);
    st.fx.rainUpdate(dt, camera.position);
    // luz traseira piscando na chuva (obrigatória nos carros de fórmula)
    const blink = st.weather === 'chuva' && (st.screen === 'play' || st.screen === 'pause') && (now / 1000 * 4) % 1 < 0.5;
    for (const m of [playerModel, ...aiModels.map((x) => x.model)]) { m.redMat.emissive.setHex(blink ? 0xff1a1a : 0); m.redMat.emissiveIntensity = 4; }
    updateCamera(dt, pp.x, y, pp.z, pp.yaw, car);
    const useMirrors = settings.mirrors && st.cam === 'cockpit' && (st.screen === 'play' || st.screen === 'pause');
    if (useMirrors) renderMirrors(car);
    playerModel.setMirrorTexture(useMirrors ? mirrorRT.texture : null);
    if (st.screen === 'play' || st.screen === 'pause') {
        updateHud();
        if (st.cam === 'cockpit' && (dispT += dt) > 0.07) { dispT = 0; drawWheelDisplay(); }
        if (st.toast > 0 && (st.toast -= dt) <= 0) $('hToast').classList.add('escondido');
    }
    // efeitos de pneu e poeira (carros perto da câmera), som do carro mais próximo
    if (st.screen === 'play') {
        const nearList = [];
        for (const e of race.entities) {
            const d = (e.car.x - camera.position.x) ** 2 + (e.car.z - camera.position.z) ** 2;
            if (d < 160 * 160) st.fx.car(e.isPlayer ? 'p' : e.driver.short, e.car, track.y[e.idx], dt);
            if (!e.isPlayer && d < 90 * 90) nearList.push([d, e]);
        }
        st.fx.update(dt, renderer.domElement.height / 2 / Math.tan(camera.fov * Math.PI / 360));
        // os dois carros mais próximos: volume pela distância, Doppler e lado (estéreo) em relação à câmera
        nearList.sort((x, y) => x[0] - y[0]);
        const camRight = new THREE.Vector3(); camera.getWorldDirection(camRight); camRight.cross(camera.up).normalize();
        sound.othersUpdate(nearList.slice(0, 2).map(([d2, e]) => {
            const d = Math.sqrt(d2), dx = e.car.x - p.car.x, dz = e.car.z - p.car.z;
            const [wx, wz] = e.car.worldVel(), [px, pz] = p.car.worldVel();
            const closing = -((wx - px) * dx + (wz - pz) * dz) / Math.max(1, Math.hypot(dx, dz));
            const pan = ((e.car.x - camera.position.x) * camRight.x + (e.car.z - camera.position.z) * camRight.z) / Math.max(4, d);
            return { rpm: e.car.rpm, level: Math.pow(1 - d / 90, 2), doppler: Math.max(0.8, Math.min(1.25, 343 / (343 - closing))), pan };
        }));
        // ajuste automático de gráficos: baixa a resolução se o jogo ficar travando
        if (settings.autoQuality) {
            st.fpsT = (st.fpsT || 0) + dt; st.fpsN = (st.fpsN || 0) + 1;
            if (st.fpsT > 2) {
                const avg = st.fpsT / st.fpsN; st.fpsT = st.fpsN = 0;
                const s0 = resScale || 1;
                if (avg > 1 / 40 && s0 > 0.5) resScale = s0 * 0.85;
                else if (avg < 1 / 57 && s0 < 1) resScale = Math.min(1, s0 * 1.08);
                if (resScale !== s0) applyQuality();
            }
        }
    } else sound.othersUpdate([]);
    car.brakeIn = p.cmd ? p.cmd.brake || 0 : 0;
    if (performance.now() < previewUntil) { renderer.render(scene, camera); return; }   // tocando o teste do mixer
    sound.update(car, st.screen === 'play' ? (race.phase === 'running' ? (p.cmd ? p.cmd.throttle || 0 : 0) : cmd.throttle) : 0, st.screen !== 'play');
    renderer.render(scene, camera);
}

// começo
loadTrack(settings.track);
idleCar();
menuInfo();
renderSettings();
renderClima();
renderVehicle();
$('carregando').classList.add('escondido');
showScreen('menu');
if (params.get('modo')) startSession(['relogio', 'corrida'].includes(params.get('modo')) ? params.get('modo') : 'treino');
if (params.get('camera')) st.cam = params.get('camera');
requestAnimationFrame(frame);
