// H-Racer — ajustes salvos no navegador
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

const KEY = 'hracer.ajustes.v1';
export const DEFAULTS = {
    abs: true, tc: true, line: false, autoGear: true, steerHelp: true, autoBrake: false, spinHelp: true,
    camera: 'atras', shadows: true, quality: 1, volume: 0.7, cockpitHud: true, level: 'intermediario',
};
export const LEVELS = {
    iniciante: { abs: true, tc: true, line: true, autoGear: true, steerHelp: true, autoBrake: true, spinHelp: true },
    intermediario: { abs: true, tc: true, line: false, autoGear: true, steerHelp: true, autoBrake: false, spinHelp: true },
    simulador: { abs: false, tc: false, line: false, autoGear: false, steerHelp: false, autoBrake: false, spinHelp: false },
};
export function loadSettings() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
