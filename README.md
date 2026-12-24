# H-Racer

> [!WARNING]
> **Versão alfa (0.1.0-alfa), etapa 1 de 3.** Dá para pilotar, treinar e bater recordes contra o carro fantasma. Corrida contra adversários e campeonato vêm nas próximas etapas.

**Simulador de corrida de fórmula no navegador, com física realista.** Carro, equipes, pilotos e circuitos são originais. Feito com [Three.js](https://threejs.org) e física escrita para o jogo, sem instalar nada: roda no Linux, no Windows e no Mac, no Firefox, Chrome ou Edge.

Desenvolvido por Anderson Höfelmann **com ajuda de IA** (Claude, da Anthropic).

| Câmera atrás | Cockpit |
|---|---|
| ![Câmera atrás do carro](docs/atras.png) | ![Câmera no cockpit](docs/cockpit.png) |

## O que já tem (etapa 1)

- **Física de verdade, a 240 passos por segundo:**
  - pneus com curva de aderência, limite combinado (frear ou acelerar tira aderência na curva), temperatura e desgaste;
  - pressão aerodinâmica que cresce com a velocidade, arrasto, vácuo e asa móvel (DRS) nas retas marcadas;
  - transferência de peso na freada, na aceleração e nas curvas;
  - motor V6 com curva de potência, câmbio de 8 marchas, freio-motor e consumo de combustível;
  - grama e zebras mudam a aderência e fazem o carro tremer; subidas e descidas mudam a aceleração.

  Números medidos nos testes automáticos: 0 a 100 km/h em 2,8 s, 0 a 200 em 5,1 s, máxima de 335 km/h (348 com asa móvel e vácuo), frenagem de 200 a 0 em 56 m, 5 g freando, 2,3 g em curva lenta e 4 g em curva rápida.
- **Circuito Serra Alta:** 4,7 km, 14 curvas, 20 m de desnível, zebras, área de escape, barreiras, arquibancadas, boxes, pórtico de largada e placas de 150/100/50 m antes das freadas fortes.
- **Duas câmeras:** atrás do carro e no cockpit, com halo, retrovisores e o visor do volante (marcha, velocidade, diferença para a melhor volta).
- **Treino livre** e **contra o relógio** com **carro fantasma** da sua melhor volta e **diferença ao vivo**. Volta inválida quando as quatro rodas saem da pista. Setores coloridos (roxo = melhor de todos, verde = perto, amarelo = mais lento).
- **Ajudas** que dá para ligar uma a uma ou por nível (Iniciante, Intermediário, Simulador): ABS, controle de tração, linha ideal colorida na pista, câmbio automático, direção suavizada e freio automático nas curvas.
- **Som gerado no navegador:** motor que muda com o giro e o acelerador, pneus cantando, vento, zebra e grama.
- **Controles:** teclado e controle de videogame (USB ou Bluetooth). Ajustes de câmera, gráficos, sombras e volume ficam salvos.

## Controles

| Comando | Teclado | Controle |
|---|---|---|
| Acelerar | ↑ ou W | Gatilho direito |
| Frear | ↓ ou S | Gatilho esquerdo |
| Virar | ← → ou A D | Alavanca esquerda |
| Marcha + / − (câmbio manual) | E / Q | A / X |
| Asa móvel (na zona) | Espaço | B |
| Câmera | C | Y |
| Voltar à pista | R | Select |
| Pausa | Esc | Start |

## Instalar na hospedagem

1. Envie a pasta do jogo para a hospedagem, por exemplo em `public_html/h-racer/`.
2. Abra `https://seu-site/h-racer/`.
3. Para atualizar depois: abra `https://seu-site/h-racer/atualizador.php` e clique em **Atualizar**. Ele baixa a versão mais nova do GitHub e substitui os arquivos. Os recordes ficam guardados no navegador de cada jogador.

Não precisa de banco de dados. O atualizador precisa de PHP 7.4 ou mais novo.

## Rodar no computador

```bash
python3 -m http.server 8000
```

Depois abra `http://localhost:8000` no navegador. Abrir o `index.html` direto do disco não funciona, porque os navegadores bloqueiam módulos JavaScript fora de um servidor.

## Testes

```bash
node tests/physics_test.mjs
node tests/track_test.mjs
```

## Próximas etapas

2. Mais dois circuitos (um técnico e um de rua), adversários com inteligência artificial e corrida completa com largada parada.
3. Campeonato, volante com ajuste de rotação, toque na tela do celular, replay e acabamento.

## Licença

GPL-3.0-or-later. Usa o Three.js (MIT, em `js/vendor/`).
