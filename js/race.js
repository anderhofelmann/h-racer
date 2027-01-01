// H-Racer — sessão: um ou vários carros na pista, voltas, setores, largada,
// vácuo, asa móvel, batidas, posições e bandeirada. Sem gráficos (testável no Node).
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import { Car, DT, wearGrip, tyreMul } from './physics.js';
import { STEP } from './track.js';
import { AIDriver, DRIVERS, TEAMS, collideCars } from './ai.js';

// faixa dos boxes: faixa de passagem + área de trabalho com uma vaga por equipe (ordem da temporada passada)
export function pitLaneOf(track) {
    const L = track.length, w = track.def.width, street = track.street;
    const ps = track.pitSide ?? -1;   // lado dos boxes
    const lat = ps * (w / 2 + 7);   // faixa separada da pista (na rua também, fora do muro dos boxes)
    return {
        lat, boxLat: lat + ps * 3.4, side: ps, entry: L - 330, lane: L - 220, laneEnd: 300, exit: 420, speed: 22.2,
        boxStart: 40, boxGap: 15, street,
        // vaga da equipe: a campeã fica na primeira
        boxOf(team) { return this.boxStart + ((TEAMS[team].lastRank || team + 1) - 1) * this.boxGap; },
    };
}

// sozinho na pista, o piloto automático segue a linha ideal pura
const race1 = (r) => r.mode !== 'corrida';

export class Race {
    // opts: { mode: 'treino'|'relogio'|'corrida', laps, opponents, difficulty, grid: 'ultimo'|'meio'|'pole', assists, autopilot }
    constructor(track, opts) {
        this.track = track; this.opts = opts;
        this.moto = !!opts.moto;
        track.setVehicle(this.moto);
        this.mode = opts.mode;
        this.time = 0;            // relógio da sessão (na corrida, conta da largada)
        this.events = [];         // {type, entity, ...} para a tela
        this.entities = [];
        this.checkered = false;
        const race = this.mode === 'corrida';
        const n = race ? 1 + Math.max(0, Math.min(19, opts.opponents ?? 11)) : 1;
        // ordem do grid: adversários pelo nível; você no lugar escolhido
        const me = { name: 'Você', short: 'VOC', team: 0, get number() { return TEAMS[0].playerNumber || 19; }, skill: 1 };
        let grid;
        if (race && opts.gridOrder) {
            // ordem dada (campeonato): siglas dos pilotos, com 'VOC' = você
            grid = opts.gridOrder.map((s) => (s === 'VOC' ? me : DRIVERS.find((d) => d.short === s))).filter(Boolean);
        } else {
            const ais = race ? DRIVERS.slice().sort((a, b) => b.skill - a.skill).slice(0, n - 1) : [];
            grid = ais.slice();
            // classificação: alguns adversários na pista junto com o jogador (tráfego)
            if (!race && opts.traffic) for (const s of opts.traffic) { const d = DRIVERS.find((x) => x.short === s); if (d) grid.push(d); }
            const pos = opts.grid === 'pole' ? 0 : opts.grid === 'meio' ? Math.floor(n / 2) : n - 1;
            grid.splice(pos, 0, me);
        }
        grid.forEach((driver, k) => {
            // pneu de largada: chuva se molhado; no seco, o seu é o escolhido e os adversários variam
            const wetStart = opts.weather === 'chuva';
            const comp = wetStart ? 'chuva' : driver === me ? (opts.startCompound || 'medio') : ['medio', 'macio', 'medio', 'duro', 'medio'][k % 5];
            const car = new Car({ moto: this.moto, setup: driver === me ? opts.setup : undefined, fuel: race ? 30 : 40, compound: comp, wearMul: opts.wearMul ?? 1, assists: driver === me ? opts.assists : { abs: true, tc: true, autoGear: true, steerHelp: false } });
            const e = { car, driver, team: TEAMS[driver.team], isPlayer: driver === me, idx: 0, s: 0, lat: 0, lap: 0, lapStart: 0, lastLap: null, bestLap: null,
                splits: [], invalid: false, finished: false, finishTime: null, warnings: 0, penalty: 0, offTrack: false, hitT: 0, boxReq: false, nextCompound: null, pit: null, pitStops: 0, stuckT: 0, progress: 0, gridPos: k, drsOk: !race };
            this.entities.push(e);
            if (race) this.placeOnGrid(e, k);
            else if (e.isPlayer) this.placeAt(e, track.def.startOffset, 0);
            else {
                // tráfego espalhado pela volta, já andando
                const j = this.entities.length - 1, nt = (opts.traffic || []).length + 1;
                this.placeAt(e, track.length * j / nt + 60, 0); e.car.vx = 40; e.traffic = true;
            }
            if (!e.isPlayer) e.ai = new AIDriver(e, track, opts.difficulty);
            if (e.traffic) { e.ai.basePace = e.ai.pace; e.ai.pace = e.ai.basePace * 0.86; }   // volta de saída
            else if (opts.autopilot) { e.ai = new AIDriver(e, track, 'dificil'); e.ai.pace = 0.97; e.ai.reaction = 0.15; } // piloto automático (testes)
        });
        this.player = this.entities.find((e) => e.isPlayer);
        if (this.player && !this.opts.autopilot) this.player.car.engineWear = this.opts.damage !== false;   // desgaste do motor por giro alto (com danos ligados)
        // quebras mecânicas dos adversários (corrida com danos): cada carro tem uma pequena chance por volta
        if (race && opts.damage !== false) {
            const TYPES = ['motor', 'motor', 'câmbio', 'hidráulica', 'freios', 'parte elétrica'];
            for (const e of this.entities) {
                if (e.isPlayer) continue;
                if (Math.random() < 1 - Math.pow(1 - 0.0075, opts.laps)) {
                    e.failAt = (0.12 + Math.random() * 0.83) * opts.laps * track.length;   // em que ponto da corrida quebra
                    e.failType = TYPES[Math.floor(Math.random() * TYPES.length)];
                }
            }
        }
        // chuva: menos aderência para todos (os adversários também tiram o pé)
        this.weather = opts.weather || 'seco';
        this.grip = this.weather === 'chuva' ? 0.74 : 1;
        for (const e of this.entities) if (e.ai) e.ai.grip = this.grip;
        // faixa dos boxes: do lado dos boxes (direita), cruzando a linha de chegada
        const L = track.length, w = track.def.width;
        this.pitLane = pitLaneOf(track);
        // largada: luzes acendem uma a uma; na corrida os carros esperam parados
        this.phase = race ? 'grid' : 'running';
        this.lights = 0;
        this.lightsT = 0;
        this.holdT = 0.5 + Math.random() * 1.0;
    }

