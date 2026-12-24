// H-Racer — carro de fórmula em 3D, montado com formas simples
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
//
// Eixos do carro: +z para a frente, +x para a esquerda, +y para cima; origem no centro de massa.
import * as THREE from './vendor/three.module.min.js';
import { SPEC } from './physics.js';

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
    else text(id, '#15181D', '#FFFFFF');
    sponsorCache.set(id, tex);
    return tex;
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
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !ghost; m.receiveShadow = false; parent.add(m); return m; };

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
    add(new THREE.BoxGeometry(1.9, 0.03, 0.42), M.carbon, 0, 0.11, 2.92);
    const flaps = [];
    for (const s of [1, -1]) {
        const fl = add(new THREE.BoxGeometry(0.62, 0.025, 0.2), M.accent, s * 0.62, 0.2, 2.84); fl.rotation.x = -0.25; flaps.push(fl);
        add(new THREE.BoxGeometry(0.03, 0.24, 0.5), M.carbon, s * 0.95, 0.18, 2.9);
    }
    // asa traseira
    add(new THREE.BoxGeometry(1.0, 0.04, 0.34), M.accent, 0, 0.92, -2.38);
    add(new THREE.BoxGeometry(1.0, 0.03, 0.2), M.carbon, 0, 1.04, -2.3).rotation.x = -0.5;
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.03, 0.55, 0.62), M.carbon, s * 0.51, 0.78, -2.36);
    add(new THREE.BoxGeometry(0.05, 0.45, 0.12), M.carbon, 0, 0.62, -2.3);
    add(new THREE.BoxGeometry(1.0, 0.04, 0.3), M.carbon, 0, 0.34, -2.45);  // asa de baixo / difusor
    add(new THREE.BoxGeometry(0.12, 0.06, 0.03), M.red, 0, 0.42, -2.56);   // luz de chuva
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
    const helmet = add(new THREE.SphereGeometry(0.135, 16, 12), M.accent, 0, 0.78, 0.05);
    add(new THREE.BoxGeometry(0.2, 0.05, 0.08), M.carbon, 0, 0.8, 0.16, helmet).position.set(0, 0.02, 0.11);
    // retrovisores
    for (const s of [1, -1]) {
        add(new THREE.BoxGeometry(0.16, 0.07, 0.04), M.carbon, s * 0.44, 0.66, 0.62);
        add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), M.carbon, s * 0.36, 0.62, 0.62).rotation.z = Math.PI / 2;
    }
    // espelhos dos retrovisores (mostram a imagem da câmera de trás, só na visão do cockpit)
    const mirrors = [];
    for (const s of [1, -1]) {
        const g = new THREE.PlaneGeometry(0.15, 0.062);
        const uv = g.attributes.uv;
        // espelho esquerdo mostra a metade direita da imagem de trás (invertida), e vice-versa
        for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setX(i, s > 0 ? (u === 0 ? 1 : 0.5) : (u === 0 ? 0.5 : 0)); }
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xdfe6ee }));
        m.rotation.y = Math.PI; m.position.set(s * 0.44, 0.66, 0.597); m.visible = false;
        body.add(m); mirrors.push(m);
    }
    // patrocinadores: laterais, tampa do motor e asa traseira
    if (opts.sponsors && !ghost) {
        const sp = opts.sponsors;   // { lateral, motor, asa }
        const decal = (id, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: sponsorTexture(id), roughness: 0.4, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
        for (const s of [1, -1]) {
            // plano virado para fora; nos dois lados o texto lê da frente para trás
            const a = decal(sp.lateral, 0.86, 0.215); a.position.set(s * 0.714, 0.34, -0.12); a.rotation.y = s * Math.PI / 2; body.add(a);
            const b = decal(sp.motor, 0.56, 0.14); b.position.set(s * 0.287, 0.63, -0.86); b.rotation.y = s * Math.PI / 2 - s * 0.09; body.add(b);
        }
        // asa traseira: deitado sobre o flap de cima, legível para quem vem atrás
        const w = decal(sp.asa, 0.94, 0.19); w.position.set(0, 1.065, -2.32); w.rotation.set(-Math.PI / 2 - 0.5, 0, Math.PI); body.add(w);
    }
    // número no bico
    const numMat = new THREE.MeshStandardMaterial({ map: numberTexture(opts.number ?? 7, '#' + paint.getHexString(), '#15181d'), transparent: ghost, opacity: ghost ? 0.3 : 1, roughness: 0.4 });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), numMat);
    num.rotation.x = -Math.PI / 2 + 0.16; num.rotation.z = Math.PI; num.position.set(0, 0.39, 1.75); body.add(num);

    // volante com visor (aparece na câmera do cockpit)
    const wheelGroup = new THREE.Group(); wheelGroup.position.set(0, 0.7, 0.36); wheelGroup.rotation.x = 0.5; body.add(wheelGroup);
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
        const pivot = new THREE.Group(); pivot.position.set(x, s.wheelR, z); root.add(pivot);
        const spin = new THREE.Group(); pivot.add(spin);
        const tire = new THREE.Mesh(tireGeometry(s.wheelR, w), M.tire);
        tire.rotation.z = Math.PI / 2; tire.castShadow = !ghost; spin.add(tire);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR * 0.62, s.wheelR * 0.62, w + 0.01, 18), M.rim);
        rim.rotation.z = Math.PI / 2; spin.add(rim);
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
    let spinAngle = 0, isLow = false;
    return {
        redMat: M.red,
        // asa dianteira quebrada: some um lado do flap, depois os dois
        setDamage(d) { if (flaps.length) { flaps[0].visible = d < 0.45; flaps[1].visible = d < 0.8; } },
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
        setLow(on) {
            if (on === isLow || ghost) return;
            isLow = on; low.visible = on; body.visible = !on;
            for (const w of wheels) w.pivot.visible = !on;
        },
        root, body, helmet, wheels, wheelGroup, dispCanvas, dispTex,
        // copia o estado do carro físico para o desenho
        sync(car, y, dt) {
            root.position.set(car.x, y, car.z);
            root.rotation.y = car.yaw;
            body.rotation.z = Math.max(-0.035, Math.min(0.035, (car.gLat || 0) * 0.007));
            body.rotation.x = Math.max(-0.03, Math.min(0.03, -(car.gLon || 0) * 0.006));
            spinAngle += (car.vx / SPEC.wheelR) * dt;
            for (let i = 0; i < 4; i++) {
                wheels[i].spin.rotation.x = spinAngle;
                if (i < 2) wheels[i].pivot.rotation.y = car.steerAngle;
            }
        },
        // ghost: posição pronta (x, y, z, yaw)
        place(p) { root.position.set(p.x, p.y, p.z); root.rotation.y = p.yaw; },
    };
}
