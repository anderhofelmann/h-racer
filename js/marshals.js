// H-Racer — postos de fiscais de bandeira: agitam verde, amarela, branca, azul, preta e quadriculada
// conforme o que acontece na corrida. Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { STEP } from './track.js';

function checkerTex() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x.fillRect(i * 8, j * 8, 8, 8); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
}
const COLORS = { verde: 0x19c45a, amarela: 0xffd21f, branca: 0xf4f4f4, azul: 0x1f6fff, preta: 0x111111 };
export const FLAG_NAMES = { verde: 'BANDEIRA VERDE', amarela: 'BANDEIRA AMARELA', branca: 'BANDEIRA BRANCA · resgate na pista', azul: 'BANDEIRA AZUL · deixe o líder passar', preta: 'BANDEIRA PRETA', quadriculada: 'BANDEIRA QUADRICULADA' };

export class Marshals {
    constructor(scene, track) {
        this.track = track; this.posts = []; this.t = 0;
        const N = track.n, L = track.length;
        const cabinM = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.6 }), roofM = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.6 });
        const suitM = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.7 }), headM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), poleM = new THREE.MeshStandardMaterial({ color: 0x333333 });
        const ck = checkerTex();
        const make = (s, side, isLine) => {
            const i = ((Math.round(s / STEP) % N) + N) % N;
            // na linha de chegada o fiscal fica colado na pista, numa plataforma alta; nos outros postos, atrás do muro
            const lat = isLine ? side * (track.width / 2 + 2.2) : side * (track.barrierAt(i, side) + 1.6);
            const g = new THREE.Group();
            if (!isLine) {
                const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.6), cabinM); cab.position.set(side * 1.3, 1.1, 0); g.add(cab);
                const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 1.9), roofM); roof.position.set(side * 1.3, 2.3, 0); g.add(roof);
            }
            // fiscal de macacão laranja
            const up = isLine ? 2.4 : 0;   // altura da plataforma da chegada
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.2, 8), suitM); body.position.y = 0.9 + up; g.add(body);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), headM); head.position.y = 1.65 + up; g.add(head);
            if (isLine) {
                const plat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 2.2), cabinM); plat.position.y = up; g.add(plat);
                for (const [px, pz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, up, 6), poleM); leg.position.set(px, up / 2, pz); g.add(leg); }
                const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), roofM); rail.position.set(0, up + 1.0, -1.05); g.add(rail);
            }
            // braço com a bandeira: gira no ombro para agitar
            const arm = new THREE.Group(); arm.position.set(0, 1.4 + up, 0); g.add(arm);
            // bandeira: grande na chegada (3 × 2 m), normal nos postos
            const fw = isLine ? 3.0 : 1.5, fh = isLine ? 2.0 : 1.0, pl = isLine ? 3.0 : 1.9;
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(isLine ? 0.04 : 0.025, isLine ? 0.04 : 0.025, pl, 6), poleM); pole.position.y = pl / 2; arm.add(pole);
            const flagM = new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.DoubleSide });   // sem sombra escura: bandeira sempre bem visível
            const flag = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh, 10, 2), flagM); flag.position.set(fw / 2 + 0.03, pl - fh / 2, 0); arm.add(flag);
            arm.rotation.z = 2.75;   // parado: bandeira abaixada, segura na mão
            // painel luminoso (LED) no alto de um poste, acima do muro: pisca a cor da bandeira, bem visível de longe
            let led = null;
            if (!isLine) {
                const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), poleM); mast.position.set(-side * 0.9, 2.1, 0); g.add(mast);
                const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.25), poleM); box.position.set(-side * 0.9, 4.6, 0); g.add(box);
                led = new THREE.MeshBasicMaterial({ color: 0x15181d });
                const face = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.28), led); face.position.set(-side * 0.9, 4.6, 0.14); g.add(face);
            }
            g.position.set(track.x[i] + track.leftX(i) * lat, track.heightAt(i, lat), track.z[i] + track.leftZ(i) * lat);
            g.rotation.y = track.heading[i] + Math.PI;   // de frente para quem vem
            g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
            scene.add(g);
            this.posts.push({ s: i * STEP, i, g, arm, flag, flagM, ck, led, cur: null, isLine, phase: Math.random() * 6 });
            this.idleLook(this.posts[this.posts.length - 1]);
        };
        // fiscais extras para carro parado/batido na pista: uma fila na beira da pista a partir de 5 s antes do local
        this.pool = [];
        for (let k = 0; k < 14; k++) {
            const g = new THREE.Group();
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.2, 8), suitM); body.position.y = 0.9; g.add(body);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), headM); head.position.y = 1.65; g.add(head);
            const fm = new THREE.MeshBasicMaterial({ color: COLORS.amarela, side: THREE.DoubleSide });
            const arms = [1, -1].map((sx) => {
                const arm = new THREE.Group(); arm.position.set(sx * 0.25, 1.4, 0); g.add(arm);
                const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.0, 6), poleM); pole.position.y = 1.0; arm.add(pole);
                const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5, 8, 2), fm); flag.position.set(sx * 1.13, 1.3, 0); arm.add(flag);
                return { arm, flag, sx };
            });
            g.visible = false; g.traverse((m) => { if (m.isMesh) m.castShadow = true; }); scene.add(g);
            this.pool.push({ g, arms, phase: Math.random() * 6 });
        }
        // posto na linha de chegada (bandeira quadriculada e verde da largada), do lado oposto aos boxes
        make(0, track.pitSide, true);   // como nas corridas de verdade: do lado dos boxes, bem na linha
        // postos a cada ~320 m, do lado de fora da curva que vem
        for (let s = 160; s < L - 120; s += 320) { const i = Math.round(s / STEP) % N; const side = track.curv[(i + 50) % N] > 0 ? -1 : 1; make(s, side, false); }
    }
    // bandeira abaixada, enrolada, na cor que o posto mais usa (linha: quadriculada; outros: amarela)
    idleLook(p) {
        if (p.isLine) { p.flagM.map = p.ck; p.flagM.color.setHex(0xffffff); } else { p.flagM.map = null; p.flagM.color.setHex(COLORS.amarela); }
        p.flagM.needsUpdate = true; p.flag.scale.set(0.45, 0.5, 1); p.arm.rotation.z = 2.75; p.flag.rotation.y = 0;
        const pos = p.flag.geometry.attributes.position; for (let v = 0; v < pos.count; v++) pos.setZ(v, 0); pos.needsUpdate = true;
    }
    // carros que são perigo na pista: parados, muito lentos, atravessados, quebrados ou acidentados (até o resgate tirar)
    hazards(race) {
        const tr = this.track, half = tr.width / 2, out = [];
        if (!race || race.phase !== 'running') return out;
        for (const e of race.entities) {
            if (e.finished || e.pit) continue;
            const c = e.car, onTrack = Math.abs(e.lat) < half + 1.5;
            let dy = c.yaw - tr.heading[e.idx]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
            const sideways = Math.abs(dy) > 0.6 && Math.abs(dy) < Math.PI - 0.6;
            let why = null;
            if (e.out) { if (race.time - e.outT < (e.out === 'acidente' ? 26 : onTrack ? 30 : 12)) why = e.out === 'acidente' ? 'acidente' : 'parado'; }
            else if (e.failing) why = 'lento';
            else if (e.lap >= 1 && race.time > 8 && (c.speed < 12 || (sideways && c.speed < 40))) why = sideways ? 'atravessado' : 'parado';
            else if (e.mistakeT != null && race.time - e.mistakeT < 4) why = 'rodou';
            // onde está: lado da pista e por onde passar
            const where = Math.abs(e.lat) < 1.5 ? 'meio' : e.lat > 0 ? 'esquerda' : 'direita';
            if (why) out.push({ e, why, onTrack, where, pass: where === 'esquerda' ? 'direita' : where === 'direita' ? 'esquerda' : (e.lat > 0 ? 'direita' : 'esquerda') });
        }
        return out;
    }
    // perigo mais próximo à frente do jogador (até 600 m)
    hazardAhead(race) {
        const pl = race && race.player; if (!pl || pl.out || pl.finished) return null;
        let best = null, bd = 600;
        for (const h of this.hazards(race)) { if (h.e === pl) continue; const d = this.ahead(pl.s, h.e.s); if (d < bd) { bd = d; best = { ...h, dist: d }; } }
        return best;
    }
    // distância de a até b no sentido da corrida
    ahead(a, b) { const L = this.track.length; return ((b - a) % L + L) % L; }
    // qual bandeira cada posto mostra agora
    update(dt, race, rescue, forced) {
        this.t += dt;
        const L = this.track.length, want = new Map(), set = (p, f) => { const pri = ['verde', 'azul', 'amarela', 'branca', 'preta', 'quadriculada']; if (!want.has(p) || pri.indexOf(f) > pri.indexOf(want.get(p))) want.set(p, f); };
        const line = this.posts[0];
        if (race) {
            const pl = race.player;
            if (race.mode === 'corrida' && race.phase === 'running' && race.time < 6) set(line, 'verde');
            // quadriculada: já com o líder chegando na última volta (o vencedor vê a bandeira), e depois para todos
            const leader = race.entities.reduce((b, e) => (!e.out && (!b || e.progress > b.progress) ? e : b), null);
            const lastLap = race.mode === 'corrida' && leader && race.opts && leader.lap === race.opts.laps && L - leader.s < 400;
            if (race.checkered || lastLap) set(line, 'quadriculada');
            // amarela: nos postos até 450 m antes do acidente/carro parado e no próprio trecho
            const yellowAt = this.hazards(race).map((h) => h.e.s);
            if (race.yellow && race.time < race.yellow.until) yellowAt.push(race.yellow.s);
            for (const ys of yellowAt) for (const p of this.posts) { const d = this.ahead(p.s, ys); if (d < 450 || d > L - 60) set(p, 'amarela'); }
            // verde por alguns segundos onde a amarela acabou de sair
            for (const p of this.posts) if (p.cur === 'amarela' && !want.has(p)) { p.greenUntil = this.t + 5; }
            for (const p of this.posts) if (p.greenUntil > this.t && !want.has(p)) set(p, 'verde');
            // branca: viatura do resgate na pista
            if (rescue) for (const j of rescue.jobs) if (!j.done && j.g.visible) for (const p of this.posts) { const d = this.ahead(p.s, j.s0); if (d < 350) set(p, 'branca'); }
            if (pl && !pl.out && !pl.finished) {
                // posto mais próximo à frente do jogador
                let next = null, nd = 1e9; for (const p of this.posts) { const d = this.ahead(pl.s, p.s); if (d < nd) { nd = d; next = p; } }
                // azul: o líder (ou alguém com uma volta a mais) chegando por trás
                const lapper = race.entities.some((e) => e !== pl && !e.out && e.progress - pl.progress > L - 160 && e.progress - pl.progress < L);
                if (lapper && next && nd < 400) set(next, 'azul');
            }
            if (pl && pl.out === 'desclassificado') { let best = null, bd = 1e9; for (const p of this.posts) { const d = this.ahead(pl.s, p.s); if (d < bd) { bd = d; best = p; } } if (best) set(best, 'preta'); }
        }
        if (forced) for (const [k, f] of Object.entries(forced)) if (this.posts[k]) want.set(this.posts[k], f);   // replay
        // fila de fiscais com amarela antes de cada carro parado/batido na pista (até 2 perigos ao mesmo tempo)
        {
            const tr = this.track, N = tr.n, spots = [];
            // na pista: 4 fiscais desde 5 s antes (o mais próximo com duas bandeiras); fora da pista, perto dela:
            // 2 fiscais com uma bandeira desde 3 s antes; longe da pista: só a bandeira do posto
            const near = (h) => h.onTrack || Math.abs(h.e.lat) < tr.width / 2 + 9;
            const hz = race ? this.hazards(race).filter(near) : [];
            const ahead = this.hazardAhead(race);
            if (ahead) hz.sort((a, b) => (a.e === ahead.e ? -1 : b.e === ahead.e ? 1 : 0));
            for (const h of hz.slice(0, 2)) {
                const at = h.onTrack ? [0.4, 1.9, 3.4, 5.0] : [0.9, 2.8];
                let i = ((Math.round(h.e.s / STEP) % N) + N) % N, t = 0, k = 0;
                const side = h.where === 'direita' ? -1 : h.where === 'esquerda' ? 1 : (h.e.lat >= 0 ? 1 : -1);
                // anda para trás pela pista somando o tempo de trajeto na velocidade de referência
                while (k < at.length && t < 6) {
                    if (t >= at[k]) { spots.push({ i, side, double: h.onTrack && k === 0 }); k++; }
                    i = (i - 1 + N) % N; t += STEP / Math.max(20, tr.refSpeed[i]);
                }
            }
            this.pool.forEach((m, k) => {
                const sp = spots[k];
                m.g.visible = !!sp;
                if (!sp) return;
                const lat = sp.side * Math.min(tr.width / 2 + 2.4, tr.barrierAt(sp.i, sp.side) - 0.6);
                m.g.position.set(tr.x[sp.i] + tr.leftX(sp.i) * lat, tr.heightAt(sp.i, lat), tr.z[sp.i] + tr.leftZ(sp.i) * lat);
                m.g.rotation.y = tr.heading[sp.i] + Math.PI;
                m.phase += dt * 10;
                m.arms.forEach(({ arm, flag, sx }, a) => {
                    arm.visible = a === 0 || sp.double;   // dupla amarela perto do local
                    arm.rotation.z = sx * (0.5 + Math.sin(m.phase + a * Math.PI) * 0.75);
                    const pos = flag.geometry.attributes.position, w = 2.2;
                    for (let v = 0; v < pos.count; v++) { const x = pos.getX(v) * sx; pos.setZ(v, Math.sin(x / w * 6 + m.phase * 2) * 0.12 * (x / w + 0.5)); }
                    pos.needsUpdate = true;
                });
            });
        }
        for (const p of this.posts) {
            const f = want.get(p) || null;
            if (f !== p.cur) {
                p.cur = f;
                if (!f) this.idleLook(p);
                else {
                    p.flag.scale.set(1, 1, 1);
                    if (f === 'quadriculada') { p.flagM.map = p.ck; p.flagM.color.setHex(0xffffff); }
                    else { p.flagM.map = null; p.flagM.color.setHex(COLORS[f]); }
                    p.flagM.needsUpdate = true;
                }
            }
            // painel luminoso: pisca a cor da bandeira (2 vezes por segundo); apagado sem bandeira
            if (p.led) { const on = f && f !== 'quadriculada' && Math.floor(this.t * 4) % 2 === 0; p.led.color.setHex(on ? COLORS[f] : 0x15181d); }
            if (f) {
                p.phase += dt * (f === 'quadriculada' || f === 'amarela' ? 9 : 6);
                // agita de um lado para o outro por cima da pista; a quadriculada com movimento bem amplo
                const amp = p.isLine ? 1.05 : 0.75;
                p.arm.rotation.z = (p.isLine ? -0.1 : -0.3) + Math.sin(p.phase) * amp;
                p.flag.rotation.y = Math.sin(p.phase * 1.7) * 0.4;
                // o tecido ondula
                const pos = p.flag.geometry.attributes.position, w = p.flag.geometry.parameters.width;
                for (let v = 0; v < pos.count; v++) { const x = pos.getX(v); pos.setZ(v, Math.sin(x / w * 6 + p.phase * 2.2) * 0.12 * (x / w + 0.5)); }
                pos.needsUpdate = true;
            }
        }
        return want;
    }
    // bandeira que o jogador está vendo (posto até 300 m à frente)
    flagFor(race) {
        const pl = race && race.player; if (!pl) return null;
        let best = null, bd = 1e9;
        for (const p of this.posts) { if (!p.cur) continue; const d = this.ahead(pl.s, p.s); if (d < 300 && d < bd) { bd = d; best = p.cur; } }
        return best;
    }
}