    placeAt(e, meters, lat) {
        const tr = this.track, i = Math.round(((meters / STEP) % tr.n + tr.n) % tr.n);
        e.car.reset(tr.x[i] + tr.leftX(i) * lat, tr.z[i] + tr.leftZ(i) * lat, tr.heading[i]);
        e.idx = i; e.s = i * STEP; e.lat = lat;
        e.progress = (e.lap - 1) * tr.length + e.s;
    }
    placeOnGrid(e, k) {
        this.placeAt(e, -(7 + k * 8), (k % 2 === 0 ? 1 : -1) * 2.6);
        e.progress = -(7 + k * 8);
    }
    // volta para a pista (tecla R ou carro preso)
    recover(e) {
        e.safeT = this.time;   // recém-recolocado na pista: sem acidente grave por uns segundos
        const tr = this.track, i = e.idx;
        e.car.reset(tr.x[i] + tr.leftX(i) * tr.lineOff[i], tr.z[i] + tr.leftZ(i) * tr.lineOff[i], tr.heading[i]);
        e.lat = tr.lineOff[i];
        if (e.lap > 0) e.invalid = true;
        e.stuckT = 0;
    }

    standings() {
        const L = this.track.length;
        // primeiro quem percorreu mais (voltas completas); empate de voltas na chegada: quem cruzou antes (com punição)
        const dist = (e) => (e.finished ? e.finishLaps * L : e.out ? e.outProgress - 1e9 : e.progress);   // abandono fica atrás de todos
        return this.entities.slice().sort((a, b) => {
            if (a.finished && b.finished) return (b.finishLaps - a.finishLaps) || ((a.finishTime + a.penalty) - (b.finishTime + b.penalty));
            const d = dist(b) - dist(a);
            if (Math.abs(d) > 1) return d;
            if (a.finished !== b.finished) return a.finished ? -1 : 1;
            return 0;
        }).map((e, i, arr) => { e.pos = i + 1; e.gapAhead = i ? (arr[i - 1].progress - e.progress) / Math.max(15, e.car.speed) : 0; void L; return e; });
    }

