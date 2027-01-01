// H-Racer — nas corridas de moto, os textos do rádio e da tela falam de moto (com a concordância certa)
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
const FRASES = [
    ['O carro está destruído', 'A moto está destruída'],
    ['fique no carro', 'fique onde está'],
    ['Traga o carro para a beira da pista', 'Leve a moto para a beira da pista'],
    ['O carro ficou parado', 'A moto ficou parada'],
    ['Carro pronto', 'Moto pronta'], ['carro pronto', 'moto pronta'],
    ['carro parado', 'moto parada'], ['carro atravessado', 'moto atravessada'], ['carro lento', 'moto lenta'], ['carro rodou', 'piloto caiu'],
    ['rodou logo à frente', 'caiu logo à frente'], ['rodou!', 'caiu!'],
    ['Mantenha as quatro rodas dentro', 'Mantenha a moto dentro da pista'],
    ['com a asa nova', 'com a carenagem nova'], ['A asa ainda está danificada', 'A carenagem ainda está danificada'],
    [', você tem a asa móvel', ''], [' Asa móvel liberada, ataque!', ' Ataque!'],
    ['dos carros', 'das motos'], ['os carros', 'as motos'], ['Os carros', 'As motos'], ['um carro', 'uma moto'],
    ['do carro', 'da moto'], ['no carro', 'na moto'], ['ao carro', 'à moto'], ['o carro', 'a moto'], ['O carro', 'A moto'], ['seu carro', 'sua moto'],
    ['carros', 'motos'], ['Carros', 'Motos'], ['carro', 'moto'], ['Carro', 'Moto'],
];
export function paraMoto(texto) {
    let t = String(texto);
    for (const [de, para] of FRASES) t = t.split(de).join(para);
    return t;
}
