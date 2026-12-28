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
            const lat = side * (track.barrierAt(i, side) + (isLine ? 1.2 : 1.6));
            const g = new THREE.Group();
            if (!isLine) {
                const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.6), cabinM); cab.position.set(side * 1.3, 1.1, 0); g.add(cab);
                const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 1.9), roofM); roof.position.set(side * 1.3, 2.3, 0); g.add(roof);
            }
            // fiscal de macacão laranja
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.2, 8), suitM); body.position.y = 0.9 + (isLine ? 1.2 : 0); g.add(body);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), headM); head.position.y = 1.65 + (isLine ? 1.2 : 0); g.add(head);
            if (isLine) { const plat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), cabinM); plat.position.y = 0.6; g.add(plat); }
            // braço com a bandeira: gira no ombro para agitar
            const arm = new THREE.Group(); arm.position.set(0, 1.4 + (isLine ? 1.2 : 0), 0); g.add(arm);
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6), poleM); pole.position.y = 0.7; arm.add(pole);
            const flagM = new THREE.MeshStandardMaterial({ color: 0xffd21f, side: THREE.DoubleSide, roughness: 0.8 });
            const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.62, 6, 1), flagM); flag.position.set(0.47, 1.15, 0); arm.add(flag);
            arm.visible = false;
            g.position.set(track.x[i] + track.leftX(i) * lat, track.heightAt(i, lat), track.z[i] + track.leftZ(i) * lat);
            g.rotation.y = track.heading[i] + Math.PI;   // de frente para quem vem
            g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
            scene.add(g);
            this.posts.push({ s: i * STEP, i, g, arm, flag, flagM, ck, cur: null, isLine, phase: Math.random() * 6 });
        };
        // posto na linha de chegada (bandeira quadriculada e verde da largada), do lado oposto aos boxes
        make(4, -track.pitSide, true);
        // postos a cada ~320 m, do lado de fora da curva que vem
        for (let s = 160; s < L - 120; s += 320) { const i = Math.round(s / STEP) % N; const side = track.curv[(i + 50) % N] > 0 ? -1 : 1; make(s, side, false); }
    }
    // distância de a até b no sentido da corrida
    ahead(a, b) { const L = this.track.length; return ((b - a) % L + L) % L; }
    // qual bandeira cada posto mostra agora
    update(dt, race, rescue) {
        this.t += dt;
        const L = this.track.length, want = new Map(), set = (p, f) => { const pri = ['verde', 'azul', 'amarela', 'branca', 'preta', 'quadriculada']; if (!want.has(p) || pri.indexOf(f) > pri.indexOf(want.get(p))) want.set(p, f); };
        const line = this.posts[0];
        if (race && race.mode === 'corrida') {
            const pl = race.player;
            if (race.phase === 'running' && race.time < 6) set(line, 'verde');
            if (race.checkered) set(line, 'quadriculada');
            // amarela: nos postos até 450 m antes do acidente/carro parado e no próprio trecho
            const yellowAt = [];
            if (race.yellow && race.time < race.yellow.until) yellowAt.push(race.yellow.s);
            for (const e of race.entities) if ((e.out && race.time - e.outT < 40) || e.failing || (e.mistakeT != null && race.time - e.mistakeT < 5)) yellowAt.push(e.s);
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
        for (const p of this.posts) {
            const f = want.get(p) || null;
            if (f !== p.cur) {
                p.cur = f; p.arm.visible = !!f;
                if (f === 'quadriculada') { p.flagM.map = p.ck; p.flagM.color.setHex(0xffffff); }
                else if (f) { p.flagM.map = null; p.flagM.color.setHex(COLORS[f]); }
                p.flagM.needsUpdate = true;
            }
            if (f) { p.phase += dt * (f === 'quadriculada' || f === 'amarela' ? 9 : 6); p.arm.rotation.z = -0.3 + Math.sin(p.phase) * 0.75; p.flag.rotation.y = Math.sin(p.phase * 1.7) * 0.4; }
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