    // um passo de 1/240 s para todos
    step(playerCmd) {
        const tr = this.track, L = tr.length;
        if (this.phase === 'grid' || this.phase === 'lights') {
            // carros parados no grid; o motor de quem acelera sobe de giro
            this.lightsT += DT;
            if (this.phase === 'grid' && this.lightsT > 1.2) { this.phase = 'lights'; this.lightsT = 0; this.lights = 1; this.events.push({ type: 'luz', n: 1 }); }
            else if (this.phase === 'lights') {
                if (this.lights < 5 && this.lightsT > 1) { this.lights++; this.lightsT = 0; this.events.push({ type: 'luz', n: this.lights }); }
                else if (this.lights === 5 && this.lightsT > this.holdT) {
                    this.phase = 'running'; this.lights = 0; this.time = 0; this.events.push({ type: 'largada' });
                    for (const e of this.entities) e.reactT = e.ai ? e.ai.reaction : 0;
                }
            }
            if (this.player) { const p = this.player.car; p.rpm += ((4000 + 8000 * (playerCmd.throttle || 0)) - p.rpm) * Math.min(1, DT * 8); }
            return;
        }
        this.time += DT;
        const ents = this.entities;
        // trechos de perigo (para os adversários aliviarem): acidente, carro parado, lento ou atravessado na pista
        if (this.mode === 'corrida' && (this.stepN = (this.stepN || 0) + 1) % 24 === 0) {
            const half = tr.width / 2, list = [];
            if (this.yellow && this.time < this.yellow.until) list.push({ s: this.yellow.s, e: this.yellow.entity });
            for (const x of ents) {
                if (x.finished || x.pit || x.lap < 1 || this.time < 8) continue;
                let dy = x.car.yaw - tr.heading[x.idx]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
                const onTrack = Math.abs(x.lat) < half + 1.5, sideways = Math.abs(dy) > 0.6 && Math.abs(dy) < Math.PI - 0.6;
                if (onTrack && (x.failing || (x.out && this.time - x.outT < 26) || x.car.speed < 12 || (sideways && x.car.speed < 40))) list.push({ s: x.s, e: x });
            }
            this.hazardS = list;
        }
        // ordem atual (para vácuo e asa móvel)
        for (const e of ents) {
            // boxes: pedido feito e chegou à entrada → o carro anda sozinho pela faixa
            if (!e.pit && e.boxReq && !e.finished) {
                let d = e.s - this.pitLane.entry; if (d < -tr.length / 2) d += tr.length;
                if (d >= 0 && d < 40) { e.pit = { phase: 'entrada', s: e.s, v: e.car.speed, lat0: e.lat, t: 0 }; e.boxReq = false; e.invalid = true; this.events.push({ type: 'box-entrada', entity: e }); }
            }
            if (e.pit) { e.prev = { x: e.car.x, z: e.car.z, yaw: e.car.yaw }; this.pitStep(e); continue; }
            if (e.out) {
                // carro destruído: escorrega até parar (sem piloto) e fica parado esperando o resgate
                e.prev = { x: e.car.x, z: e.car.z, yaw: e.car.yaw };
                const c = e.car, k = Math.max(0, 1 - DT * 1.6);
                c.vx *= k; c.vy *= k; c.r *= Math.max(0, 1 - DT * 0.9);
                if (Math.hypot(c.vx, c.vy) < 0.4) { c.vx = 0; c.vy = 0; c.r = 0; }
                const [fx, fz] = c.forward(), [lx, lz] = c.left();
                c.x += (fx * c.vx + lx * c.vy) * DT; c.z += (fz * c.vx + lz * c.vy) * DT; c.yaw += c.r * DT;
                c.rpm = 0; e.cmd = {};
                continue;
            }
            if (e.ai) e.ai.grip = this.effGrip(e);
            if ((!e.isPlayer || this.opts.autopilot) && this.mode === 'corrida') this.aiStrategy(e);
            let cmd;
            if (e.isPlayer && !this.opts.autopilot) cmd = playerCmd;
            else if (e.isPlayer && race1(this)) cmd = this.autopilot(e);
            else if (e.isPlayer && e.reactT > 0) { e.reactT -= DT; cmd = { brake: 1 }; }
            else if (e.isPlayer) cmd = e.ai.control(ents, DT, this.time);
            else {
                if (e.reactT > 0) { e.reactT -= DT; cmd = { brake: 1 }; }
                else cmd = e.ai.control(ents, DT, this.time);
            }
            if (e.finished && !e.isPlayer) cmd = { ...cmd, throttle: Math.min(cmd.throttle || 0, 0.5) }; // volta de desaceleração
            if (!e.isPlayer && this.mode === 'corrida' && this.phase === 'running' && !e.finished) cmd = this.aiTrouble(e, cmd);
            // bandeira amarela: os adversários tiram o pé perto do acidente ou de qualquer carro parado/atravessado
            if (!e.isPlayer || this.opts.autopilot) {
                const spots = this.hazardS || [];
                for (const hs of spots) {
                    if (hs.e === e) continue;
                    let ds = hs.s - e.s; if (ds < -L / 2) ds += L; else if (ds > L / 2) ds -= L;
                    if (ds > -40 && ds < 260) { cmd = { ...cmd, throttle: Math.min(cmd.throttle || 0, 0.45), drs: false }; break; }
                }
            }
            // vácuo e asa móvel: carro logo à frente
            let draft = 0, gapT = 99;
            for (const o of ents) {
                if (o === e) continue;
                let ds = o.s - e.s;
                if (ds < -L / 2) ds += L; else if (ds > L / 2) ds -= L;
                if (ds > 3 && ds < 45 && Math.abs(o.lat - e.lat) < 1.8) draft = Math.max(draft, (1 - ds / 45) * 0.85);
                if (ds > 0) gapT = Math.min(gapT, ds / Math.max(10, e.car.speed));
            }
            const [fx, fz] = e.car.forward();
            const env = {
                surface: (x, z) => { const n = tr.nearest(x, z, e.idx); return tr.surface(n.i, n.lat); },
                slope: tr.slope(e.idx, fx, fz),
                bank: tr.bank[e.idx] * (fx * tr.tx[e.idx] + fz * tr.tz[e.idx]),   // inclinação vista pelo carro (de ré, inverte)
                drsZone: !this.moto && tr.inDrs(e.idx) && (this.mode !== 'corrida' || (e.drsOk && e.lap >= 2)),
                draft,
                grip: this.grip,
            };
            // na corrida, a asa móvel só vale até 1 s atrás de outro carro (medido ao entrar na zona)
            if (!tr.inDrs(e.idx)) e.drsOk = this.mode !== 'corrida' || gapT < 1.0;
            e.prev = { x: e.car.x, z: e.car.z, yaw: e.car.yaw };
            e.car.step(cmd, env);
            e.cmd = cmd;
        }
        // batidas entre carros
        for (let a = 0; a < ents.length; a++) for (let b = a + 1; b < ents.length; b++)
            if (!ents[a].pit && !ents[b].pit && !(this.moto && (ents[a].car.fall || ents[b].car.fall)) && !(ents[a].out && this.time - ents[a].outT > 1.2) && !(ents[b].out && this.time - ents[b].outT > 1.2)) collideCars(ents[a].car, ents[b].car, (v, wa, wb) => { ents[a].hitT = ents[b].hitT = this.time; this.noteContact(ents[a], ents[b], v, wa, wb); this.hurt(ents[a], v, 7, { ...wa, other: ents[b] }); this.hurt(ents[b], v, 7, { ...wb, other: ents[a] }); if (ents[a].isPlayer || ents[b].isPlayer) this.events.push({ type: 'batida', v }); });
        // posição na pista, muro, voltas
        for (const e of ents) this.track1(e);
        this.stewards();
        // esforço do motor do jogador: avisos pelo rádio quando passa dos limites
        if (this.player) { const pc = this.player.car, sv = pc.engStress || 0, ls = this.lastStress || 0;
          if (sv > 0.45 && ls <= 0.45) this.events.push({ type: 'motor-esforco', level: 1, entity: this.player });
          if (sv > 0.75 && ls <= 0.75) this.events.push({ type: 'motor-esforco', level: 2, entity: this.player });
          if (sv < 0.25 && ls >= 0.25 && this.stressWarned) this.events.push({ type: 'motor-esforco', level: 0, entity: this.player });
          if (sv > 0.45) this.stressWarned = true; else if (sv < 0.25) this.stressWarned = false;
          this.lastStress = sv; }
        // avisos de motor estragando e de pneu que furou sozinho (gasto)
        for (const e of ents) {
            if (e.out) continue;   // carro destruído: sem avisos de peça
            const d = e.car.dmg, lastE = e.lastEngine || 0;
            // suspensão quebrada: insistindo por 2 km, a roda se solta
            if (!e.pit) for (let w = 0; w < 4; w++) {
                if (d.susp[w] < 0.9 || d.wheelOff[w]) continue;
                const before = d.suspRun[w]; d.suspRun[w] += e.car.speed * DT;
                if (before < 1000 && d.suspRun[w] >= 1000) this.events.push({ type: 'roda-aviso', entity: e, wheel: w });
                if (d.suspRun[w] >= 2000) { d.wheelOff[w] = true; this.events.push({ type: 'roda-solta', entity: e, wheel: w }); }
            }
            const stp = e.isPlayer ? 10 : 4;   // o jogador é avisado a cada 10% de dano no motor
            if (Math.floor(d.engine * stp) > Math.floor(lastE * stp)) this.events.push({ type: 'dano', entity: e, part: 'motor', damage: d.engine });
            e.lastEngine = d.engine;
            const fl = d.flat.map(Boolean).join();
            if (e.lastFlat && fl !== e.lastFlat) d.flat.forEach((f, i) => { if (f && e.lastFlat.split(',')[i] === 'false') this.events.push({ type: 'dano', entity: e, part: 'furo', wheel: i, damage: 1 }); });
            e.lastFlat = fl;
        }
    }

