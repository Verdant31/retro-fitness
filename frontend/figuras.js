"use strict";

// Bonecos animados da modalidade mais feita.
// Quadro de 100x100, chão em y = 90, disco lima de raio 64 atrás.

(() => {
  const NS = "http://www.w3.org/2000/svg";
  const GRAU = Math.PI / 180;
  const QUADRO = 132, BORDA = 16, RAIO_DISCO = 64;

  const P = (x, y) => ({ x, y });
  // Ângulo 0 aponta para baixo, 90 para a frente (direita), 180 para cima.
  const pol = (o, ang, l) => P(o.x + l * Math.sin(ang * GRAU), o.y + l * Math.cos(ang * GRAU));
  const meio = (a, b, f) => P(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
  const f1 = (n) => Math.round(n * 10) / 10;
  const linha = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${f1(p.x)} ${f1(p.y)}`).join(" ");
  const circulo = (c, r) => `M${f1(c.x - r)} ${f1(c.y)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const elipse = (c, rx, ry) => `M${f1(c.x - rx)} ${f1(c.y)} a${f1(rx)} ${ry} 0 1 0 ${f1(2 * rx)} 0 a${f1(rx)} ${ry} 0 1 0 ${f1(-2 * rx)} 0`;

  // Cinemática inversa de dois ossos: devolve a articulação do meio.
  // `escolhe` recebe as duas soluções possíveis e decide qual usar.
  function ik(a, alvo, l1, l2, escolhe) {
    let dx = alvo.x - a.x, dy = alvo.y - a.y;
    let d = Math.hypot(dx, dy);
    const max = l1 + l2 - 0.01;
    if (d > max) { dx *= max / d; dy *= max / d; d = max; }
    const base = Math.atan2(dy, dx);
    const ang = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const s1 = P(a.x + l1 * Math.cos(base + ang), a.y + l1 * Math.sin(base + ang));
    const s2 = P(a.x + l1 * Math.cos(base - ang), a.y + l1 * Math.sin(base - ang));
    return escolhe(s1, s2) ? s1 : s2;
  }
  const maisBaixo = (a, b) => a.y > b.y;
  const maisAFrente = (a, b) => a.x > b.x;
  const maisAtras = (a, b) => a.x < b.x;

  const TRONCO = 25, COXA = 19, CANELA = 19, BRACO = 13.5, ANTEBRACO = 12.5;

  function desenho() {
    const lista = [];
    const traco = (pts, cor, w, alfa = 1) => lista.push({ d: linha(pts), cor, w, alfa });
    const cheio = (d, cor, alfa = 1) => lista.push({ d, cor, cheio: true, alfa });
    return {
      lista, traco, cheio,
      sombra(x, rx) { cheio(elipse(P(x, 91), rx, 2.6), "tinta", 0.18); },
      cabeca(c) { cheio(circulo(c, 7.6), "tinta"); },
      capacete(c, cor) { cheio(`M${f1(c.x - 8.6)} ${f1(c.y + 0.5)} A8.6 8.6 0 0 1 ${f1(c.x + 8.6)} ${f1(c.y + 0.5)} Z`, cor); },
      perna(quadril, joelho, pe, dirPe, alfa = 1) {
        const ponta = pol(pe, dirPe, 5.5), coxa = meio(quadril, joelho, 0.5);
        if (alfa === 1) {
          traco([meio(quadril, joelho, 0.55), joelho, pe], "lima", 12.6);
          traco([pe, ponta], "lima", 11.5);
        }
        traco([quadril, joelho, pe], "tinta", 8.6);
        traco([pe, ponta], "tinta", 7.5);
        traco([quadril, coxa], "tinta", 12.5);
      },
      braco(ombro, cotovelo, mao, alfa = 1, manga = true) {
        const topo = meio(ombro, cotovelo, 0.42);
        if (alfa === 1) {
          traco([meio(ombro, cotovelo, 0.5), cotovelo, mao], "lima", 11.4);
          cheio(circulo(mao, 5.7), "lima");
        }
        traco([ombro, cotovelo, mao], "tinta", 7.4);
        cheio(circulo(mao, 3.7), "tinta");
        if (manga) traco([ombro, topo], "tinta", 10.5);
      },
      troncoLado(pescoco, quadril) {
        const pts = [meio(pescoco, quadril, 0.06), meio(pescoco, quadril, 0.95)];
        traco(pts, "tinta", 17);
      },
      troncoFrente(omE, omD, qE, qD) {
        lista.push({ d: `${linha([omE, omD, qD, qE])} Z`, cor: "tinta", cheio: true, w: 7, alfa: 1, contorno: true });
      },
      velocidade(t, ys, x0 = 4) {
        ys.forEach((y, i) => {
          const o = ((t * 70 + i * 11) % 26);
          traco([P(x0 + 22 - o, y), P(x0 + 30 - o, y)], "tinta", 3.4, Math.max(0, 1 - o / 26) * 0.8);
        });
      },
    };
  }

  function passada(t, { periodo, inclina, quique, coxa, coxaBase, flexao, flexaoBase, fase, braco, antebraco, x = 48 }) {
    const g = desenho();
    const phi = (2 * Math.PI * t) / periodo;
    const quadril = P(x, 51 + quique * Math.cos(2 * phi));
    const pescoco = pol(quadril, 180 - inclina, TRONCO);
    const cabeca = pol(pescoco, 180 - inclina + 4, 10.5);
    const ombro = pol(pescoco, -inclina, 3.5);
    const perna = (psi) => {
      const ct = coxaBase + coxa * Math.sin(psi);
      const fl = flexaoBase + flexao * (0.5 + 0.5 * Math.cos(psi + fase));
      const joelho = pol(quadril, ct, COXA);
      const ac = ct - fl;
      return [quadril, joelho, pol(joelho, ac, CANELA), ac + 90];
    };
    const bracoEm = (psi) => {
      const bu = braco * Math.sin(psi) - 4;
      const cot = pol(ombro, bu, BRACO);
      return [ombro, cot, pol(cot, bu + antebraco, ANTEBRACO)];
    };
    return { g, phi, quadril, pescoco, cabeca, ombro, perna, bracoEm };
  }

  function corrida(t) {
    const c = passada(t, { periodo: 0.72, inclina: 13, quique: 1.8, coxa: 40, coxaBase: 10, flexao: 80, flexaoBase: 15, fase: Math.PI / 4, braco: 52, antebraco: 92 });
    const { g, phi } = c;
    g.velocidade(t, [38, 52, 66]);
    g.sombra(c.quadril.x + 2, 15 - 1.5 * Math.cos(2 * phi));
    g.braco(...c.bracoEm(phi), 0.5, false);
    g.perna(...c.perna(phi + Math.PI), 0.5);
    g.troncoLado(c.pescoco, c.quadril);
    g.perna(...c.perna(phi));
    g.cabeca(c.cabeca);
    g.braco(...c.bracoEm(phi + Math.PI));
    return g.lista;
  }

  function caminhada(t, trilha = false) {
    const c = passada(t, {
      periodo: trilha ? 1.3 : 1.15, inclina: trilha ? 8 : 4, quique: 1, coxa: 24, coxaBase: 4,
      flexao: 42, flexaoBase: 6, fase: Math.PI / 3, braco: trilha ? 22 : 30, antebraco: 22, x: 52,
    });
    const { g, phi } = c;
    if (trilha) {
      const o = (t * 9) % 70;
      for (const base of [-20, 50, 120]) {
        const x = base - o;
        g.cheio(`M${f1(x)} 90 L${f1(x + 24)} 56 L${f1(x + 48)} 90 Z`, "tinta", 0.13);
        g.cheio(`M${f1(x + 30)} 90 L${f1(x + 46)} 68 L${f1(x + 62)} 90 Z`, "tinta", 0.09);
      }
    }
    g.sombra(c.quadril.x, 14);
    g.braco(...c.bracoEm(phi), 0.5, false);
    g.perna(...c.perna(phi + Math.PI), 0.5);
    if (trilha) g.traco([P(c.pescoco.x - 7, c.pescoco.y + 3), P(c.quadril.x - 7, c.quadril.y - 7)], "tinta", 12);
    g.troncoLado(c.pescoco, c.quadril);
    g.perna(...c.perna(phi));
    g.cabeca(c.cabeca);
    if (trilha) g.capacete(c.cabeca, "tinta");
    const frente = c.bracoEm(phi + Math.PI);
    g.braco(...frente);
    if (trilha) {
      const mao = frente[2];
      g.traco([P(mao.x - 1, mao.y - 5), P(mao.x + 8, 90)], "tinta", 2.6);
    }
    return g.lista;
  }

  function bike(t) {
    const g = desenho();
    const phi = (2 * Math.PI * t) / 0.8;
    const tras = P(22, 71), frente = P(80, 71), r = 15, pedivela = P(47, 71);
    const selim = P(42, 50), guidao = P(69, 47);
    g.velocidade(t, [44, 58], -2);
    g.sombra(51, 34);
    const quadril = P(41, 46);
    const pedais = [pol(pedivela, phi / GRAU, 7.5), pol(pedivela, phi / GRAU + 180, 7.5)];
    const pernaAte = (pedal, alfa) => {
      const pe = P(pedal.x, pedal.y - 2.5);
      g.perna(quadril, ik(quadril, pe, COXA, CANELA, maisAFrente), pe, 95, alfa);
    };
    pernaAte(pedais[1], 0.5);
    for (const c of [tras, frente]) {
      g.lista.push({ d: circulo(c, r), cor: "tinta", w: 3.6, alfa: 1 });
      for (let k = 0; k < 3; k++) {
        const a = (phi / GRAU) * 1.3 + k * 60;
        g.traco([pol(c, a, r - 1), pol(c, a + 180, r - 1)], "tinta", 1.3, 0.8);
      }
      g.cheio(circulo(c, 2.4), "tinta");
    }
    g.traco([tras, pedivela, selim, tras], "tinta", 3.6);
    g.traco([selim, guidao], "tinta", 3.6);
    g.traco([pedivela, guidao], "tinta", 3.6);
    g.traco([guidao, frente], "tinta", 3.6);
    g.traco([guidao, P(70, 40), P(76, 40)], "tinta", 3.6);
    g.traco([P(36, 47.5), P(46, 47.5)], "tinta", 5);
    g.traco([pedais[1], pedivela, pedais[0]], "tinta", 3);
    const pescoco = pol(quadril, 127, TRONCO);
    const cabeca = pol(pescoco, 136, 10.2);
    const ombro = pol(pescoco, -53, 3.5);
    g.troncoLado(pescoco, quadril);
    pernaAte(pedais[0], 1);
    g.cabeca(cabeca);
    g.capacete(cabeca, "tinta");
    const mao = P(75.5, 40.5);
    g.braco(ombro, ik(ombro, mao, BRACO, ANTEBRACO, maisBaixo), mao);
    return g.lista;
  }

  function natacao(t) {
    const g = desenho();
    const phi = (2 * Math.PI * t) / 1.4;
    const agua = 63;
    const quadril = P(32, 60 + 0.8 * Math.sin(phi * 2));
    const pescoco = P(58, 57.5);
    const cabeca = P(66.5, 56 + 1.2 * Math.sin(phi));
    const ombro = P(56, 58);
    const perna = (k, alfa) => {
      const joelho = pol(quadril, -86 + 9 * Math.sin(2 * phi + k), 15.5);
      const pe = pol(joelho, -86 + 16 * Math.sin(2 * phi + k - 0.9), 15.5);
      const ponta = pol(pe, -86 + 16 * Math.sin(2 * phi + k - 0.9) - 70, 5);
      if (alfa === 1) { g.traco([meio(quadril, joelho, 0.55), joelho, pe], "lima", 12.6); g.traco([pe, ponta], "lima", 11); }
      g.traco([quadril, joelho, pe], "tinta", 8.6);
      g.traco([pe, ponta], "tinta", 7);
    };
    const bracada = (k, alfa) => {
      const a = 270 - (phi / GRAU) - k;
      const fora = Math.cos(a * GRAU) < 0; // apontando para cima: braço no ar
      const cot = pol(ombro, a, BRACO + 1);
      const mao = pol(cot, a + (fora ? -28 : 8), ANTEBRACO + 1);
      g.braco(ombro, cot, mao, alfa, false);
    };
    bracada(180, 0.55);
    perna(Math.PI, 0.55);
    g.traco([quadril, pescoco], "tinta", 15);
    perna(0, 1);
    g.cabeca(cabeca);
    g.capacete(cabeca, "tinta");
    g.traco([P(cabeca.x + 2, cabeca.y - 1.5), P(cabeca.x + 7.4, cabeca.y - 1.5)], "lima", 2.4);
    bracada(0, 1);
    const onda = [];
    for (let x = -20; x <= 124; x += 4) onda.push(P(x, agua + 2.2 * Math.sin(x / 7 + t * 4.2)));
    g.cheio(`${linha(onda)} L124 130 L-20 130 Z`, "azul", 0.82);
    g.traco(onda, "papel", 2.4, 0.9);
    return g.lista;
  }

  function forca(t) {
    const g = desenho();
    const phi = (2 * Math.PI * t) / 2.3;
    const p = 0.5 - 0.5 * Math.cos(phi);
    const sobe = p * p * (3 - 2 * p);
    const barra = 31 - 23 * sobe;
    const dip = 2 * Math.max(0, Math.sin(phi)) * (1 - sobe);
    const cabeca = P(50, 20.5 + dip);
    const omE = P(40.5, 34 + dip), omD = P(59.5, 34 + dip);
    const qE = P(45, 54 + dip), qD = P(55, 54 + dip);
    const peE = P(41, 89), peD = P(59, 89);
    g.sombra(50, 20);
    const jE = ik(qE, peE, COXA, CANELA, maisAtras);
    const jD = ik(qD, peD, COXA, CANELA, maisAFrente);
    g.perna(qE, jE, peE, -100);
    g.perna(qD, jD, peD, 100);
    g.troncoFrente(omE, omD, qD, qE);
    g.cabeca(cabeca);
    const mE = P(33.5, barra), mD = P(66.5, barra);
    g.braco(omE, ik(omE, mE, BRACO, ANTEBRACO, (a, b) => a.x + a.y * 0.3 < b.x + b.y * 0.3), mE);
    g.braco(omD, ik(omD, mD, BRACO, ANTEBRACO, (a, b) => a.x - a.y * 0.3 > b.x - b.y * 0.3), mD);
    g.traco([P(7, barra), P(93, barra)], "tinta", 3.2);
    for (const [x, h, w, cor] of [[13, 12, 7.5, "tinta"], [20.5, 8, 5, "tinta"], [87, 12, 7.5, "tinta"], [79.5, 8, 5, "tinta"]]) {
      g.traco([P(x, barra - h), P(x, barra + h)], cor, w);
    }
    g.cheio(circulo(mE, 3.9), "tinta");
    g.cheio(circulo(mD, 3.9), "tinta");
    return g.lista;
  }

  function polichinelo(t) {
    const g = desenho();
    const phi = (2 * Math.PI * t) / 0.95;
    const p = 0.5 - 0.5 * Math.cos(phi);
    const pulo = -3.5 * Math.abs(Math.sin(phi));
    const cabeca = P(50, 20.5 + pulo);
    const omE = P(41, 34 + pulo), omD = P(59, 34 + pulo);
    const qE = P(45.5, 54 + pulo), qD = P(54.5, 54 + pulo);
    g.sombra(50, 16 + 3 * p + pulo * 0.6);
    const abre = 5 + 15 * p;
    const pernaLado = (q, s) => {
      const j = pol(q, s * abre, COXA);
      const pe = pol(j, s * (abre - 3), CANELA);
      g.perna(q, j, pe, s * 100);
    };
    pernaLado(qE, -1);
    pernaLado(qD, 1);
    g.troncoFrente(omE, omD, qD, qE);
    g.cabeca(cabeca);
    const ergue = 16 + 152 * p;
    const bracoLado = (o, s) => {
      const c = pol(o, s * ergue, BRACO);
      g.braco(o, c, pol(c, s * (ergue + 14 - 10 * p), ANTEBRACO));
    };
    bracoLado(omE, -1);
    bracoLado(omD, 1);
    return g.lista;
  }

  const POSES = {
    forca, corrida, bike, natacao, polichinelo,
    caminhada: (t) => caminhada(t, false),
    trilha: (t) => caminhada(t, true),
  };
  const ZOOM = { forca: 1.12, corrida: 1.18, bike: 1.02, natacao: 1.12, polichinelo: 1.18, caminhada: 1.22, trilha: 1.1 };
  const zoomDe = (chave) => ZOOM[chave] || 1;

  const FOTO = { forca: 1.15, corrida: 0.18, bike: 0.1, natacao: 0.5, polichinelo: 0.47, caminhada: 0.29, trilha: 0.33 };

  const DA_MODALIDADE = {
    "Musculação": "forca", "Escada": "forca", "Treino livre": "polichinelo",
    "Corrida": "corrida", "Corrida em trilha": "corrida",
    "Caminhada": "caminhada", "Trekking": "trilha", "Trilha": "trilha",
    "Ciclismo": "bike", "Bike indoor": "bike",
    "Natação": "natacao",
  };
  const deModalidade = (nome) => DA_MODALIDADE[nome] || "polichinelo";

  const PARADO = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function svg(chave) {
    const pose = POSES[chave] || POSES.polichinelo;
    const el = document.createElementNS(NS, "svg");
    el.setAttribute("viewBox", `${-BORDA} ${-BORDA} ${QUADRO} ${QUADRO}`);
    el.setAttribute("aria-hidden", "true");
    el.classList.add("figura", `figura-${chave}`);
    const id = `recorte-${Math.random().toString(36).slice(2, 8)}`;
    const recorte = document.createElementNS(NS, "clipPath");
    recorte.id = id;
    const forma = document.createElementNS(NS, "path");
    forma.setAttribute("d", circulo(P(50, 50), RAIO_DISCO));
    recorte.append(forma);
    const disco = document.createElementNS(NS, "path");
    disco.setAttribute("d", circulo(P(50, 50), RAIO_DISCO));
    disco.classList.add("figura-disco");
    const dentro = document.createElementNS(NS, "g");
    dentro.setAttribute("clip-path", `url(#${id})`);
    const escala = document.createElementNS(NS, "g");
    const z = zoomDe(chave);
    escala.setAttribute("transform", `translate(50 56) scale(${z}) translate(-50 -56)`);
    dentro.append(escala);
    el.append(recorte, disco, dentro);

    const pecas = [];
    const pintar = (t) => {
      const lista = pose(t);
      while (pecas.length < lista.length) { const p = document.createElementNS(NS, "path"); escala.append(p); pecas.push(p); }
      lista.forEach((c, i) => {
        const p = pecas[i];
        p.setAttribute("d", c.d);
        p.style.opacity = c.alfa;
        if (c.cheio) {
          p.style.fill = `var(--${c.cor})`;
          p.style.stroke = c.contorno ? `var(--${c.cor})` : "none";
          p.style.strokeWidth = c.contorno ? c.w : 0;
        } else {
          p.style.fill = "none";
          p.style.stroke = `var(--${c.cor})`;
          p.style.strokeWidth = c.w;
        }
      });
      for (let i = lista.length; i < pecas.length; i++) pecas[i].setAttribute("d", "");
    };

    let t = FOTO[chave] || 0, antes = null, quadros = 0;
    pintar(t);
    if (!PARADO) {
      const quadro = (agora) => {
        quadros++;
        if (!el.isConnected && quadros > 2) return;
        const pausado = el.closest(".pausado");
        if (antes != null && !pausado) t += Math.min(0.1, (agora - antes) / 1000);
        antes = agora;
        pintar(t);
        requestAnimationFrame(quadro);
      };
      requestAnimationFrame(quadro);
    }
    return el;
  }

  function desenhar(ctx, chave, x, y, tam, cor, t = FOTO[chave] || 0) {
    const pose = POSES[chave] || POSES.polichinelo;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(tam / QUADRO, tam / QUADRO);
    ctx.translate(BORDA, BORDA);
    const disco = new Path2D(circulo(P(50, 50), RAIO_DISCO));
    ctx.fillStyle = cor("lima");
    ctx.fill(disco);
    ctx.clip(disco);
    const z = zoomDe(chave);
    ctx.translate(50, 56); ctx.scale(z, z); ctx.translate(-50, -56);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const c of pose(t)) {
      const caminho = new Path2D(c.d);
      ctx.globalAlpha = c.alfa;
      if (c.cheio) {
        ctx.fillStyle = cor(c.cor); ctx.fill(caminho);
        if (c.contorno) { ctx.strokeStyle = cor(c.cor); ctx.lineWidth = c.w; ctx.stroke(caminho); }
      } else if (c.w > 0) {
        ctx.strokeStyle = cor(c.cor); ctx.lineWidth = c.w; ctx.stroke(caminho);
      }
    }
    ctx.restore();
  }

  window.Figuras = { svg, desenhar, deModalidade, POSES, zoomDe };
})();
