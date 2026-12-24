// H-Racer — carro de fórmula em 3D, montado com formas simples
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
//
// Eixos do carro: +z para a frente, +x para a esquerda, +y para cima; origem no centro de massa.
import * as THREE from './vendor/three.module.min.js';
import { SPEC, COMPOUNDS } from './physics.js';

// caixa afinada: largura/altura atrás (z-) e na frente (z+)
function taper(wB, hB, wF, hF, len, dropF = 0) {
    const g = new THREE.BoxGeometry(1, 1, len);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const front = p.getZ(i) > 0;
        p.setX(i, p.getX(i) * (front ? wF : wB));
        p.setY(i, p.getY(i) * (front ? hF : hB) - (front ? dropF : 0));
    }
    g.computeVertexNormals();
    return g;
}

// forma lisa "puxada" ao longo do carro: seções arredondadas (superelipse) com transição suave
// secs: [{ z, w, h, y }] da frente para trás; x0 desloca para o lado (laterais)
function loft(secs, { x0 = 0, n = 2.8, seg = 22, sub = 6 } = {}) {
    const cr = (a, b, c, d, u) => 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    const rings = [];
    for (let i = 0; i < secs.length - 1; i++) {
        const s0 = secs[Math.max(0, i - 1)], s1 = secs[i], s2 = secs[i + 1], s3 = secs[Math.min(secs.length - 1, i + 2)];
        for (let k = 0; k < sub; k++) {
            const u = k / sub;
            rings.push({ z: s1.z + (s2.z - s1.z) * u, w: Math.max(0.01, cr(s0.w, s1.w, s2.w, s3.w, u)), h: Math.max(0.01, cr(s0.h, s1.h, s2.h, s3.h, u)), y: cr(s0.y, s1.y, s2.y, s3.y, u) });
        }
    }
    rings.push(secs[secs.length - 1]);
    const pos = [], idx = [];
    const e = 2 / n;
    for (const r of rings) for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(x0 + (r.w / 2) * Math.sign(c) * Math.abs(c) ** e, r.y + (r.h / 2) * Math.sign(s) * Math.abs(s) ** e, r.z);
    }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
        const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
        idx.push(a, c, b, b, c, d);
    }
    // tampas nas pontas
    for (const [ri, flip] of [[0, false], [rings.length - 1, true]]) {
        const ci = pos.length / 3; pos.push(x0, rings[ri].y, rings[ri].z);
        for (let j = 0; j < seg; j++) { const a = ri * seg + j, b = ri * seg + (j + 1) % seg; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

// pneu com ombro arredondado (torneado)
function tireGeometry(r, w) {
    const pts = [];
    const sh = Math.min(0.06, w * 0.18);
    pts.push(new THREE.Vector2(r * 0.6, -w / 2));
    for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.sin(a) * sh, -w / 2 + sh - Math.cos(a) * sh)); }
    for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, w / 2 - sh + Math.sin(a) * sh)); }
    pts.push(new THREE.Vector2(r * 0.6, w / 2));
    return new THREE.LatheGeometry(pts, 32);
}

// Patrocinadores: painéis desenhados num canvas (com o logo, quando existe a imagem)
const sponsorCache = new Map();
function sponsorTexture(id) {
    if (sponsorCache.has(id)) return sponsorCache.get(id);
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const text = (t, bg, fg, sub) => {
        x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
        x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = `italic 800 ${sub ? 70 : 82}px "Barlow Condensed", Arial, sans-serif`; x.fillText(t, 256, sub ? 54 : 66);
        if (sub) { x.font = '600 22px Inter, Arial, sans-serif'; x.globalAlpha = 0.8; x.fillText(sub, 256, 104); x.globalAlpha = 1; }
        tex.needsUpdate = true;
    };
    const logo = (src, bg, pad) => {
        x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
        const im = new Image();
        im.onload = () => {
            x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
            const k = Math.min((512 - pad * 2) / im.width, (128 - pad * 2) / im.height), w = im.width * k, h = im.height * k;
            x.drawImage(im, (512 - w) / 2, (128 - h) / 2, w, h); tex.needsUpdate = true;
        };
        im.src = src;
    };
    if (id === 'casas') { text('CASAS CURITIBA', '#FFFFFF', '#6E6B57'); logo('img/patrocinadores/casas-curitiba.png', '#FFFFFF', 10); }
    else if (id === 'brise') { text('BRISE', '#243845', '#FFFFFF', 'ESQUADRIAS EM ALUMÍNIO'); logo('img/patrocinadores/brise-esquadrias.png', '#243845', 6); }
    else if (id === 'andersoft') text('ANDERSOFT', '#0D1016', '#FFFFFF', 'SOLUÇÕES PARA INTERNET');
    else if (id === 'nenhum') { x.clearRect(0, 0, 512, 128); tex.needsUpdate = true; }
    else if (id.startsWith('txt:')) text(id.slice(4).toUpperCase().slice(0, 18), '#15181D', '#FFFFFF');
    else text(id, '#15181D', '#FFFFFF');
    sponsorCache.set(id, tex);
    return tex;
}