    track1(e) {
        const tr = this.track, L = tr.length, car = e.car;
        const prevS = e.s;
        const n = tr.nearest(car.x, car.z, e.idx);
        e.idx = n.i; e.s = n.s; e.lat = n.lat;
        // muro / barreira: confere os quatro cantos do carro (bico, rodas de trás), não só o centro
        if (!e.pit) {
            const lx0 = tr.leftX(n.i), lz0 = tr.leftZ(n.i), [fx, fz] = car.forward(), [cx, cz] = car.left();
            let side = 0, depth = 0, hitLon = 0, penF = -9, penR = -9;
            for (const [lon, lat] of [[3.0, 0.95], [3.0, -0.95], [-2.5, 0.85], [-2.5, -0.85], [0, 1.0], [0, -1.0]]) {
                const ox = fx * lon + cx * lat, oz = fz * lon + cz * lat;
                const pl = n.lat + ox * lx0 + oz * lz0;             // posição lateral deste canto na pista
                const ic = ((n.i + Math.round((ox * tr.tx[n.i] + oz * tr.tz[n.i]) / STEP)) % tr.n + tr.n) % tr.n;   // amostra da pista onde está este canto
                const pen = Math.abs(pl) - (tr.barrierAt(ic, pl) - 0.15);
                if (pen > depth) { depth = pen; side = Math.sign(pl); hitLon = lon; }
                if (lon > 0) penF = Math.max(penF, pen); else if (lon < 0) penR = Math.max(penR, pen);
            }
            if (depth > 0) {
                const nx = lx0 * side, nz = lz0 * side;
                car.x -= nx * depth; car.z -= nz * depth;
                const [wx, wz] = car.worldVel(), vn = wx * nx + wz * nz;
                if (vn > 0) {
                    car.setWorldVel((wx - vn * nx) * 0.8 - nx * vn * 0.25, (wz - vn * nz) * 0.8 - nz * vn * 0.25);
                    car.r *= 0.4;
                    if (e.isPlayer) this.events.push({ type: 'muro', v: vn });
                    // canto que bateu (bico, traseira ou lateral) e direção da batida no referencial do carro
                    const [fx2, fz2] = car.forward(), [lx2, lz2] = car.left();
                    this.hurt(e, vn, 10, { lon: hitLon > 1.5 ? 1 : hitLon < -1.5 ? -1 : (penF >= penR ? 1 : -1), nf: nx * fx2 + nz * fz2, nl: nx * lx2 + nz * lz2 });
                }
                e.lat -= side * depth;
            }
        }
        if (this.moto) this.checkFall(e);
        // linha de chegada (instante exato do cruzamento)
        if (prevS > L - 120 && e.s < 120 && car.vx > 0) {
            const frac = (L - prevS) / Math.max(1e-6, e.s + L - prevS);
            this.crossLine(e, this.time - DT + DT * frac);
        } else if (prevS < 120 && e.s > L - 120 && e.lap > 0) { e.lap--; e.invalid = true; } // voltou para trás da linha
        e.progress = (e.lap - 1) * L + e.s;
        if (e.lap > 0 && !e.finished) {
            const t = this.time - e.lapStart;
            for (let k = 1; k <= 2; k++) {
                const sk = tr.sectors[k] * STEP;
                if (e.splits[k - 1] == null && e.s >= sk && e.s < sk + 300) e.splits[k - 1] = k === 1 ? t : t - e.splits[0];
            }
            if (car.tires.every((x) => x.surface === 'grama' || x.surface === 'brita')) e.invalid = true;
            // limites de pista (corrida): as quatro rodas fora numa curva = aviso; a cada 3 avisos, +5 s
            const off = !e.pit && car.tires.every((x) => x.surface !== 'asfalto' && x.surface !== 'zebra');
            if (off && !e.offTrack && this.mode === 'corrida' && car.speed > 15 && tr.hasKerb[n.i] && this.time - e.hitT > 2) {
                e.warnings++;
                if (e.warnings % 3 === 0) { e.penalty += 5; this.events.push({ type: 'punicao', entity: e, total: e.penalty }); }
                else this.events.push({ type: 'aviso', entity: e, n: e.warnings % 3 });
            }
            e.offTrack = off;
        }
        // adversário preso (rodou, parou no muro): volta para a pista
        if ((!e.isPlayer || this.opts.autopilot) && this.phase === 'running' && !e.finished && !e.pit) {
            const stuck = car.speed < 2.5 || Math.abs(n.lat) > tr.width / 2 + 6 || Math.abs(Math.atan2(car.vy, Math.abs(car.vx))) > 1.2;
            e.stuckT = stuck ? e.stuckT + DT : Math.max(0, e.stuckT - DT * 2);
            if (e.stuckT > 2.5 && !e.out && !e.failing && !car.fall) this.recover(e);
        }
    }

