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
    const M = { paint: mk(paint, 0.35, 0.25), accent: mk(accentC, 0.35, 0.2), carbon: mk(0x15181d, 0.6, 0.2), tire: mk(0x111215, 0.9, 0), rim: mk(0x2c3038, 0.4, 0.7), metal: mk(0x8a9099, 0.35, 0.8), red: mk(0xff2222, 0.4, 0) };
    if (ghost) for (const m of Object.values(M)) { m.color.lerp(new THREE.Color(0x9fd8ff), 0.6); m.emissive = new THREE.Color(0x163a55); }

    const root = new THREE.Group();          // posição e direção (yaw)
    const body = new THREE.Group();          // balanço da carroceria (rolagem e arfagem)
    root.add(body);
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !ghost; m.receiveShadow = false; parent.add(m); return m; };

    // assoalho e fundo plano
    add(new THREE.BoxGeometry(1.42, 0.05, 3.5), M.carbon, 0, 0.07, -0.25);
    // monocoque e bico
    add(taper(0.78, 0.46, 0.5, 0.36, 1.7), M.paint, 0, 0.36, 0.55);
    add(taper(0.46, 0.3, 0.2, 0.14, 1.35, 0.06), M.paint, 0, 0.3, 2.05);
    add(taper(0.2, 0.14, 0.12, 0.08, 0.3, 0.02), M.accent, 0, 0.23, 2.86);
    // laterais (sidepods)
    for (const s of [1, -1]) {
        add(taper(0.36, 0.34, 0.28, 0.38, 1.6), M.paint, s * 0.52, 0.3, -0.25);
        add(new THREE.BoxGeometry(0.06, 0.32, 0.05), M.carbon, s * 0.55, 0.3, 0.56);
    }
    // tampa do motor e entrada de ar acima do piloto
    add(taper(0.32, 0.22, 0.72, 0.55, 1.9, -0.08), M.paint, 0, 0.52, -1.0);
    add(taper(0.3, 0.42, 0.34, 0.36, 0.45), M.accent, 0, 0.82, -0.18);
    add(new THREE.BoxGeometry(0.03, 0.3, 1.0), M.accent, 0, 0.78, -1.15);
    // cockpit (abertura) e encosto
    add(new THREE.BoxGeometry(0.46, 0.06, 0.62), M.carbon, 0, 0.6, 0.32);
    // asa dianteira
    add(new THREE.BoxGeometry(1.9, 0.03, 0.42), M.carbon, 0, 0.11, 2.92);
    for (const s of [1, -1]) {
        add(new THREE.BoxGeometry(0.62, 0.025, 0.2), M.accent, s * 0.62, 0.2, 2.84).rotation.x = -0.25;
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
    const halo = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 40, 0.026, 8, false), M.carbon);
    halo.castShadow = !ghost; body.add(halo);
    const pillarCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.04, 0.42), new THREE.Vector3(0, 0.88, 0.58), new THREE.Vector3(0, 0.6, 0.72)]);
    const pillar = new THREE.Mesh(new THREE.TubeGeometry(pillarCurve, 12, 0.03, 8, false), M.carbon);
    pillar.castShadow = !ghost; body.add(pillar);
    // piloto (capacete)
    const helmet = add(new THREE.SphereGeometry(0.135, 16, 12), M.accent, 0, 0.78, 0.05);
    add(new THREE.BoxGeometry(0.2, 0.05, 0.08), M.carbon, 0, 0.8, 0.16, helmet).position.set(0, 0.02, 0.11);
    // retrovisores
    for (const s of [1, -1]) {
        add(new THREE.BoxGeometry(0.16, 0.07, 0.04), M.carbon, s * 0.44, 0.66, 0.62);
        add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), M.carbon, s * 0.36, 0.62, 0.62).rotation.z = Math.PI / 2;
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
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR, s.wheelR, w, 28), M.tire);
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
