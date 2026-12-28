// H-Racer — outdoors publicitários à beira da pista, virados para quem vem pilotando
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { STEP } from './track.js';

// anúncios: patrocinadores do jogo (com logo quando houver), os fictícios das equipes e o próprio jogo
const ADS = [
    { title: 'CASAS CURITIBA', sub: 'casascuritiba.com.br', bg: '#FFFFFF', fg: '#5F5C48', logo: 'img/patrocinadores/casas-curitiba.png' },
    { title: 'ANDERSOFT', sub: 'SOLUÇÕES PARA INTERNET · andersoft.com.br', bg: '#1B2A4A', fg: '#FFFFFF', accent: '#8FD8FF' },
    { title: 'BRISE ESQUADRIAS', sub: 'ESQUADRIAS EM ALUMÍNIO · briseesquadrias.com.br', bg: '#243845', fg: '#FFFFFF', logo: 'img/patrocinadores/brise-esquadrias.png' },
    { title: 'H-RACER', sub: 'SIMULADOR DE FÓRMULA', bg: '#FF6A2B', fg: '#0D1016' },
    { title: 'CAFÉ TROPEIRO', sub: 'O CAFÉ DA ESTRADA', bg: '#3B2416', fg: '#F3D9A4' },
    { title: 'PNEUS ROCHA', sub: 'ADERÊNCIA EM QUALQUER PISO', bg: '#111317', fg: '#FFD23F' },
    { title: 'BANCO SOL', sub: 'O SEU DINHEIRO NA POLE', bg: '#F5B400', fg: '#20242C' },
    { title: 'TELECOM SUL', sub: 'SINAL ATÉ NA CURVA', bg: '#5B2A86', fg: '#FFFFFF' },
    { title: 'SEGUROS ALFA', sub: 'PROTEÇÃO EM ALTA VELOCIDADE', bg: '#0B5FA5', fg: '#FFFFFF' },
    { title: 'LUZ ENERGIA', sub: 'ENERGIA QUE ACELERA', bg: '#0E8F5B', fg: '#FFFFFF' },
];

function adTexture(ad) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 340;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;   // sem cintilar ao longe
    const draw = (img) => {
        x.fillStyle = ad.bg; x.fillRect(0, 0, 1024, 340);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        if (img) { const k = Math.min(880 / img.width, 220 / img.height), w = img.width * k, h = img.height * k; x.drawImage(img, (1024 - w) / 2, 22 + (226 - h) / 2, w, h); }
        else { x.fillStyle = ad.fg; x.font = 'italic 800 150px "Barlow Condensed", Arial, sans-serif'; x.fillText(ad.title, 512, 136); }
        // faixa de baixo com o slogan ou o site
        x.fillStyle = ad.accent || ad.fg; x.fillRect(0, 270, 1024, 70);
        x.fillStyle = ad.bg; x.font = '700 30px Inter, Arial, sans-serif'; x.fillText(ad.sub, 512, 306);
        tex.needsUpdate = true;
    };
    draw(null);
    if (ad.logo) { const im = new Image(); im.onload = () => draw(im); im.src = ad.logo; }
    return tex;
}

export function buildBillboards(scene, track) {
    // face iluminada (outdoor com refletores): não escurece contra o sol
    const N = track.n, L = track.length, mats = ADS.map((a) => new THREE.MeshBasicMaterial({ map: adTexture(a), color: 0xe6e6e6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const frameM = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.7 }), legM = new THREE.MeshStandardMaterial({ color: 0x5c6370, roughness: 0.5, metalness: 0.4 });
    const street = track.street, W = street ? 12 : track.oval ? 24 : 22, H = W * 340 / 1024;
    // onde colocar: uns 200 m antes de cada frenagem forte (o piloto olha para lá) e a cada ~450 m nas retas
    const spots = [];
    for (const j of track.brakeBoards || []) spots.push({ i: (j - Math.round(200 / STEP) + N) % N, side: track.curv[(j + 60) % N] > 0 ? -1 : 1 });
    // saída de cada frenagem forte (uns 120 m depois do ponto de freada, do lado de dentro, à vista na aceleração)
    for (const j of track.brakeBoards || []) spots.push({ i: (j + Math.round(150 / STEP)) % N, side: track.curv[(j + 60) % N] > 0 ? 1 : -1 });
    // retas: a cada ~260 m, alternando os lados
    const stepR = Math.round(260 / STEP);
    for (let i = 0, n = 0; i < N; i += stepR, n++) { let c = 0; for (let k = -30; k <= 30; k++) c = Math.max(c, Math.abs(track.curv[(i + k + N) % N])); if (c < 1 / 350) spots.push({ i, side: n % 2 ? 1 : -1 }); }
    const used = [];
    let k = 0;
    for (const sp of spots) {
        const s = sp.i * STEP;
        if (used.some((u) => u.side === sp.side && Math.min(Math.abs(u.s - s), L - Math.abs(u.s - s)) < 120)) continue;
        // fora da área dos boxes e das arquibancadas da reta da largada
        if (sp.side === track.pitSide && (s > L - 380 || s < 470)) continue;
        if (sp.side !== track.pitSide && !street && (s > L - 170 || s < 350)) continue;
        used.push({ s, side: sp.side });
        const i = sp.i, side = sp.side, lat = side * (track.wallAt(i, side) + (street ? 1.6 : track.oval ? 4 : 6));
        const tx = track.tx[i], tz = track.tz[i], lx = track.leftX(i), lz = track.leftZ(i);
        // a placa olha para quem vem e um pouco para dentro da pista
        const a = 0.45, nx = -tx * Math.cos(a) - side * lx * Math.sin(a), nz = -tz * Math.cos(a) - side * lz * Math.sin(a);
        const g = new THREE.Group();
        const base = street ? 2.2 : track.oval ? 5 : 3.2;
        // a face fica 25 cm à frente da estrutura (antes, a 1 cm, as duas "brigavam" à distância e a placa piscava)
        const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mats[k++ % mats.length]); face.position.set(0, base + H / 2, 0.3); g.add(face);
        const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.1), frameM); back.position.set(0, base + H / 2, 0); g.add(back);
        for (const sx of [-W / 3, W / 3]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, base + 0.2, 8), legM); leg.position.set(sx, (base + 0.2) / 2, -0.2); g.add(leg); }
        g.position.set(track.x[i] + lx * lat, track.heightAt(i, lat), track.z[i] + lz * lat);
        g.rotation.y = Math.atan2(nx, nz);
        g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        scene.add(g);
        track.billboards = track.billboards || []; track.billboards.push({ i, side });
    }
    return used.length;
}