    // batida forte quebra a asa dianteira (o conserto é feito nos boxes)
    // batida: decide qual peça quebra pelo lugar e pela direção da pancada
    //   de frente → asa dianteira · por trás → asa traseira · de lado → suspensão daquela roda (e às vezes fura o pneu)
    hurt(e, v, limit, w = { lon: 1, nf: 1, nl: 0 }) {
        if (this.moto) { this.motoHurt(e, v, limit, w); return; }
        if (v <= limit || this.opts.damage === false) return;
        // pancada muito forte na corrida: acidente grave, o carro está fora
        const fresh = (x) => x.safeT != null && this.time - x.safeT < 4;
        const other = w.other;
        // entre dois adversários (rodadas da direção automática), só dano comum; com o jogador envolvido, ou no muro, vale o acidente grave
        // entre dois adversários só conta se for batida de verdade: os dois andando no sentido da pista
        // (carro rodado, virado de lado ou de ré, é coisa da direção automática e só leva dano comum)
        const aligned = (x) => { let dy = x.car.yaw - this.track.heading[x.idx]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; return Math.abs(dy) < 0.6 && x.car.vx > 15; };
        const aiOnly = other && !e.isPlayer && !other.isPlayer && !(aligned(e) && aligned(other));
        const afterMistake = !e.isPlayer && e.mistakeT != null && this.time - e.mistakeT < 4;   // rodou e foi para o muro
        if (this.mode === 'corrida' && !e.out && !e.finished && this.phase === 'running' && v > (limit >= 10 && afterMistake ? 16 : 30) && !fresh(e) && !(other && fresh(other)) && !aiOnly) { this.wreck(e, v, w); return; }
        const d = e.car.dmg, amt = (v - limit) * 0.06;
        const lateral = Math.abs(w.nl) > Math.abs(w.nf) * 1.2;
        const push = (part, before, after, extra = {}) => { if (Math.floor(after * 5) > Math.floor(before * 5)) this.events.push({ type: 'dano', entity: e, part, damage: after, ...extra }); };
        if (!lateral && w.nf > 0 && w.lon >= 0) { const b = d.front; if (b < 0.01) d.frontSide = w.nl >= 0 ? 1 : -1; d.front = Math.min(1, b + amt); push('asa', b, d.front); return; }   // quebra primeiro o lado da pancada
        if (!lateral && w.nf < 0 && w.lon <= 0) { const b = d.rear; d.rear = Math.min(1, b + amt); push('asa-traseira', b, d.rear); return; }
        // de lado: roda do lado da pancada, na frente ou atrás (no meio, a mais próxima por sorte)
        const left = w.nl > 0, front = w.lon >= 0;
        const wi = (front ? 0 : 2) + (left ? 0 : 1);
        const b = d.susp[wi]; d.susp[wi] = Math.min(1, b + amt * 0.8); push('suspensao', b, d.susp[wi], { wheel: wi });
        // adversário com a suspensão destruída: encosta e abandona
        if (!e.isPlayer && d.susp[wi] >= 0.9 && e.failAt == null && this.mode === 'corrida') { e.failAt = 0; e.failType = 'suspensão quebrada na batida'; }
        if (v > limit + 6 && !d.flat[wi] && Math.random() < 0.4) { d.flat[wi] = true; this.events.push({ type: 'dano', entity: e, part: 'furo', wheel: wi, damage: 1 }); }
    }
    // moto: pancada forte tira da prova; média derruba; leve só estraga
    motoHurt(e, v, limit, w) {
        const wall = limit >= 10, c = e.car, d = c.dmg, o = w.other;
        if (this.opts.damage === false || v <= (wall ? 4 : 2.5) || e.out) return;
        // quem acabou de levantar, e quem está caído, não derruba ninguém; entre adversários um toque só estraga
        const recent = (x) => x.safeT != null && this.time - x.safeT < 5;
        const safe = recent(e) || (o && (recent(o) || o.car.fall)) || (o && !e.isPlayer && !o.isPlayer && v < 20);
        if (!safe && this.mode === 'corrida' && this.phase === 'running' && !e.finished && v > (wall ? (c.fall ? 28 : 18) : 21)) { this.wreck(e, v, w); return; }
        if (!c.fall && !safe && v > (wall ? 9 : 8)) { c.fallDown(w.nl > 0 ? -1 : 1, 2.2); return; }   // o dano da queda entra em checkFall
        this.motoDamage(e, Math.max(0, v - (wall ? 4 : 2.5)) * 0.03, w.nf > -0.3 ? 'asa' : 'asa-traseira');
    }
    motoDamage(e, amt, part) {
        if (this.opts.damage === false || amt <= 0) return;
        const d = e.car.dmg, key = part === 'asa' ? 'front' : part === 'asa-traseira' ? 'rear' : 'engine';
        if (key === 'front' && d.front < 0.01) d.frontSide = Math.random() < 0.5 ? 1 : -1;
        const b = d[key]; d[key] = Math.min(1, b + amt);
        if (Math.floor(d[key] * 5) > Math.floor(b * 5)) this.events.push({ type: 'dano', entity: e, part: key === 'engine' ? 'motor' : part, damage: d[key] });
    }
    // começo e fim de uma queda: estragos, bandeira amarela e volta à pista
    checkFall(e) {
        const c = e.car;
        if (c.fall && !e.fallen) {
            e.fallen = true; e.falls = (e.falls || 0) + 1; e.invalid = true;
            const v = c.fall.v0;
            this.motoDamage(e, 0.12 + v * 0.004 * Math.random(), 'asa');
            if (Math.random() < 0.35) this.motoDamage(e, 0.1 + Math.random() * 0.2, 'motor');
            if (this.opts.damage !== false && v > 30 && Math.random() < 0.3) { const w = Math.random() < 0.5 ? 0 : 1; c.dmg.susp[w] = Math.min(1, c.dmg.susp[w] + 0.35); this.events.push({ type: 'dano', entity: e, part: 'suspensao', wheel: w, damage: c.dmg.susp[w] }); }
            this.events.push({ type: 'queda', entity: e, v });
            if (this.mode === 'corrida' && !(this.yellow && this.time < this.yellow.until)) this.yellow = { idx: e.idx, s: e.s, until: this.time + 7, entity: e };
        } else if (!c.fall && e.fallen) {
            e.fallen = false; e.safeT = this.time;
            if (Math.abs(e.lat) > this.track.width / 2 + 0.5) this.recover(e);
            this.events.push({ type: 'levantou', entity: e });
        }
    }

