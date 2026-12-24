// H-Racer — controles: teclado, controle de videogame, volante com pedais e tela de toque
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

const KEYS = {
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    shiftUp: ['KeyE'], shiftDown: ['KeyQ'], drs: ['Space'], camera: ['KeyC'], reset: ['KeyR'], pause: ['Escape', 'KeyP'], box: ['KeyB'], tyre: ['KeyN'],
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Input {
    constructor(settings) {
        this.settings = settings;
        this.down = new Set();
        this.pressed = new Set();     // teclas apertadas neste quadro
        this.throttle = 0; this.brake = 0; this.steer = 0;
        this.source = 'teclado';      // teclado | controle | volante | toque
        this.padPrev = [];
        this.touch = { steer: 0, throttle: 0, brake: 0, drs: false, taps: new Set() };
        this.tilt = 0;
        addEventListener('keydown', (e) => {
            if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;   // digitando o nome
            if (Object.values(KEYS).flat().includes(e.code)) e.preventDefault();
            if (!this.down.has(e.code)) this.pressed.add(e.code);
            this.down.add(e.code);
            this.source = 'teclado';
        });
        addEventListener('keyup', (e) => this.down.delete(e.code));
        addEventListener('blur', () => this.down.clear());
        addEventListener('deviceorientation', (e) => {
            // celular deitado (paisagem): inclinar como um volante muda o "beta"
            const ang = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
            const raw = ang === 90 ? e.beta : ang === -90 || ang === 270 ? -e.beta : e.gamma;
            if (raw != null) this.tilt = clamp(raw / 28, -1, 1);
        });
    }
    is(name) { return KEYS[name].some((k) => this.down.has(k)); }
    hit(name) { return KEYS[name].some((k) => this.pressed.has(k)); }
    static isTouchDevice() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; }

    // liga os controles na tela (pedais, direção por arrasto, botões)
    attachTouch(root) {
        const t = this.touch;
        const steerZone = root.querySelector('[data-toque="direcao"]'), knob = root.querySelector('.toque-botao');
        let steerId = null, x0 = 0;
        const R = () => Math.min(110, innerWidth * 0.11);
        steerZone.addEventListener('pointerdown', (e) => { steerId = e.pointerId; x0 = e.clientX; steerZone.setPointerCapture(e.pointerId); knob.style.left = (e.clientX - steerZone.getBoundingClientRect().left) + 'px'; knob.classList.add('ativo'); this.source = 'toque'; });
        steerZone.addEventListener('pointermove', (e) => { if (e.pointerId === steerId) { t.steer = clamp((e.clientX - x0) / R(), -1, 1); knob.style.transform = `translateX(${t.steer * R()}px)`; } });
        const end = (e) => { if (e.pointerId === steerId) { steerId = null; t.steer = 0; knob.style.transform = ''; knob.classList.remove('ativo'); } };
        steerZone.addEventListener('pointerup', end); steerZone.addEventListener('pointercancel', end);
        for (const el of root.querySelectorAll('[data-pedal]')) {
            const k = el.dataset.pedal;
            const on = (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); t[k] = k === 'drs' ? true : 1; el.classList.add('ativo'); this.source = 'toque'; };
            const off = () => { t[k] = k === 'drs' ? false : 0; el.classList.remove('ativo'); };
            el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
        }
        for (const el of root.querySelectorAll('[data-tecla]')) el.addEventListener('pointerdown', (e) => { e.preventDefault(); t.taps.add(el.dataset.tecla); });
        root.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // vibração: no controle (se ele vibra) e no celular
    rumble(strong, weak = strong, ms = 120) {
        if (!this.settings.vibration) return;
        if (this.source === 'toque' && navigator.vibrate) { if (strong > 0.4) navigator.vibrate(Math.round(ms * 0.6)); return; }
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const p of pads) if (p && p.vibrationActuator && p.vibrationActuator.playEffect) {
            p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {});
            break;
        }
    }

    // chamado uma vez por quadro: devolve o comando do piloto
    poll(dt) {
        const out = { throttle: 0, brake: 0, steer: 0, drs: false, upshift: false, downshift: false, camera: false, reset: false, pause: false, box: false, tyre: false };
        // teclado (pedais "digitais" com rampa curta, como um pé de verdade)
        const tUp = this.is('up') ? 1 : 0, bUp = this.is('down') ? 1 : 0;
        this.throttle += Math.max(-dt * 10, Math.min(dt * 7, tUp - this.throttle));
        this.brake += Math.max(-dt * 12, Math.min(dt * 9, bUp - this.brake));
        out.throttle = this.throttle; out.brake = this.brake;
        out.steer = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0);
        out.drs = this.is('drs');
        out.upshift = this.hit('shiftUp'); out.downshift = this.hit('shiftDown');
        out.camera = this.hit('camera'); out.reset = this.hit('reset'); out.pause = this.hit('pause');
        out.box = this.hit('box'); out.tyre = this.hit('tyre');
        // tela de toque
        const t = this.touch;
        if (this.source === 'toque') {
            out.steer = this.settings.touchSteer === 'inclinar' ? this.tilt : t.steer;
            out.throttle = t.throttle; out.brake = t.brake; out.drs = t.drs;
        }
        for (const k of t.taps) out[k] = true;
        t.taps.clear();
        // controle de videogame ou volante
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const w = this.settings.wheel;
        for (const p of pads) {
            if (!p || !p.connected) continue;
            const b = (i) => (i != null && p.buttons[i] ? p.buttons[i].value : 0);
            const edge = (i) => { if (i == null) return false; const on = b(i) > 0.5, was = this.padPrev[i]; this.padPrev[i] = on; return on && !was; };
            if (w && w.id === p.id) {
                // volante calibrado: eixo da direção e dos pedais, com a rotação escolhida
                const pedal = (axis, rest, full) => clamp(((p.axes[axis] ?? rest) - rest) / ((full - rest) || 1), 0, 1);
                const a = ((p.axes[w.steerAxis] || 0) - (w.steerCenter || 0)) * w.steerSign;
                const steer = clamp(a * (this.settings.wheelRotation || 900) / 360, -1, 1);
                const thr = pedal(w.thrAxis, w.thrRest, w.thrFull), brk = pedal(w.brkAxis, w.brkRest, w.brkFull);
                if (Math.abs(a) > 0.02 || thr > 0.05 || brk > 0.05) this.source = 'volante';
                if (this.source === 'volante') { out.steer = steer; out.throttle = thr; out.brake = brk; }
                out.upshift ||= edge(w.upBtn); out.downshift ||= edge(w.downBtn);
                out.pause ||= edge(9);
                break;
            }
            const ax = p.axes[0] || 0, rt = b(7), lt = b(6);
            if (Math.abs(ax) > 0.08 || rt > 0.05 || lt > 0.05) this.source = 'controle';
            if (this.source === 'controle') {
                const dz = Math.abs(ax) < 0.06 ? 0 : (ax - Math.sign(ax) * 0.06) / 0.94;
                out.steer = Math.sign(dz) * Math.pow(Math.abs(dz), 1.4);
                out.throttle = rt; out.brake = lt;
            }
            out.drs ||= b(1) > 0.5;
            out.upshift ||= edge(0) || edge(5); out.downshift ||= edge(2) || edge(4);
            out.camera ||= edge(3); out.reset ||= edge(8); out.pause ||= edge(9);
            out.box ||= edge(12); out.tyre ||= edge(13);   // cruz: cima = box, baixo = troca o pneu
            break;
        }
        this.pressed.clear();
        return out;
    }
}

