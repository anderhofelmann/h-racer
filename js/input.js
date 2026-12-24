// H-Racer — controles: teclado e controle de videogame (Gamepad API)
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

const KEYS = {
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    shiftUp: ['KeyE'], shiftDown: ['KeyQ'], drs: ['Space'], camera: ['KeyC'], reset: ['KeyR'], pause: ['Escape', 'KeyP'],
};

export class Input {
    constructor() {
        this.down = new Set();
        this.pressed = new Set();     // teclas apertadas neste quadro
        this.throttle = 0; this.brake = 0; this.steer = 0;
        this.usingPad = false;
        this.padPrev = [];
        addEventListener('keydown', (e) => {
            if (Object.values(KEYS).flat().includes(e.code)) e.preventDefault();
            if (!this.down.has(e.code)) this.pressed.add(e.code);
            this.down.add(e.code);
            this.usingPad = false;
        });
        addEventListener('keyup', (e) => this.down.delete(e.code));
        addEventListener('blur', () => this.down.clear());
    }
    is(name) { return KEYS[name].some((k) => this.down.has(k)); }
    hit(name) { return KEYS[name].some((k) => this.pressed.has(k)); }

    // chamado uma vez por quadro: devolve o comando do piloto
    poll(dt) {
        const out = { throttle: 0, brake: 0, steer: 0, drs: false, upshift: false, downshift: false, camera: false, reset: false, pause: false };
        // teclado (pedais "digitais" com rampa curta, como um pé de verdade)
        const tUp = this.is('up') ? 1 : 0, bUp = this.is('down') ? 1 : 0;
        this.throttle += Math.max(-dt * 10, Math.min(dt * 7, tUp - this.throttle));
        this.brake += Math.max(-dt * 12, Math.min(dt * 9, bUp - this.brake));
        out.throttle = this.throttle; out.brake = this.brake;
        out.steer = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0);
        out.drs = this.is('drs');
        out.upshift = this.hit('shiftUp'); out.downshift = this.hit('shiftDown');
        out.camera = this.hit('camera'); out.reset = this.hit('reset'); out.pause = this.hit('pause');
        // controle de videogame (mapeamento padrão)
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const p of pads) {
            if (!p || !p.connected) continue;
            const b = (i) => (p.buttons[i] ? p.buttons[i].value : 0);
            const edge = (i) => { const on = b(i) > 0.5, was = this.padPrev[i]; this.padPrev[i] = on; return on && !was; };
            const ax = p.axes[0] || 0, rt = b(7), lt = b(6);
            if (Math.abs(ax) > 0.08 || rt > 0.05 || lt > 0.05) this.usingPad = true;
            if (this.usingPad) {
                const dz = Math.abs(ax) < 0.06 ? 0 : (ax - Math.sign(ax) * 0.06) / 0.94;
                out.steer = Math.sign(dz) * Math.pow(Math.abs(dz), 1.4);
                out.throttle = rt; out.brake = lt;
            }
            out.drs ||= b(1) > 0.5;
            out.upshift ||= edge(0); out.downshift ||= edge(2);
            out.camera ||= edge(3); out.reset ||= edge(8); out.pause ||= edge(9);
            break;
        }
        this.pressed.clear();
        return out;
    }
}