    // ── comissários: toques com o jogador envolvido são investigados e podem ser punidos ──
    noteContact(a, b, v, wa, wb) {
        if (this.mode !== 'corrida' || this.phase !== 'running' || (!a.isPlayer && !b.isPlayer) || a.out || b.out || a.pit || b.pit) return;
        this.incidents = this.incidents || [];
        let inc = this.incidents.find((x) => !x.decided && ((x.a === a && x.b === b) || (x.a === b && x.b === a)) && this.time - x.t < 2.5);
        if (inc) { inc.v = Math.max(inc.v, v); return; }
        if (v < 7) return;   // toque leve de disputa não é investigado
        // o que os comissários olham no primeiro instante do contato
        const look = (x, w, y) => {
            let dy = x.car.yaw - this.track.heading[x.idx]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
            const [vx, vz] = x.car.worldVel(), dx = y.car.x - x.car.x, dz = y.car.z - x.car.z, d = Math.hypot(dx, dz) || 1;
            const cmd = x.cmd || {};
            return { spun: Math.abs(dy) > 0.6 || x.car.vx < 10, approach: (vx * dx + vz * dz) / d - 0 * 0, rearEnd: w.lon > 0 && w.nf > 0.6, lateral: Math.abs(w.nl) > Math.abs(w.nf) * 1.2,
                steerInto: (w.nl > 0 && (cmd.steer || 0) < -0.25) || (w.nl < 0 && (cmd.steer || 0) > 0.25), brake: cmd.brake || 0, throttle: cmd.throttle || 0,
                dmgBefore: (y.car.dmg.front + y.car.dmg.rear + y.car.dmg.susp.reduce((s, q) => s + q, 0)) };
        };
        // velocidade de aproximação de cada um (relativa ao outro)
        const A = look(a, wa, b), B = look(b, wb, a), [avx, avz] = a.car.worldVel(), [bvx, bvz] = b.car.worldVel();
        const nx = (b.car.x - a.car.x), nz = (b.car.z - a.car.z), nd = Math.hypot(nx, nz) || 1;
        A.approach = (avx * nx + avz * nz) / nd; B.approach = -(bvx * nx + bvz * nz) / nd;
        inc = { a, b, A, B, v, t: this.time, decideAt: this.time + 7 + Math.random() * 5, decided: false };
        this.incidents.push(inc);
        this.events.push({ type: 'investigacao', a, b });
    }
    stewards() {
        if (!this.incidents) return;
        for (const inc of this.incidents) {
            if (inc.decided || this.time < inc.decideAt) continue;
            inc.decided = true;
            const { a, b, A, B, v } = inc;
            // quem causou: quem bateu na traseira do outro, ou quem jogou o carro para cima do outro no lado a lado
            let guilty = null, other = null, G = null;
            if (A.spun && !B.spun) { guilty = null; }
            else if (B.spun && !A.spun) { guilty = null; }
            else if (A.rearEnd && !B.rearEnd) { guilty = a; other = b; G = A; }
            else if (B.rearEnd && !A.rearEnd) { guilty = b; other = a; G = B; }
            else if (A.approach > B.approach + 1.5) { guilty = a; other = b; G = A; }
            else if (B.approach > A.approach + 1.5) { guilty = b; other = a; G = B; }
            const damagedAny = guilty && (((guilty === a ? b : a).car.dmg.front + (guilty === a ? b : a).car.dmg.rear + (guilty === a ? b : a).car.dmg.susp.reduce((s, q) => s + q, 0)) - (guilty === a ? B : A).dmgBefore > 0.2);
            if (!guilty || (v < 8 && !damagedAny)) { this.events.push({ type: 'decisao', entity: a.isPlayer ? a : b, other: a.isPlayer ? b : a, verdict: 'nada' }); continue; }
            const O = guilty === a ? B : A;
            const damaged = (other.car.dmg.front + other.car.dmg.rear + other.car.dmg.susp.reduce((s, q) => s + q, 0)) - O.dmgBefore > 0.2 || other.out === 'acidente';
            // intencional: jogou o carro de propósito (volante para o lado do outro, aproximação lateral forte, sem frear)
            // ou acertou a traseira em alta velocidade acelerando
            const intentional = (G.lateral && G.steerInto && G.approach > 3.5 && G.brake < 0.1) || (G.rearEnd && v > 14 && G.brake < 0.05 && G.throttle > 0.7);
            guilty.faults = (guilty.faults || 0) + 1;
            let verdict, secs = 0;
            if ((intentional && (other.out === 'acidente' || guilty.intentional)) || guilty.faults >= 4) verdict = 'dsq';
            else if (intentional) { verdict = 'tempo'; secs = 10; guilty.intentional = true; }
            else { verdict = 'tempo'; secs = damaged ? 10 : 5; }
            if (verdict === 'tempo') { guilty.penalty += secs; guilty.stewardSecs = (guilty.stewardSecs || 0) + secs; }
            else this.disqualify(guilty);
            this.events.push({ type: 'decisao', entity: guilty, other, verdict, secs, intentional, repeated: guilty.faults >= 4 });
        }
    }
    disqualify(e) {
        if (e.out) return;
        if (e.isPlayer) { e.out = 'desclassificado'; e.outT = this.time; e.outProgress = e.progress; e.boxReq = false; }
        else { e.failAt = 0; e.failType = 'desclassificado'; }   // adversário: bandeira preta, encosta e sai
    }