// Calibração do volante: descobre sozinho qual eixo é a direção, o acelerador e o freio,
// e quais botões trocam a marcha. onStep(texto, passo, total) atualiza a tela.
export async function calibrateWheel(onStep, signal) {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const pad = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].find((p) => p && p.connected);
    onStep('Conecte o volante e mexa nele um pouco…', 0, 5);
    let p; while (!(p = pad())) { if (signal.aborted) return null; await frame(); }
    const id = p.id;
    onStep('Deixe o volante no centro e os pedais soltos. Aguarde…', 0, 5);
    for (let k = 0; k < 60; k++) await frame();
    const base = [...pad().axes];
    const waitAxis = async (exclude) => {
        let best = -1, bestV = 0, peak = 0;
        while (!signal.aborted) {
            const ax = pad().axes;
            for (let i = 0; i < ax.length; i++) { if (exclude.includes(i)) continue; const d = Math.abs(ax[i] - base[i]); if (d > peak) { peak = d; best = i; bestV = ax[i]; } }
            if (peak > 0.5) {
                // espera chegar ao fundo e voltar
                let far = bestV;
                while (!signal.aborted) { const v = pad().axes[best]; if (Math.abs(v - base[best]) > Math.abs(far - base[best])) far = v; if (Math.abs(v - base[best]) < 0.15) break; await frame(); }
                return { axis: best, rest: base[best], full: far };
            }
            await frame();
        }
        return null;
    };
    const waitButton = async () => {
        const prev = pad().buttons.map((b) => b.pressed);
        while (!signal.aborted) { const bs = pad().buttons; for (let i = 0; i < bs.length; i++) if (bs[i].pressed && !prev[i]) { while (pad().buttons[i].pressed && !signal.aborted) await frame(); return i; } await frame(); }
        return null;
    };
    onStep('Gire o volante para a DIREITA (uns 90°) e volte ao centro', 1, 5);
    const st = await waitAxis([]); if (!st) return null;
    onStep('Pise o ACELERADOR até o fundo e solte', 2, 5);
    const th = await waitAxis([st.axis]); if (!th) return null;
    onStep('Pise o FREIO até o fundo e solte', 3, 5);
    const br = await waitAxis([st.axis, th.axis]); if (!br) return null;
    onStep('Aperte a borboleta de SUBIR marcha (ou o botão que quiser)', 4, 5);
    const up = await waitButton(); if (up == null) return null;
    onStep('Aperte a borboleta de DESCER marcha', 5, 5);
    const dn = await waitButton(); if (dn == null) return null;
    return { id, steerAxis: st.axis, steerCenter: st.rest, steerSign: Math.sign(st.full - st.rest) || 1, thrAxis: th.axis, thrRest: th.rest, thrFull: th.full, brkAxis: br.axis, brkRest: br.rest, brkFull: br.full, upBtn: up, downBtn: dn };
}