// número em placa branca (bem visível em qualquer pintura)
function numberPlate(num, ink) {
    const c = document.createElement('canvas'); c.width = 160; c.height = 128;
    const x = c.getContext('2d');
    const draw = () => {
        x.clearRect(0, 0, 160, 128);
        x.fillStyle = '#FFFFFF'; x.beginPath(); x.roundRect(6, 6, 148, 116, 20); x.fill();
        x.fillStyle = ink; x.font = 'italic 800 100px "Barlow Condensed", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(String(num), 80, 70);
        t.needsUpdate = true;
    };
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    draw();
    if (document.fonts) document.fonts.ready.then(draw);   // redesenha quando a fonte do jogo carregar
    return t;
}

function numberTexture(num, bg, fg) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 128, 128);
    x.fillStyle = fg; x.font = 'italic 800 96px "Barlow Condensed", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(num), 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export function createCar(opts = {}) {
    const paint = new THREE.Color(opts.paint || '#E9EDF3');
    const accentC = new THREE.Color(opts.accent || '#FF6A2B');
    const ghost = !!opts.ghost;
    const mk = (color, rough = 0.45, metal = 0.1) => new THREE.MeshStandardMaterial({
        color, roughness: rough, metalness: metal, transparent: ghost, opacity: ghost ? 0.33 : 1, depthWrite: !ghost,
    });
    // pintura com verniz (reflexo brilhante por cima da cor)
    const paintMat = ghost ? mk(paint, 0.35, 0.25) : new THREE.MeshPhysicalMaterial({ color: paint, roughness: 0.32, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.07 });
    const M = { paint: paintMat, accent: mk(accentC, 0.35, 0.2), carbon: mk(0x15181d, 0.6, 0.2), tire: mk(0x111215, 0.9, 0), rim: mk(0x2c3038, 0.4, 0.7), metal: mk(0x8a9099, 0.35, 0.8), red: mk(0xff2222, 0.4, 0) };
    if (ghost) for (const m of Object.values(M)) { m.color.lerp(new THREE.Color(0x9fd8ff), 0.6); m.emissive = new THREE.Color(0x163a55); }

    const root = new THREE.Group();          // posição e direção (yaw)
    const body = new THREE.Group();          // balanço da carroceria (rolagem e arfagem)
    root.add(body);
    // peças da asa dianteira por lado (1 = esquerda, -1 = direita): caem conforme o dano
    const wing = { 1: { tip: [], flap: [], main: [] }, '-1': { tip: [], flap: [], main: [] } };
    const W = (m, s, kind) => { wing[s > 0 ? 1 : '-1'][kind].push(m); return m; };
    // asa traseira: flap de cima, placas laterais (por lado) e plano principal
    const rwing = { flap: [], tip1: [], tip2: [], main: [] };
    const RW = (m, kind) => { rwing[kind].push(m); return m; };
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !ghost; m.receiveShadow = false; parent.add(m); return m; };


    // ── visual "Fórmula moderna": bico longo, asa dianteira de vários planos, laterais com recorte,
    //    assoalho largo, barbatana, asa traseira grande e calotas nas rodas ──
    function tube(p1, p2, r, mat) {
        const a = new THREE.Vector3(...p1), b2 = new THREE.Vector3(...p2), d = b2.clone().sub(a);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), mat);
        m.position.copy(a).add(b2).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        m.castShadow = !ghost; body.add(m); return m;
    }
    function buildModern(sharp = false) {
        const LN = sharp ? 7 : 2.8;   // anguloso: seções quase retangulares
        // assoalho largo e preto, mais estreito na frente, com o difusor atrás
        add(taper(1.96, 0.04, 1.2, 0.04, 3.2), M.carbon, 0, 0.065, -0.45);
        for (const s of [1, -1]) add(new THREE.BoxGeometry(0.02, 0.07, 2.4), M.carbon, s * 0.97, 0.1, -0.75);
        const dif = add(new THREE.BoxGeometry(1.0, 0.03, 0.5), M.carbon, 0, 0.16, -2.25); dif.rotation.x = 0.35;
        // corpo: bico longo e fino, monocoque alto e tampa do motor afinando até a traseira
        add(loft([
            { z: 3.22, w: 0.12, h: 0.07, y: 0.23 }, { z: 2.8, w: 0.24, h: 0.15, y: 0.3 }, { z: 2.1, w: 0.33, h: 0.22, y: 0.39 },
            { z: 1.35, w: 0.44, h: 0.32, y: 0.46 }, { z: 0.8, w: 0.6, h: 0.44, y: 0.52 }, { z: 0.15, w: 0.76, h: 0.52, y: 0.53 },
            { z: -0.35, w: 0.68, h: 0.64, y: 0.57 }, { z: -0.95, w: 0.5, h: 0.56, y: 0.55 }, { z: -1.55, w: 0.33, h: 0.4, y: 0.5 },
            { z: -2.1, w: 0.18, h: 0.22, y: 0.45 }, { z: -2.42, w: 0.1, h: 0.1, y: 0.43 },
        ], { n: LN }), M.paint, 0, 0, 0);
        // pintura: ponta do bico e "espinha" na cor de destaque por cima da tampa do motor
        add(loft([{ z: 3.26, w: 0.1, h: 0.06, y: 0.228 }, { z: 3.0, w: 0.19, h: 0.12, y: 0.265 }, { z: 2.75, w: 0.245, h: 0.155, y: 0.305 }], { n: LN }), M.accent, 0, 0, 0);
        add(loft([{ z: -0.45, w: 0.3, h: 0.05, y: 0.885 }, { z: -0.95, w: 0.3, h: 0.05, y: 0.83 }, { z: -1.55, w: 0.22, h: 0.05, y: 0.70 }, { z: -2.1, w: 0.1, h: 0.04, y: 0.556 }, { z: -2.35, w: 0.04, h: 0.03, y: 0.49 }], { n: LN }), M.accent, 0, 0, 0);
        add(loft([{ z: 2.2, w: 0.1, h: 0.03, y: 0.505 }, { z: 1.4, w: 0.14, h: 0.03, y: 0.62 }, { z: 0.95, w: 0.16, h: 0.03, y: 0.735 }], { n: LN }), M.accent, 0, 0, 0);
        // laterais com o recorte embaixo (o assoalho aparece por baixo) e a boca alta
        for (const s of [1, -1]) {
            add(loft([
                { z: 0.6, w: 0.3, h: 0.28, y: 0.47 }, { z: 0.3, w: 0.48, h: 0.32, y: 0.47 }, { z: -0.35, w: 0.44, h: 0.28, y: 0.43 },
                { z: -1.0, w: 0.3, h: 0.2, y: 0.35 }, { z: -1.65, w: 0.12, h: 0.1, y: 0.26 },
            ], { x0: s * 0.54, n: LN }), M.paint, 0, 0, 0);
            add(loft([{ z: 0.62, w: 0.22, h: 0.2, y: 0.47 }, { z: 0.58, w: 0.24, h: 0.22, y: 0.47 }], { x0: s * 0.54, n: LN }), M.carbon, 0, 0, 0);
            // faixa de destaque descendo pela lateral
            add(loft([{ z: 0.3, w: 0.36, h: 0.035, y: 0.632 }, { z: -0.35, w: 0.32, h: 0.035, y: 0.572 }, { z: -1.0, w: 0.2, h: 0.03, y: 0.452 }, { z: -1.5, w: 0.08, h: 0.02, y: 0.33 }], { x0: s * 0.54, n: LN }), M.accent, 0, 0, 0);
            // aletas do assoalho na frente das laterais
            for (let k = 0; k < 3; k++) { const f = add(new THREE.BoxGeometry(0.02, 0.16, 0.34), M.carbon, s * (0.62 + k * 0.1), 0.17, 0.95 - k * 0.06); f.rotation.y = s * 0.25; }
        }
        // entrada de ar acima do piloto (arco de proteção) e barbatana até a asa traseira
        add(loft([{ z: -0.22, w: 0.32, h: 0.3, y: 0.99 }, { z: -0.4, w: 0.3, h: 0.34, y: 0.95 }, { z: -0.8, w: 0.2, h: 0.3, y: 0.88 }, { z: -1.25, w: 0.06, h: 0.12, y: 0.78 }], { n: LN }), M.paint, 0, 0, 0);
        add(loft([{ z: -0.2, w: 0.22, h: 0.18, y: 0.99 }, { z: -0.23, w: 0.23, h: 0.19, y: 0.99 }], { n: LN }), M.carbon, 0, 0, 0);
        const fin = add(taper(0.02, 0.36, 0.02, 0.06, 1.5), M.paint, 0, 0.88, -1.55); void fin;
        // cockpit
        add(new THREE.BoxGeometry(0.44, 0.06, 0.64), M.carbon, 0, 0.79, 0.32);
        // asa dianteira: plano principal largo + três planos que sobem para fora, placas nas pontas
        for (const s of [1, -1]) W(add(new THREE.BoxGeometry(1.0, 0.025, 0.46), M.carbon, s * 0.5, 0.09, 3.02), s, 'main');
        for (const s of [1, -1]) {
            [[0.16, 2.94, -0.22, M.accent], [0.21, 2.84, -0.42, M.paint], [0.26, 2.75, -0.62, M.accent]].forEach(([y, z, rx, mat], k) => {
                const el = W(add(new THREE.BoxGeometry(0.72 - k * 0.06, 0.02, 0.2), mat, s * (0.62 + k * 0.03), y, z), s, 'flap'); el.rotation.x = rx; el.rotation.z = -s * 0.06 * (k + 1);
                if (k === 0) flaps.push(el);
            });
            W(add(new THREE.BoxGeometry(0.025, 0.3, 0.62), M.carbon, s * 1.0, 0.2, 2.9), s, 'tip');
            W(add(new THREE.BoxGeometry(0.03, 0.04, 0.62), M.accent, s * 1.0, 0.36, 2.9), s, 'tip');
            // suportes do bico até a asa
            add(new THREE.BoxGeometry(0.02, 0.14, 0.2), M.carbon, s * 0.08, 0.16, 2.98);
            // suspensão dianteira e traseira (braços e tirantes de carbono)
            const fx0 = s * 0.22, wx = s * (SPEC.trackF / 2 - 0.12);
            tube([fx0, 0.48, 1.85], [wx, 0.42, 1.62], 0.014, M.carbon); tube([fx0, 0.48, 1.35], [wx, 0.42, 1.62], 0.014, M.carbon);
            tube([fx0, 0.3, 1.9], [wx, 0.28, 1.62], 0.014, M.carbon); tube([fx0, 0.3, 1.3], [wx, 0.28, 1.62], 0.014, M.carbon);
            tube([s * 0.2, 0.56, 1.55], [wx, 0.26, 1.62], 0.012, M.carbon);
            const rx2 = s * (SPEC.trackR / 2 - 0.14);
            tube([s * 0.18, 0.44, -1.7], [rx2, 0.42, -1.98], 0.014, M.carbon); tube([s * 0.18, 0.44, -2.25], [rx2, 0.42, -1.98], 0.014, M.carbon);
            tube([s * 0.18, 0.28, -1.75], [rx2, 0.28, -1.98], 0.014, M.carbon);
        }
        // asa traseira grande: plano principal, flap, placas laterais na cor de destaque e asa de baixo
        RW(add(new THREE.BoxGeometry(1.04, 0.035, 0.36), M.carbon, 0, 0.9, -2.46), 'main');
        const up = RW(add(new THREE.BoxGeometry(1.04, 0.025, 0.22), M.paint, 0, 1.02, -2.36), 'flap'); up.rotation.x = -0.45;
        for (const s of [1, -1]) {
            RW(add(new THREE.BoxGeometry(0.025, 0.66, 0.72), M.accent, s * 0.535, 0.78, -2.42), s > 0 ? 'tip1' : 'tip2');
            RW(add(new THREE.BoxGeometry(0.03, 0.05, 0.72), M.carbon, s * 0.535, 1.12, -2.42), s > 0 ? 'tip1' : 'tip2');
        }
        add(new THREE.BoxGeometry(0.06, 0.42, 0.1), M.carbon, 0, 0.66, -2.36);
        add(new THREE.BoxGeometry(0.9, 0.03, 0.22), M.carbon, 0, 0.5, -2.5).rotation.x = -0.2;   // asa de baixo
        const ex = add(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 10), M.metal, 0, 0.47, -2.5); ex.rotation.x = Math.PI / 2;   // escapamento
        add(new THREE.BoxGeometry(0.12, 0.06, 0.03), M.red, 0, 0.36, -2.6);   // luz de chuva
        if (sharp) {
            // laterais retas com saídas de ar (venezianas), câmera em "T" no alto, difusor com aletas e luz de chuva grande
            for (const s of [1, -1]) {
                for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.012, 0.05, 0.03), M.carbon, s * 0.786, 0.5, -0.05 - k * 0.07);
                for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.2, 0.01, 0.025), M.carbon, s * 0.54, 0.614 - k * 0.012, -0.45 - k * 0.09);
                add(new THREE.BoxGeometry(0.03, 0.62, 0.05), M.carbon, s * 0.1, 0.65, -2.33);   // "pescoço de cisne" da asa
                add(new THREE.BoxGeometry(0.3, 0.18, 0.02), M.carbon, s * 0.82, 0.24, 0.7);    // defletor na frente da lateral
            }
            add(new THREE.BoxGeometry(0.04, 0.12, 0.04), M.carbon, 0, 1.2, -0.35);
            add(new THREE.BoxGeometry(0.26, 0.05, 0.06), M.carbon, 0, 1.27, -0.35);
            for (let k = -2; k <= 2; k++) add(new THREE.BoxGeometry(0.015, 0.16, 0.42), M.carbon, k * 0.18, 0.16, -2.3);
            add(new THREE.BoxGeometry(0.16, 0.12, 0.03), M.red, 0, 0.36, -2.61);
            // quarto plano na asa dianteira
            for (const s of [1, -1]) { const e4 = W(add(new THREE.BoxGeometry(0.5, 0.02, 0.16), M.paint, s * 0.7, 0.31, 2.68), s, 'flap'); e4.rotation.x = -0.8; }
        }
    }
    const flaps = [];
    const modern = opts.style === 'moderno' || opts.style === 'anguloso';
    if (!modern) {
        // assoalho e fundo plano
        add(new THREE.BoxGeometry(1.42, 0.05, 3.5), M.carbon, 0, 0.07, -0.25);
        // corpo inteiro, liso: bico, monocoque e tampa do motor numa peça só
        add(loft([
            { z: 2.98, w: 0.1, h: 0.07, y: 0.2 }, { z: 2.6, w: 0.2, h: 0.14, y: 0.24 }, { z: 2.0, w: 0.32, h: 0.24, y: 0.3 },
            { z: 1.3, w: 0.52, h: 0.36, y: 0.35 }, { z: 0.75, w: 0.74, h: 0.44, y: 0.38 }, { z: 0.05, w: 0.82, h: 0.5, y: 0.4 },
            { z: -0.55, w: 0.58, h: 0.62, y: 0.5 }, { z: -1.3, w: 0.44, h: 0.44, y: 0.48 }, { z: -2.0, w: 0.22, h: 0.22, y: 0.42 }, { z: -2.25, w: 0.12, h: 0.12, y: 0.4 },
        ]), M.paint, 0, 0, 0);
        // ponta do bico na cor de destaque
        add(loft([{ z: 3.02, w: 0.07, h: 0.05, y: 0.195 }, { z: 2.85, w: 0.14, h: 0.1, y: 0.215 }, { z: 2.62, w: 0.205, h: 0.145, y: 0.24 }]), M.accent, 0, 0, 0);
        // laterais (sidepods) arredondadas, com a boca da entrada de ar
        for (const s of [1, -1]) {
            add(loft([
                { z: 0.62, w: 0.3, h: 0.34, y: 0.31 }, { z: 0.35, w: 0.42, h: 0.4, y: 0.32 }, { z: -0.3, w: 0.4, h: 0.36, y: 0.3 },
                { z: -1.0, w: 0.26, h: 0.24, y: 0.25 }, { z: -1.6, w: 0.1, h: 0.12, y: 0.2 },
            ], { x0: s * 0.5 }), M.paint, 0, 0, 0);
            add(loft([{ z: 0.64, w: 0.22, h: 0.26, y: 0.31 }, { z: 0.6, w: 0.24, h: 0.28, y: 0.31 }], { x0: s * 0.5 }), M.carbon, 0, 0, 0);
            // faixa de destaque na lateral (carros sem patrocinador)
            if (!opts.sponsors) add(new THREE.BoxGeometry(0.012, 0.06, 0.9), M.accent, s * 0.705, 0.36, -0.05);
        }
        // entrada de ar acima do piloto
        add(loft([{ z: -0.2, w: 0.26, h: 0.22, y: 0.88 }, { z: -0.35, w: 0.3, h: 0.34, y: 0.84 }, { z: -0.75, w: 0.22, h: 0.3, y: 0.78 }, { z: -1.15, w: 0.08, h: 0.1, y: 0.72 }]), M.accent, 0, 0, 0);
        add(loft([{ z: -0.18, w: 0.18, h: 0.15, y: 0.88 }, { z: -0.21, w: 0.19, h: 0.16, y: 0.88 }]), M.carbon, 0, 0, 0);
        add(new THREE.BoxGeometry(0.03, 0.3, 1.0), M.accent, 0, 0.78, -1.15);
        // cockpit (abertura) e encosto
        add(new THREE.BoxGeometry(0.46, 0.06, 0.62), M.carbon, 0, 0.645, 0.32);
        // asa dianteira
        for (const s of [1, -1]) W(add(new THREE.BoxGeometry(0.95, 0.03, 0.42), M.carbon, s * 0.475, 0.11, 2.92), s, 'main');
        for (const s of [1, -1]) {
            const fl = W(add(new THREE.BoxGeometry(0.62, 0.025, 0.2), M.accent, s * 0.62, 0.2, 2.84), s, 'flap'); fl.rotation.x = -0.25; flaps.push(fl);
            W(add(new THREE.BoxGeometry(0.03, 0.24, 0.5), M.carbon, s * 0.95, 0.18, 2.9), s, 'tip');
        }
        // asa traseira
        RW(add(new THREE.BoxGeometry(1.0, 0.04, 0.34), M.accent, 0, 0.92, -2.38), 'main');
        RW(add(new THREE.BoxGeometry(1.0, 0.03, 0.2), M.carbon, 0, 1.04, -2.3), 'flap').rotation.x = -0.5;
        for (const s of [1, -1]) RW(add(new THREE.BoxGeometry(0.03, 0.55, 0.62), M.carbon, s * 0.51, 0.78, -2.36), s > 0 ? 'tip1' : 'tip2');
        add(new THREE.BoxGeometry(0.05, 0.45, 0.12), M.carbon, 0, 0.62, -2.3);
        add(new THREE.BoxGeometry(1.0, 0.04, 0.3), M.carbon, 0, 0.34, -2.45);  // asa de baixo / difusor
        add(new THREE.BoxGeometry(0.12, 0.06, 0.03), M.red, 0, 0.42, -2.56);   // luz de chuva

    } else buildModern(opts.style === 'anguloso');
    // halo
    // arco em volta da cabeça do piloto, mais alto na frente, e o pilar central
    const haloCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.28, 0.86, -0.22), new THREE.Vector3(0.28, 0.97, 0.1), new THREE.Vector3(0.18, 1.02, 0.34),
        new THREE.Vector3(0, 1.04, 0.42), new THREE.Vector3(-0.18, 1.02, 0.34), new THREE.Vector3(-0.28, 0.97, 0.1), new THREE.Vector3(-0.28, 0.86, -0.22)]);
    // materiais próprios: na câmera do cockpit o halo fica translúcido (visão com os dois olhos)
    const haloMat = M.carbon.clone(), pillarMat = M.carbon.clone();
    const halo = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 40, 0.026, 8, false), haloMat);
    halo.castShadow = !ghost; body.add(halo);
    const pillarCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.04, 0.42), new THREE.Vector3(0, 0.88, 0.58), new THREE.Vector3(0, 0.6, 0.72)]);
    const pillar = new THREE.Mesh(new THREE.TubeGeometry(pillarCurve, 12, 0.03, 8, false), pillarMat);
    pillar.castShadow = !ghost; body.add(pillar);
    // piloto (capacete)
    // capacete: cor própria (personalizável) e uma faixa na segunda cor
    const helmetMat = opts.helmet ? mk(new THREE.Color(opts.helmet), 0.3, 0.2) : M.accent;
    const helmet = add(new THREE.SphereGeometry(0.135, 16, 12), helmetMat, 0, modern ? 0.9 : 0.78, 0.05);
    if (opts.helmet2 && !ghost) { const st2 = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.018, 6, 24), mk(new THREE.Color(opts.helmet2), 0.3, 0.2)); st2.rotation.y = Math.PI / 2; helmet.add(st2); }
    add(new THREE.BoxGeometry(0.2, 0.05, 0.08), M.carbon, 0, 0.8, 0.16, helmet).position.set(0, 0.02, 0.11);
    // retrovisores
    for (const s of [1, -1]) {
        const my = modern ? 0.8 : 0.66, mx = modern ? 0.47 : 0.44;
        add(new THREE.BoxGeometry(0.16, 0.07, 0.04), M.carbon, s * mx, my, 0.62);
        add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), M.carbon, s * (mx - 0.08), my - 0.04, 0.62).rotation.z = Math.PI / 2;
    }
    // espelhos dos retrovisores (mostram a imagem da câmera de trás, só na visão do cockpit)
    const mirrors = [];
    for (const s of [1, -1]) {
        const g = new THREE.PlaneGeometry(0.15, 0.062);
        const uv = g.attributes.uv;
        // espelho esquerdo mostra a metade direita da imagem de trás (invertida), e vice-versa
        for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setX(i, s > 0 ? (u === 0 ? 1 : 0.5) : (u === 0 ? 0.5 : 0)); }
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xdfe6ee }));
        m.rotation.y = Math.PI; m.position.set(s * (modern ? 0.47 : 0.44), modern ? 0.8 : 0.66, 0.597); m.visible = false;
        body.add(m); mirrors.push(m);
    }
    // patrocinadores: laterais, tampa do motor e asa traseira
    if (opts.sponsors && !ghost) {
        const sp = opts.sponsors;   // { lateral, motor, asa }
        const decal0 = (id, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: sponsorTexture(id), roughness: 0.4, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
        // "nenhum": não coloca o adesivo
        const decal = (id, w, h) => (id === 'nenhum' ? new THREE.Object3D() : decal0(id, w, h));
        for (const s of [1, -1]) {
            // plano virado para fora; nos dois lados o texto lê da frente para trás
            if (modern) {
                const a = decal(sp.lateral, 0.8, 0.2); a.position.set(s * 0.783, 0.47, -0.02); a.rotation.y = s * Math.PI / 2; body.add(a);
                const b = decal(sp.motor, 0.5, 0.125); b.position.set(s * 0.262, 0.72, -1.05); b.rotation.y = s * Math.PI / 2 - s * 0.14; body.add(b);
            } else {
                const a = decal(sp.lateral, 0.86, 0.215); a.position.set(s * 0.714, 0.34, -0.12); a.rotation.y = s * Math.PI / 2; body.add(a);
                const b = decal(sp.motor, 0.56, 0.14); b.position.set(s * 0.287, 0.63, -0.86); b.rotation.y = s * Math.PI / 2 - s * 0.09; body.add(b);
            }
        }
        // asa traseira: deitado sobre o flap de cima, legível para quem vem atrás
        const w = decal(sp.asa, modern ? 0.98 : 0.94, 0.19);
        if (modern) { w.position.set(0, 1.036, -2.355); w.rotation.set(-Math.PI / 2 - 0.45, 0, Math.PI); } else { w.position.set(0, 1.065, -2.32); w.rotation.set(-Math.PI / 2 - 0.5, 0, Math.PI); }
        body.add(w); RW(w, 'flap');
    }
    // número do carro: em cima do bico, nas laterais (tampa do motor ou barbatana) e nas placas da asa traseira
    const compoundMat = new THREE.MeshStandardMaterial({ color: COMPOUNDS[opts.compound || 'medio'].color, roughness: 0.5 });
    const numMat = new THREE.MeshStandardMaterial({ map: numberPlate(opts.number ?? 7, '#' + accentC.getHexString() === '#ffffff' ? '#15181D' : '#15181D'), transparent: true, opacity: ghost ? 0.3 : 1, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    const plate = (w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), numMat);
    const nose = plate(0.27, 0.215);
    nose.rotation.x = -Math.PI / 2 + (modern ? 0.145 : 0.17);   // inclinação do bico; lê certo para quem vê o carro de frente
    if (modern) nose.position.set(0, 0.612, 1.66); else nose.position.set(0, 0.488, 1.72);   // nos modernos, por cima da faixa de pintura do bico
    body.add(nose);
    for (const s of [1, -1]) {
        const side = plate(0.24, 0.19);
        if (modern) side.position.set(s * 0.016, 0.88, -1.9); else side.position.set(s * 0.335, 0.62, -0.32);
        side.rotation.y = s * Math.PI / 2 - (modern ? 0 : s * 0.12); body.add(side);
        const rear = plate(0.2, 0.16);
        rear.position.set(s * (modern ? 0.552 : 0.53), 0.84, modern ? -2.42 : -2.36); rear.rotation.y = s * Math.PI / 2; body.add(rear); RW(rear, s > 0 ? 'tip1' : 'tip2');
    }

    // volante com visor (aparece na câmera do cockpit)
    const wheelGroup = new THREE.Group(); wheelGroup.position.set(0, modern ? 0.82 : 0.7, 0.36); wheelGroup.rotation.x = 0.5; body.add(wheelGroup);
    add(new THREE.BoxGeometry(0.3, 0.17, 0.04), M.carbon, 0, 0, 0, wheelGroup);
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.16, 0.05), M.carbon, s * 0.17, -0.01, 0, wheelGroup);
    const dispCanvas = document.createElement('canvas'); dispCanvas.width = 256; dispCanvas.height = 128;
    const dispTex = new THREE.CanvasTexture(dispCanvas); dispTex.colorSpace = THREE.SRGBColorSpace;
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.075), new THREE.MeshBasicMaterial({ map: dispTex }));
    disp.position.set(0, 0.015, -0.022); disp.rotation.y = Math.PI; wheelGroup.add(disp);

    // rodas: pivô (esterça) + giro
    const wheels = [];
    const s = SPEC;
    const defs = [[s.trackF / 2, s.a, 0.3], [-s.trackF / 2, s.a, 0.3], [s.trackR / 2, -s.b, 0.4], [-s.trackR / 2, -s.b, 0.4]];
    for (const [x, z, w] of defs) {
        // pneu levemente achatado embaixo (o peso do carro): o grupo que não gira é "amassado" um pouco na vertical
        const pivot = new THREE.Group(); pivot.position.set(x, s.wheelR * 0.965 + 0.012, z); pivot.scale.y = 0.965; root.add(pivot);
        const spin = new THREE.Group(); pivot.add(spin);
        const tire = new THREE.Mesh(tireGeometry(s.wheelR, w), M.tire);
        // faixa na lateral externa do pneu, na cor do composto (macio vermelho, médio amarelo, duro branco, chuva azul)
        // só do lado de fora do carro: um aro fino, perto da borda do pneu
        if (!ghost) {
            const side = Math.sign(x);
            const band = new THREE.Mesh(new THREE.TorusGeometry(s.wheelR * 0.94, 0.0065, 5, 48), compoundMat);
            band.rotation.y = Math.PI / 2; band.position.x = side * (w / 2 + 0.006); spin.add(band);
        }
        tire.rotation.z = Math.PI / 2; tire.castShadow = !ghost; spin.add(tire);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR * (modern ? 0.74 : 0.62), s.wheelR * (modern ? 0.74 : 0.62), w + 0.01, 18), M.rim);
        rim.rotation.z = Math.PI / 2; spin.add(rim);
        if (modern && !ghost) {
            // calota de carbono com um anel fino na cor da equipe (rodas grandes, pneu de perfil baixo)
            for (const side of [1, -1]) {
                const cover = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR * 0.72, s.wheelR * 0.72, 0.012, 24), M.carbon);
                cover.rotation.z = Math.PI / 2; cover.position.x = side * (w / 2 + 0.008); spin.add(cover);
                const ring = new THREE.Mesh(new THREE.TorusGeometry(s.wheelR * 0.78, 0.012, 6, 32), M.accent);
                ring.rotation.y = Math.PI / 2; ring.position.x = side * (w / 2 + 0.004); spin.add(ring);
            }
        }
        // marca na lateral do pneu para ver o giro
        const mark = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.05, 0.03), M.accent);
        mark.position.y = s.wheelR * 0.82; spin.add(mark);
        // braços da suspensão
        for (const dy of [0.06, -0.06]) {
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, Math.abs(x) - 0.3, 5), M.carbon);
            arm.rotation.z = Math.PI / 2; arm.position.set(-Math.sign(x) * (Math.abs(x) - 0.3) / 2, dy, 0); pivot.add(arm);
        }
        wheels.push({ pivot, spin });
    }

    // sombra de contato: escurece o asfalto embaixo do carro e sob cada pneu (o carro "assenta" na pista)
    if (!ghost) {
        const cs = document.createElement('canvas'); cs.width = 64; cs.height = 128;
        const cx = cs.getContext('2d'), gr = cx.createRadialGradient(32, 64, 4, 32, 64, 62);
        gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        cx.fillStyle = gr; cx.fillRect(0, 0, 64, 128);
        const blobTex = new THREE.CanvasTexture(cs);
        const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
        const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 5.8), blobMat);
        blob.rotation.x = -Math.PI / 2; blob.position.set(0, 0.035, -0.15); blob.renderOrder = 2; root.add(blob);
        for (const [x, z, w] of defs) {
            const pm = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, 0.75), blobMat);
            pm.rotation.x = -Math.PI / 2; pm.position.set(x, 0.036, z); pm.renderOrder = 2; root.add(pm);
        }
    }
    // versão simples para carros distantes (poucas peças = mais quadros por segundo)
    const low = new THREE.Group();
    if (!ghost) {
        const lb = new THREE.Mesh(taper(0.9, 0.5, 0.3, 0.25, 4.4), M.paint); lb.position.set(0, 0.38, 0.2); low.add(lb);
        const lw = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.3), M.accent); lw.position.set(0, 0.9, -2.35); low.add(lw);
        const fw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.4), M.carbon); fw.position.set(0, 0.12, 2.9); low.add(fw);
        for (const [x, z, w] of defs) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR, s.wheelR, w, 10), M.tire); tw.rotation.z = Math.PI / 2; tw.position.set(x, s.wheelR, z); low.add(tw); }
        low.visible = false;
        root.add(low);
    }
    // bico um pouco mais curto: tudo o que fica à frente do eixo dianteiro (z > 1,9) chega mais perto das rodas
    {
        const z0 = 1.9, tip = modern ? 2.97 : 2.87, k = (tip - z0) / ((modern ? 3.26 : 3.02) - z0), v = new THREE.Vector3();
        body.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
        const all = []; body.traverse((m) => all.push(m));   // lista antes de mexer (a remoção muda a árvore)
        all.forEach((m) => {
            if (!m.isMesh || !m.geometry || m.parent === wheelGroup) return;
            const g = m.geometry, pos = g.attributes.position, toBody = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
            let reach = false;
            for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(toBody); if (v.z > z0) { reach = true; break; } }
            if (!reach || m.children.length) return;
            const geo = g.clone(); geo.applyMatrix4(toBody);
            const p = geo.attributes.position;
            for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > z0) p.setZ(i, z0 + (z - z0) * k); }
            p.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
            // a peça passa a ficar direto no corpo, já na posição final
            m.geometry = geo; m.removeFromParent(); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); body.add(m);
        });
    }
    let spinAngle = 0, isLow = false;
    return {
        redMat: M.red,
        eyeY: modern ? 1.04 : 0.93,   // altura dos olhos do piloto (câmera do cockpit)
        // asa dianteira quebrando aos poucos: primeiro a placa da ponta de um lado, depois os flaps e a metade
        // da asa daquele lado, depois os flaps do outro lado e, destruída, a asa inteira
        setDamage(dm) {
            // aceita o número antigo (só asa dianteira) ou o objeto de danos por peça
            const D = typeof dm === 'number' ? { front: dm, rear: 0, susp: [0, 0, 0, 0], flat: [false, false, false, false] } : dm;
            const d = D.front;
            // asa traseira: some o flap, depois uma placa, depois o resto
            const showR = (arr, on) => arr.forEach((m) => { m.visible = on; });
            showR(rwing.flap, D.rear < 0.3); showR(rwing.tip1, D.rear < 0.6); showR(rwing.main, D.rear < 0.85); showR(rwing.tip2, D.rear < 0.85);
            // suspensão torta: a roda inclina; pneu furado: amassado embaixo
            wheels.forEach((w, i) => {
                const side = i % 2 === 0 ? 1 : -1, sd = D.susp[i] || 0, flat = D.flat[i];
                w.off = !!(D.wheelOff && D.wheelOff[i]); if (w.off) w.pivot.visible = false;   // roda solta
                w.pivot.rotation.z = side * sd * 0.32;
                w.pivot.scale.y = flat ? 0.8 : 0.965;
                w.pivot.position.y = SPEC.wheelR * (flat ? 0.8 : 0.965) + 0.012 - sd * 0.04;
            });
            this.dmgSide = D.frontSide || this.dmgSide || 1;   // lado que bateu primeiro (gravado no dano, igual na corrida e no replay)
            const a = wing[this.dmgSide > 0 ? 1 : '-1'], b = wing[this.dmgSide > 0 ? '-1' : 1];
            const show = (arr, on) => arr.forEach((m) => { m.visible = on; });
            // qualquer dano já arranca a placa da ponta do lado que bateu; o resto vai caindo conforme piora
            show(a.tip, d < 0.03); show(a.flap, d < 0.18); show(a.main, d < 0.38);
            show(b.flap, d < 0.6); show(b.tip, d < 0.78); show(b.main, d < 0.9);
        },
        setMirrorTexture(tex) { for (const m of mirrors) { if (m.material.map !== tex) { m.material.map = tex; m.material.needsUpdate = true; } m.visible = !!tex; } },
        // modo do halo visto de dentro: 'olhos' (como o piloto vê), 'solido' ou 'escondido'; null = visto de fora
        setHaloView(mode) {
            if (ghost) return;
            const arcA = mode === 'olhos' ? 0.55 : 1, pilA = mode === 'olhos' ? 0.12 : 1;
            halo.visible = pillar.visible = mode !== 'escondido';
            for (const [m, a] of [[haloMat, arcA], [pillarMat, pilA]]) {
                const tr = a < 1;
                if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
                m.opacity = a;
            }
            pillar.castShadow = halo.castShadow = true;
        },
        setCompound(c) { if (COMPOUNDS[c]) compoundMat.color.set(COMPOUNDS[c].color); },
        get lowOn() { return isLow; },
        setLow(on) {
            if (on === isLow || ghost) return;
            isLow = on; low.visible = on; body.visible = !on;
            for (const w of wheels) w.pivot.visible = !on;
        },
        root, body, helmet, wheels, wheelGroup, dispCanvas, dispTex,
        // copia o estado do carro físico para o desenho
        sync(car, y, dt) {
            root.position.set(car.x, y, car.z);
            root.rotation.order = 'YXZ';
            root.rotation.y = car.yaw;
            root.rotation.z = car.roll || 0;   // pista inclinada: o carro inclina junto
            body.rotation.z = Math.max(-0.035, Math.min(0.035, (car.gLat || 0) * 0.007));
            body.rotation.x = Math.max(-0.03, Math.min(0.03, -(car.gLon || 0) * 0.006));
            spinAngle += (car.vx / SPEC.wheelR) * dt;
            for (let i = 0; i < 4; i++) {
                wheels[i].spin.rotation.x = spinAngle;
                if (i < 2) wheels[i].pivot.rotation.y = car.steerAngle;
            }
        },
        // ghost: posição pronta (x, y, z, yaw)
        place(p) { root.position.set(p.x, p.y, p.z); root.rotation.y = p.yaw; root.rotation.z = p.roll || 0; },
    };
}