    // adversário com problema: quebra mecânica (perde ritmo, encosta e abandona) ou erro de pilotagem (roda)
    aiTrouble(e, cmd) {
        const tr = this.track, c = e.car;
        if (e.failAt != null && !e.failing && e.progress > e.failAt && !e.pit) {
            const half = tr.width / 2;
            // encosta do lado de fora da próxima curva... ou do lado em que já está
            const side = e.lat >= 0 ? 1 : -1;
            e.failing = { t: 0, latT: side * Math.min(tr.wallAt(e.idx, side) - 1.4, half + (tr.street ? 1.6 : 3.2)) };
            if (e.failType === 'motor') c.dmg.engine = Math.max(c.dmg.engine, 0.85);
            if (e.failType !== 'desclassificado') this.events.push({ type: 'quebra', entity: e, reason: e.failType });
        }
        if (e.failing) {
            const f = e.failing; f.t += DT;
            // perde força, vai para a beira da pista e para
            let dy = c.yaw - tr.heading[e.idx]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
            const steer = Math.max(-0.5, Math.min(0.5, -0.07 * (f.latT - e.lat) + 1.4 * dy));
            const v = c.speed, brake = v > 30 ? 0.35 : v > 6 ? 0.2 : 0.6;
            if (v < 0.8 || f.t > 25) this.retire(e, e.failType);
            return { throttle: f.t < 2 ? 0.25 : 0, brake: f.t < 1.5 ? 0 : brake, steer };
        }
        // erro de pilotagem: raro, na entrada de uma curva rápida
        const i = e.idx, ahead = tr.refSpeed[(i + 40) % tr.n];
        if (c.speed > 45 && ahead < c.speed - 12 && (this.time - (e.lastMistakeCheck || 0)) > 1) {
            e.lastMistakeCheck = this.time;
            const chance = { facil: 0.012, medio: 0.007, dificil: 0.004 }[this.opts.difficulty] ?? 0.007;
            if (Math.random() < chance) {
                // a traseira escapa e o carro sai para o lado de fora da curva (onde fica o muro)
                const out = tr.curv[(i + 30) % tr.n] > 0 ? -1 : 1, dir = Math.random() < 0.5 ? -1 : 1;
                if (this.moto) c.fallDown(-out);   // moto: erro na entrada da curva é queda
                else { c.r += dir * (0.8 + Math.random() * 0.6); c.vy += out * (2 + Math.random() * 3); c.spinOutT = 1.2 + Math.random() * 0.7; }
                e.mistakeT = this.time;
                if (!this.moto) this.events.push({ type: 'rodada', entity: e });
            }
        }
        return cmd;
    }
    // abandono sem batida (quebra): o carro fica parado fora do traçado
    retire(e, reason) {
        if (e.out) return;
        e.out = reason; e.outT = this.time; e.outProgress = e.progress; e.failing = null; e.boxReq = false;
        this.events.push({ type: 'abandono', entity: e, reason });
    }

    // acidente grave: dano irrecuperável, piloto atendido pelo resgate, bandeira amarela no trecho
    wreck(e, v, w) {
        const d = e.car.dmg;
        e.out = 'acidente'; e.outT = this.time; e.outProgress = e.progress; e.boxReq = false;
        d.front = 1; d.rear = Math.max(d.rear, 0.7); d.engine = Math.max(d.engine, 0.5);
        const side = w.nl > 0 ? 0 : 1; d.susp[side] = 1; d.susp[side + 2] = 1; d.flat[side] = true; d.flat[side + 2] = true;
        // o quanto o carro capota e gira (para o desenho): mais forte, mais espetacular
        const sev = Math.min(1, (v - 24) / 30);
        e.crash = { v, sev, flip: sev > 0.45 && Math.random() < (sev > 0.7 ? 0.85 : 0.6), rollDir: w.nl > 0 ? -1 : 1, spin: (Math.random() < 0.5 ? -1 : 1) * (2 + 4 * sev), lostWheels: [side, side + 2] };
        e.car.r += e.crash.spin;
        if (this.moto) { e.car.fallDown(e.crash.rollDir, 3); e.car.fall.out = true; e.crash.flip = false; e.crash.lostWheels = []; }
        this.yellow = { idx: e.idx, s: e.s, until: this.time + 30, entity: e };
        this.events.push({ type: 'acidente', entity: e, v });
    }

