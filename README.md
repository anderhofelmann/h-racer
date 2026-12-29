# H-Racer

> [!WARNING]
> **Versão alfa (0.1.0-alfa), etapas 1 a 3 prontas.** Três pistas, treino, contra o relógio, corrida contra até 19 adversários, campeonato, replay, volante e celular. Testado em navegador automatizado; o retorno de quem joga vai guiar os próximos ajustes.

**Simulador de corrida de fórmula no navegador, com física realista.** Carro, equipes, pilotos e circuitos são originais. Feito com [Three.js](https://threejs.org) e física escrita para o jogo, sem instalar nada: roda no Linux, no Windows e no Mac, no Firefox, Chrome ou Edge.

Desenvolvido por Anderson Höfelmann **com ajuda de IA** (Claude, da Anthropic).

| Largada | Circuito de rua |
|---|---|
| ![Grid de largada com as luzes](docs/largada.png) | ![Circuito de Rua do Porto](docs/porto.png) |

| Câmera atrás | Cockpit |
|---|---|
| ![Câmera atrás do carro](docs/atras.png) | ![Câmera no cockpit](docs/cockpit.png) |

| Campeonato | Replay com câmera de TV |
|---|---|
| ![Tabela do campeonato](docs/campeonato.png) | ![Replay com câmera na beira da pista](docs/replay.png) |

| Chuva | Fim de tarde |
|---|---|
| ![Corrida na chuva com spray](docs/chuva.png) | ![Corrida no fim de tarde](docs/tarde.png) |

| No celular |
|---|
| ![Controles de toque no celular deitado](docs/celular.png) |

## O que já tem

### Melhorias depois da etapa 3

- **Sua equipe (garagem):** nome da equipe, cor principal e de destaque do carro, cores do capacete e o patrocinador de cada lugar (laterais, tampa do motor, asa traseira), inclusive um texto seu. Vale para você e para o companheiro de equipe, e o carro ao fundo muda na hora.
- **Terceiro visual, "Moderna angulosa":** faces retas, saídas de ar nas laterais, câmera em "T" no alto, difusor com aletas e luz de chuva grande.
- **Numeração pela temporada passada (simulada):** a equipe campeã usa os números 1 e 2, a vice o 3 e o 4, e assim por diante; o melhor piloto de cada equipe fica com o número menor. Dois carros por equipe, com o mesmo visual.
- **Som:** camada de ronco uma oitava abaixo no motor, freios e pneus audíveis também com ABS (antes o pneu só chiava com a roda travada).

- **Visual "Fórmula moderna"** para os carros (Ajustes → Visual dos carros): bico longo e fino, asa dianteira de vários planos, laterais com recorte, assoalho largo, barbatana, asa traseira grande com placas na cor da equipe e rodas com calota. O visual original continua disponível.
- **Posição bem grande no alto da tela** durante a corrida, piscando verde quando ganha e vermelho quando perde uma posição.
- **Asa móvel automática** nas ajudas de pilotagem: abre sozinha na zona quando permitido e fecha ao frear.
- **Chegada de quem leva volta:** depois da bandeirada, cada carro cruza a linha uma vez e fica atrás de quem completou todas as voltas.
- **Propagandas** de Andersoft, Casas Curitiba e Brise Esquadrias (com os sites) nos guardrails e muros dos três circuitos.

- **Mixer de som** em Ajustes: volumes separados para geral, motor, efeitos, outros carros e rádio, cada um com botão de teste, e "▶ Tudo" para ouvir a mistura completa. Quando o engenheiro fala, os outros sons abaixam sozinhos.
- **Patrocinadores nas carenagens:** os carros da Höfelmann Racing levam Casas Curitiba (laterais), Brise Esquadrias (tampa do motor) e Andersoft (asa traseira); as outras equipes têm patrocinadores inventados. Os logos ficam em `img/patrocinadores/`.
- **Propagandas do guardrail** agora leem certo dos dois lados da pista (a da direita estava espelhada).

- **Som novo do motor:** V6 turbo em camadas (explosões, grave do virabrequim, escapamento, assobio do turbo), corte e estalo nas trocas de marcha e estouros no escapamento ao tirar o pé. Também: ronco dos freios, tremor da zebra no ritmo das faixas, grama, batidas e os dois carros mais próximos com posição no estéreo e efeito Doppler.
- **Rádio da equipe:** o engenheiro fala com você pelo nome (o de Ajustes), com voz em português e legenda na tela: instruções no grid e estratégia de pneus, largada, posição e diferença para quem está perto a cada volta, ultrapassagens, pneus frios ou superaquecidos, desgaste e chamada para o box, avarias, limites de pista, parada nos boxes, última volta e resultado. Na classificação, diz sua posição provisória. Liga e desliga em Ajustes (dá para deixar só a legenda).
- **Câmera de perseguição** segue a trajetória do carro, com apoio no eixo traseiro: o bico entra na curva e a traseira fica firme, sem "balançar" a cada toque no volante.
- **Marcha ré:** no câmbio automático, segure o freio com o carro parado; no manual, reduza da primeira.
- **Cenário plano e limpo:** sem relevo nem árvores, com barreiras que não se dobram nas curvas fechadas.

- **Acerto do carro** por pista (menu e pausa): asa (velocidade na reta × aderência nas curvas), balanço de freio e marchas curtas ou longas.
- **Telemetria** na pausa: gráfico de velocidade da última volta contra a melhor, acelerador e freio, e em qual setor você perdeu mais tempo.
- **Danos:** batida forte quebra a asa dianteira (o carro perde pressão aerodinâmica e sai de frente); o conserto é feito na parada nos boxes. Dá para desligar na preparação da corrida.
- **Ranking online** por pista: coloque seu nome em Ajustes e, a cada novo recorde no Contra o relógio (pista seca), seu tempo entra no ranking da sua hospedagem. Os 5 melhores aparecem no cartão da pista. Usa o PHP da hospedagem e grava em `data/` (protegida pelo `data/.htaccess`).
- **Correção:** o tempo do terceiro setor era calculado errado.

- **Paradas nos boxes e estratégia de pneus:** quatro compostos (Macio: mais rápido e gasta logo; Médio; Duro: dura mais; Chuva). O pneu perde aderência aos poucos e "cai" no fim da vida. Aperte **B** para pedir box (**N** escolhe o pneu): o carro entra sozinho na faixa a 80 km/h, para, troca os pneus e volta. Os adversários planejam as paradas pelo desgaste, e cada um larga com um composto, então as estratégias variam. Na preparação da corrida: pneu de largada e desgaste (Desligado, Normal ou Alto).
- **Clima e horário:** chuva (menos aderência para todos, spray atrás dos carros, asfalto brilhando, céu fechado e luz traseira piscando) e corridas no fim de tarde. Escolha Seco, Chuva ou Sorteado e Dia ou Fim de tarde no cartão da pista.
- **Retrovisores funcionando** na câmera do cockpit (dá para desligar em Ajustes).
- **Classificação no campeonato:** antes de cada etapa, até 3 voltas lançadas; os adversários fazem as voltas deles na mesma física e o melhor tempo de cada um define o grid.
- **Curvas finais do Vale Verde e do Porto alargadas:** tinham um "cotovelo" que fazia carros escaparem.
- **Limites de pista na corrida:** passar com as quatro rodas para fora numa curva dá aviso; a cada 3 avisos, +5 s no tempo final (aparece no resultado e conta no campeonato).
- **Marcas de pneu** no asfalto, **fumaça** quando a roda trava ou patina e **poeira/grama** quando o carro sai da pista.
- **Som dos adversários** por perto, com o efeito de aproximação (Doppler).
- **Ajuste automático de gráficos:** se o jogo começar a travar, a resolução baixa sozinha e volta quando sobra fôlego (pode desligar em Ajustes).
- **Instalar como app:** no celular, "Adicionar à tela inicial" abre o jogo em tela cheia e deitado, com ícone próprio.

### Etapa 3: campeonato, replay, volante e celular

- **Campeonato:** temporada nas três pistas com 5, 11 ou 19 adversários. Pontos para os dez primeiros (25, 18, 15, 12, 10, 8, 6, 4, 2, 1) e mais 1 para a volta mais rápida. Tabelas de pilotos e de equipes, e o grid de cada etapa segue a classificação. A temporada fica salva no navegador: dá para parar e continuar depois.
- **Resultado completo:** quando você cruza a linha, os outros terminam a volta antes de aparecer o resultado.
- **Replay** da corrida inteira, com todos os carros. Câmeras de TV na beira da pista (com zoom), atrás do carro e a bordo; escolha qualquer piloto, pause, avance e mude a velocidade (¼× a 4×).
- **Volante e pedais:** calibração guiada (gire, pise o acelerador, pise o freio, aperte as borboletas) e ajuste do giro do volante (180° a 1080°).
- **Vibração** no controle (batidas e zebras) e no celular.
- **Celular e tablet:** pedais na tela, direção arrastando o dedo ou inclinando o aparelho, tela cheia ao largar e menu que cabe com o celular deitado.
- **Carro com acabamento novo:** carroceria lisa, pintura com verniz e pneus arredondados.
- **Halo como o piloto vê:** na câmera do cockpit o pilar central fica quase transparente, como na visão com os dois olhos. Em Ajustes dá para deixar sólido ou esconder.

### Etapa 2: corrida

- **Três pistas originais:**

  | Pista | Extensão | Curvas | Estilo |
  |---|---|---|---|
  | Circuito Serra Alta | 4,7 km | 14 | rápida, com 20 m de desnível |
  | Autódromo Vale Verde | 3,5 km | 13 | técnica, curvas lentas e subidas |
  | Circuito de Rua do Porto | 3,4 km | 11 | rua estreita, muros colados na pista, prédios |
- **Corrida contra até 19 adversários** de 10 equipes inventadas, cada piloto com o seu nível. Eles usam a mesma física do seu carro: seguem a linha ideal, ultrapassam pelo lado livre, se defendem, aproveitam o vácuo e voltam para a pista se rodarem.
- **Largada parada** com as cinco luzes, **vácuo** (menos arrasto atrás de outro carro), **asa móvel** só até 1 segundo atrás de alguém (como nas corridas de verdade) e **batidas** entre carros.
- **Preparação:** número de adversários (5, 11 ou 19), voltas (3, 5 ou 10), dificuldade (Fácil, Médio, Difícil) e posição no grid (Último, Meio ou Pole).
- **Na tela:** sua posição, torre com os líderes e quem está perto de você, adversários no mapa, bandeira quadriculada e **resultado** com tempos e a volta mais rápida.

### Etapa 1: pilotagem

- **Física de verdade, a 240 passos por segundo:**
  - pneus com curva de aderência, limite combinado (frear ou acelerar tira aderência na curva), temperatura e desgaste;
  - pressão aerodinâmica que cresce com a velocidade, arrasto, vácuo e asa móvel (DRS) nas retas marcadas;
  - transferência de peso na freada, na aceleração e nas curvas;
  - motor V6 com curva de potência, câmbio de 8 marchas, freio-motor e consumo de combustível;
  - grama e zebras mudam a aderência e fazem o carro tremer; subidas e descidas mudam a aceleração.

  Números medidos nos testes automáticos: 0 a 100 km/h em 2,8 s, 0 a 200 em 5,1 s, máxima de 335 km/h (348 com asa móvel e vácuo), frenagem de 200 a 0 em 56 m, 5 g freando, 2,3 g em curva lenta e 4 g em curva rápida.
- **Pistas com tudo o que um autódromo tem:** zebras, área de escape, barreiras, arquibancadas, boxes, pórtico de largada e placas de 150/100/50 m antes das freadas fortes.
- **Duas câmeras:** atrás do carro e no cockpit, com halo, retrovisores e o visor do volante (marcha, velocidade, diferença para a melhor volta).
- **Treino livre** e **contra o relógio** com **carro fantasma** da sua melhor volta e **diferença ao vivo**. Volta inválida quando as quatro rodas saem da pista. Setores coloridos (roxo = melhor de todos, verde = perto, amarelo = mais lento).
- **Ajudas** que dá para ligar uma a uma ou por nível (Iniciante, Intermediário, Simulador): ABS, controle de tração, linha ideal colorida na pista, câmbio automático, direção suavizada e freio automático nas curvas.
- **Som gerado no navegador:** motor que muda com o giro e o acelerador, pneus cantando, vento, zebra e grama.
- **Controles:** teclado e controle de videogame (USB ou Bluetooth). Ajustes de câmera, gráficos, sombras e volume ficam salvos.

### Comissários de prova

Toda batida entre carros com você envolvido (a partir de uns 25 km/h de diferença) fica **sob investigação** dos comissários, que analisam o instante do contato: quem estava rodado, quem acertou a traseira de quem, quem jogou o carro para o lado do outro e se o culpado freou ou acelerou. Alguns segundos depois sai a decisão, na tela e no rádio:

- **sem punição**: incidente de corrida;
- **+5 s** por causar a colisão, **+10 s** se o outro carro ficou danificado;
- **+10 s e advertência** se a manobra foi intencional (jogar o carro de lado sem frear, ou acertar a traseira acelerando);
- **bandeira preta (desclassificação)** se a manobra intencional destruiu o outro carro, se houver uma segunda manobra intencional depois da advertência, ou depois de quatro colisões causadas.

Vale também para os adversários que batem em você. As punições de tempo entram no resultado final; quem é desclassificado sai da prova e não pontua.

### Adversários que quebram, rodam e abandonam

Os adversários também têm problemas, numa média de um abandono por corrida de 5 voltas:

- **Quebras mecânicas** (motor, câmbio, hidráulica, freios, parte elétrica): o carro perde ritmo (o motor solta fumaça), encosta na beira da pista e abandona.
- **Erros de pilotagem**: na entrada de uma curva rápida a traseira escapa e o carro roda. Às vezes ele se recupera; às vezes vai para o muro e o acidente é grave, com resgate. É mais comum na dificuldade fácil.
- **Batidas entre adversários** com os dois andando no sentido da pista podem virar acidente grave. Quem fica com a suspensão destruída encosta e abandona.

A tela e o rádio avisam (quebra, rodada logo à frente, abandono), e o resultado mostra cada abandono com o motivo.

### Acidentes graves

Na corrida, com danos ligados, uma pancada muito forte (de frente para o muro acima de ~110 km/h, ou uma batida violenta envolvendo o seu carro) vira **acidente grave**: o carro capota ou rodopia, perde rodas, espalha destroços e faíscas e fica parado soltando fumaça. Entra a **bandeira amarela** (os adversários tiram o pé no trecho) e o **resgate**: a viatura com giroflex vem pela beira da pista, os socorristas atendem o piloto e o carro é retirado.

Se o acidente for com você, a equipe chama pelo rádio, e aparece o aviso de que **a sua corrida acabou**: dano irrecuperável no carro e lesões no corpo, com atendimento no centro médico do circuito. O resto da corrida é simulado e o resultado mostra o seu **abandono**, que não pontua no campeonato e conta como abandono nas estatísticas da conta. Batidas entre dois adversários só causam dano comum.

### Posição e volta em destaque

No alto da tela, bem grande, ficam a sua posição e a volta atual do total (**P4/12 · VOLTA 2/5**); na última volta o contador fica laranja e mostra **ÚLTIMA VOLTA**. Na classificação aparece a volta lançada (até 3) ou **VOLTA DE SAÍDA**.

### Classificação para o grid

Na **Corrida**, a preparação tem a escolha **Largada**: **classificação na pista** ou **posição definida** (último, meio ou pole). Na classificação você tem até 3 voltas lançadas contra o relógio. Parte do grid (2 a 5 carros) fica na pista junto com você, alternando volta lançada e volta de resfriamento: é preciso ultrapassar quem está devagar, e eles também perdem tempo quando pegam você ou outro carro; vale a melhor volta deles na sessão. Os outros adversários classificam em outro momento (simulados na mesma física) e também podem perder tempo com tráfego. O melhor tempo de cada um define o grid, e a tabela da classificação aparece antes da largada (dá para encerrar antes pela pausa). No **Campeonato**, a mesma escolha fica em **Largada de cada etapa**: classificação na pista ou grid definido pela tabela do campeonato.

### Fiscais de bandeira e outdoors

Postos de fiscais ao longo da pista (a cada ~320 m, atrás do muro, do lado de fora da curva) e um na linha de chegada seguram a bandeira abaixada e a agitam conforme a corrida (também no replay, para a quadriculada): **verde** na largada e quando o trecho é liberado, **amarela** antes de qualquer carro parado, lento, atravessado, rodado, quebrado ou acidentado (até o resgate retirá-lo), **branca** com o resgate na pista, **azul** quando o líder vai colocar uma volta em você, **preta** se você for desclassificado e **quadriculada** na chegada: o fiscal da linha fica numa plataforma colada na pista, do lado dos boxes, com uma bandeira de 3 × 2 m, e começa a agitar quando o líder está a 400 m da linha na última volta. No alto da tela aparece a bandeira e, com amarela, o que há à frente, a distância e por onde passar ("carro parado à esquerda da pista a 330 m · passe pela direita"); o rádio avisa o mesmo. Os adversários também tiram o pé nesses trechos. Cada posto tem ainda um painel luminoso no alto de um poste, acima do muro, que pisca a cor da bandeira; e, com um carro parado ou acidentado na pista, fiscais na beira da pista, do lado do carro, agitam bandeiras amarelas: 4 a partir de 5 segundos antes do local, o mais próximo com duas bandeiras, se o carro está na pista; 2 a partir de 3 segundos antes, com uma bandeira, se está fora da pista mas perto dela; longe da pista, só a bandeira do posto. Vale na corrida, no treino e na classificação.

Outdoors grandes, iluminados e virados para quem vem pilotando ficam antes das freadas, nas saídas de curva e ao longo das retas, com Casas Curitiba e Brise Esquadrias (com os logos), Andersoft, o H-Racer e os patrocinadores das equipes.

Seu carro é sempre o **número 19** (o companheiro de equipe usa o 20); as outras equipes são numeradas pela classificação da temporada passada.

### Música

Três músicas acompanham o jogo (pasta `audio/`): **Grid Position One** no menu e nas telas de ajustes, **Checkered Flag Triumph** durante a pilotagem (corrida, treino e contra o relógio) e **Volta da Vitória** a partir do momento em que você cruza a linha de chegada, até a tela de resultado. A troca entre elas é suave, e a música abaixa um pouco quando o rádio da equipe fala. O volume fica no mixer de **Ajustes → Som**, no canal **Música**, junto com motor, efeitos, outros carros e rádio. Em **Quando tocar música** dá para escolher: **só durante a corrida** (padrão: a música para quando você cruza a linha), corrida e chegada, sempre, ou nunca.

### Conta do jogador

O jogo abre numa tela de **entrar ou cadastrar** (nome, e-mail e senha), como os outros jogos. Depois de entrar, ficam guardados na conta, e não só no navegador:

- ajustes, equipe (cores, capacete, número e patrocinadores) e acertos do carro;
- o campeonato em andamento;
- os recordes de cada pista, com o carro fantasma;
- as estatísticas: corridas, vitórias, pódios, poles, voltas mais rápidas, títulos, pontos e quilômetros, por pista. Elas aparecem em **Seu perfil**, no menu, onde também fica o botão de sair.

Entrando de outro aparelho, tudo volta como estava. Se já havia progresso no navegador antes de existir a conta, ele é levado para a conta no primeiro login. O ranking online só aceita tempos de quem está logado e mostra o nome da conta (primeiro nome e inicial do sobrenome).

Contas e sessões ficam em `data/users` e `data/sessions`, protegidas pelo `data/.htaccess`, e o `atualizador.php` nunca mexe nelas. A pasta `data` precisa aceitar gravação (permissão 755 ou 775). O login com Google também está pronto: basta criar `data/config.json` com `{"google_client_id": "..."}`.

### Desgaste do motor

Ficar muito tempo encostado no limitador com o pé no fundo esquenta o motor (no câmbio manual, ou quando o vácuo leva o giro além do normal). A equipe avisa pelo rádio quando o motor começa a sofrer e quando chega no limite, com dicas (trocar de marcha antes, aliviar no fim das retas, usar o vácuo), e o painel mostra **MOTOR QUENTE**. Se o abuso continua, o motor vai perdendo potência aos poucos, e o rádio avisa a cada 10% de dano. Pilotando normalmente, com troca no ponto certo, o motor não sofre.

### Oval do Planalto

Oval de 4 km, no sentido anti-horário, com duas retas longas, duas curtas e quatro curvas para a esquerda com 10° de inclinação (só nas curvas; as retas são planas). Dá para fazer a volta toda de pé no fundo (média perto de 330 km/h): a disputa é no vácuo, desviando dos adversários e do muro de fora, que fica logo depois da pista. Do lado de dentro, no centro do oval, ficam os boxes; depois da linha azul há brita, que não faz o carro rodar, mas freia bastante (cerca de 20 km/h em 2 s a 300 km/h) para punir quem corta por dentro.

### Curvas inclinadas

Nos autódromos, as curvas mais fortes têm até 4° de inclinação, com o lado de fora mais alto. A inclinação aperta o carro contra o piso e ajuda a segurar o traçado. O circuito de rua é plano. O carro inclina junto com a pista e os adversários usam a inclinação para calcular a velocidade de curva.

### Danos por peça

- **Asa dianteira** (batida de frente): cai aos poucos, um lado e depois o outro; o carro sai de frente.
- **Asa traseira** (batida por trás): some o flap e depois as placas; menos pressão atrás e, quebrada, sem asa móvel.
- **Suspensão** (batida de lado, em outro carro ou no muro): a roda fica torta e o carro puxa para aquele lado. Com a suspensão **quebrada**, o rádio avisa depois de 1 km que ela não vai aguentar; insistindo por 2 km, **a roda se solta**, sai rolando pela pista e aquele canto arrasta no chão, deixando o carro muito instável até o box trocar roda e suspensão.
- **Pneu furado**: em batida lateral forte ou com o pneu no fim da vida; o pneu amassa e quase não segura.
- **Motor**: estraga com giro muito alto (no câmbio manual, muito tempo no limitador); perde potência e solta fumaça. O câmbio recusa a redução que levaria o motor muito além do limite. Não tem conserto durante a corrida.
- Nos boxes a equipe troca as asas e conserta a suspensão (a parada fica mais longa); os adversários danificados tiram o pé e vão para os boxes.

### Boxes

Cada equipe tem sua garagem e sua vaga pintada na faixa dos boxes (na ordem da temporada passada). Na parada, os mecânicos correm para as rodas e os macacos, o carro sobe e as rodas saem e voltam.

## Controles

| Comando | Teclado | Controle | Celular |
|---|---|---|---|
| Acelerar | ↑ ou W | Gatilho direito | Botão ACELERAR |
| Frear | ↓ ou S | Gatilho esquerdo | Botão FREIO |
| Virar | ← → ou A D | Alavanca esquerda | Arrastar o dedo no lado esquerdo (ou inclinar) |
| Marcha + / − (câmbio manual) | E / Q | A / X ou RB / LB | Botões + e − |
| Asa móvel (na zona) | Espaço | B | Botão ASA |
| Câmera | C | Y | CÂM |
| Voltar à pista | R | Select | PISTA |
| Pedir box / trocar o pneu da parada | B / N | Cruz ↑ / ↓ | BOX |
| Pausa | Esc | Start | II |

**Volante:** em Ajustes → Volante e pedais, clique em **Calibrar** e siga os passos. Depois ajuste o **giro do volante** para o mesmo valor configurado no programa do seu volante (900° é o mais comum).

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
node tests/race_test.mjs
node tests/championship_test.mjs
```

## Ideias para depois

Mais pistas, chuva e paradas nos boxes, multijogador e força no volante (force feedback). Mande sugestões!

## Licença

GPL-3.0-or-later. Usa o Three.js (MIT, em `js/vendor/`).