    // aderência que o carro tem agora (pista, composto e desgaste) — o adversário dosa o ritmo por ela
    effGrip(e) {
        const c = e.car, w = c.tires.reduce((s, t) => s + t.wear, 0) / 4, d = c.dmg;
        // carro danificado: o adversário tira o pé (suspensão torta, pneu furado, asas quebradas)
        const dm = (1 - 0.2 * Math.max(...d.susp)) * (d.flat.some(Boolean) ? 0.55 : 1) * (1 - 0.12 * d.rear) * (1 - 0.08 * d.front);
        return this.grip * tyreMul(c.compound, this.grip) * wearGrip(w) * dm;
    }
    // pneu sugerido para o resto da corrida
    suggestCompound(e) {
        if (this.weather === 'chuva') return 'chuva';
        const rem = this.mode === 'corrida' ? this.opts.laps - Math.max(1, e.lap) : 99;
        return rem <= 3 ? 'macio' : rem <= 6 ? 'medio' : 'duro';
    }
    aiStrategy(e) {
        if (this.moto) {   // na moto não há troca de pneus programada: só para quem está danificado
            const dm = e.car.dmg;
            if (this.mode === 'corrida' && !e.boxReq && !e.pit && !e.finished && !e.car.fall && e.lap >= 1 && this.opts.laps - e.lap >= 1 && (dm.front > 0.55 || Math.max(...dm.susp) > 0.5)) { e.boxReq = true; e.nextCompound = this.suggestCompound(e); }
            return;
        }
        if (this.mode !== 'corrida' || e.boxReq || e.pit || e.finished || e.lap < 1) return;
        const w = Math.max(...e.car.tires.map((t) => t.wear));
        const rem = this.opts.laps - e.lap;   // voltas completas depois desta
        // para quando o pneu está no fim e ainda falta corrida (ou se está no pneu errado para o clima)
        const wrong = (this.weather === 'chuva') !== (e.car.compound === 'chuva');
        // projeta o desgaste até a bandeirada: se o pneu não chega inteiro, para (não antes da metade da vida)
        const perLap = w / Math.max(0.5, e.lap - 1 + e.s / this.track.length);
        const dd = e.car.dmg;
        if (rem >= 1 && (dd.front > 0.35 || dd.rear > 0.4 || Math.max(...dd.susp) > 0.4 || dd.flat.some(Boolean))) { e.boxReq = true; e.nextCompound = this.suggestCompound(e); return; }
        if (rem >= 1 && ((w > 0.45 && w + perLap * (rem + 0.6) > 0.88) || w > 0.8 || wrong)) { e.boxReq = true; e.nextCompound = this.suggestCompound(e); }
    }
    // carro na faixa dos boxes: andando sozinho a 80 km/h, parada e troca de pneus, saída
    pitStep(e) {
        const tr = this.track, L = tr.length, P = this.pitLane, p = e.pit, car = e.car;
        const dist = (from, to) => { let d = to - from; if (d < -L / 2) d += L; if (d > L / 2) d -= L; return d; };
        const smooth = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
        p.t += DT;
        let lat;
        if (p.phase === 'entrada') {
            p.v = Math.max(P.speed, p.v - 22 * DT);
            lat = p.lat0 + (P.lat - p.lat0) * smooth(dist(P.entry, p.s) / (P.lane - P.entry));
            if (dist(P.lane, p.s) >= 0) p.phase = 'faixa';
        } else if (p.phase === 'faixa') {
            const box = P.boxOf(e.driver.team), toBox = dist(p.s, box);
            p.v = Math.min(P.speed, Math.sqrt(Math.max(0, 2 * 9 * toBox)));
            lat = P.lat + (P.boxLat - P.lat) * smooth(1 - toBox / 14);   // entra na vaga nos últimos 14 m
            if (toBox < 0.3) {
                const d = car.dmg;   // consertos aumentam a parada: asa dianteira, asa traseira, suspensão
                p.phase = 'parado'; p.v = 0; p.t = 0;
                p.stopT = 2.4 + Math.random() * 0.8 + (d.front > 0.05 ? 3.5 : 0) + (d.rear > 0.05 ? 4 : 0) + (Math.max(...d.susp) > 0.05 ? 6 : 0);
            }
        } else if (p.phase === 'parado') {
            p.v = 0; lat = P.boxLat;
            if (p.t >= p.stopT) {
                const comp = e.nextCompound || this.suggestCompound(e);
                car.changeTires(comp); car.repair(); e.pitStops++;
                this.events.push({ type: 'box-troca', entity: e, stop: p.stopT, compound: comp });
                p.phase = 'saida'; e.nextCompound = null;
            }
        } else if (p.phase === 'saida') {
            p.v = Math.min(P.speed, p.v + 9 * DT);
            lat = P.boxLat + (P.lat - P.boxLat) * smooth(dist(P.boxOf(e.driver.team), p.s) / 14);   // sai da vaga para a faixa
            if (dist(P.laneEnd, p.s) >= 0) { p.phase = 'volta'; p.latFrom = P.lat; }
        } else {
            p.v = Math.min(45, p.v + 9 * DT);
            const u = dist(P.laneEnd, p.s) / (P.exit - P.laneEnd);
            const i = Math.round(p.s / 2) % tr.n;
            lat = p.latFrom + (tr.lineOff[i] - p.latFrom) * smooth(u);
            if (u >= 1) {
                // devolve o carro para a física
                e.pit = null; e.safeT = this.time;   // saindo dos boxes devagar
                car.vx = p.v; car.vy = 0; car.r = 0; car.gear = 3;
                this.events.push({ type: 'box-saida', entity: e });
                return;
            }
        }
        p.s = ((p.s + p.v * DT) % L + L) % L;
        const f = p.s / 2, i0 = Math.floor(f) % tr.n, i1 = (i0 + 1) % tr.n, a = f - Math.floor(f);
        const cx = tr.x[i0] + (tr.x[i1] - tr.x[i0]) * a, cz = tr.z[i0] + (tr.z[i1] - tr.z[i0]) * a;
        car.x = cx + tr.leftX(i0) * lat; car.z = cz + tr.leftZ(i0) * lat; car.yaw = tr.heading[i0];
        car.vx = p.v; car.vy = 0; car.r = 0; car.ay = 0; car.lat = 0; car.steer = 0; car.steerAngle = 0; car.drs = false;
        car.gear = p.v < 1 ? 1 : Math.min(4, 1 + Math.floor(p.v / 8)); car.rpm = p.v < 1 ? 4200 : 6500 + p.v * 120;
    }

    crossLine(e, tc) {
        if (e.lap > 0 && !e.finished) {
            const time = tc - e.lapStart;
            const splits = e.splits.slice();
            splits[2] = splits[0] != null && splits[1] != null ? time - splits[0] - splits[1] : null;   // terceiro setor = o que falta
            const valid = !e.invalid && splits[0] != null && splits[1] != null;
            e.lastLap = time;
            if (valid && (e.bestLap == null || time < e.bestLap)) e.bestLap = time;
            this.events.push({ type: 'volta', entity: e, time, valid, splits });
        }
        // tráfego da classificação: volta lançada (no limite) e volta de resfriamento, alternadas
        if (e.traffic && e.ai) { const push = (e.lap + 1) % 2 === 1; e.ai.pace = e.ai.basePace * (push ? 1 : 0.74); e.coolLap = !push; }
        e.lap++;
        e.lapStart = tc; e.splits = []; e.invalid = false;
        if (this.mode === 'corrida' && !e.finished && (e.lap > this.opts.laps || (this.checkered && e.lap > 1))) {
            e.finished = true; e.finishTime = tc; e.finishLaps = e.lap - 1;   // voltas completas (quem levou volta termina com menos)
            if (!this.checkered) { this.checkered = true; this.events.push({ type: 'bandeirada', entity: e }); }
            this.events.push({ type: 'chegada', entity: e });
        }
    }

    autopilot(e) {
        const tr = this.track, car = e.car, v = car.speed, i = e.idx;
        const la = Math.round((7 + v * 0.42) / STEP), j = (i + la) % tr.n;
        const [fx, fz] = car.forward(), [lx, lz] = car.left();
        const dx = tr.lineX[j] - car.x, dz = tr.lineZ[j] - car.z;
        const ang = Math.atan2(dx * lx + dz * lz, dx * fx + dz * fz);
        const target = Math.min(...[0, 4, 8, 12, 16, 20].map((k) => tr.refSpeed[(i + Math.round(v * (0.12 / this.grip)) + k) % tr.n])) * 0.97 * Math.sqrt(this.grip);
        return { ai: true, steer: car.moto ? car.steerFor(ang, Math.hypot(dx, dz)) : Math.max(-1, Math.min(1, -ang * 2.4)), throttle: v < target ? Math.min(1, (target - v) * 0.35 + 0.35) : 0, brake: v > target + 1.2 ? Math.min(1, (v - target) * 0.22) : 0, drs: true };
    }
}
