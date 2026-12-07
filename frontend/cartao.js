"use strict";

// Desenha a tela atual numa imagem 1080x1920 (Stories) e compartilha ou baixa.

const CARTAO_L = 1080, CARTAO_A = 1920, CARTAO_M = 96;
const LARGURA_UTIL = CARTAO_L - 2 * CARTAO_M;
// O conteúdo termina acima do rodapé, e o rodapé acima da faixa de baixo que o
// Instagram cobre (caixa de resposta e "Adicionar legenda").
const FIM_CONTEUDO = 1424;

function corDe(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${nome}`).trim();
}

const ESCURAS = new Set(["tinta", "preto", "oliva", "musgo"]);
const FAIXA_CARTAO = { numero: 600, ranking: 420, quiz: 440, persona: 860, resumo: 300 };
const FONTE_NUM = '"Big Shoulders Display", sans-serif';
const FONTE_TXT = '"Instrument Sans", sans-serif';

function linhas(ctx, texto, largura) {
  const saida = [];
  let linha = "";
  for (const p of texto.split(" ")) {
    const teste = linha ? linha + " " + p : p;
    if (ctx.measureText(teste).width > largura && linha) { saida.push(linha); linha = p; }
    else linha = teste;
  }
  if (linha) saida.push(linha);
  return saida;
}

function blocoTexto(ctx, texto, fonte, entrelinha, antes = 0) {
  ctx.font = fonte;
  const ls = linhas(ctx, texto, LARGURA_UTIL);
  return {
    altura: antes + ls.length * entrelinha,
    desenhar(y) {
      ctx.font = fonte;
      let yy = y + antes;
      for (const l of ls) { yy += entrelinha; ctx.fillText(l, CARTAO_M, yy - entrelinha * 0.22); }
    },
  };
}

function blocoGrande(ctx, texto, teto = 420) {
  ctx.font = `900 100px ${FONTE_NUM}`;
  let tam = Math.min(teto, (100 * LARGURA_UTIL) / ctx.measureText(texto).width);
  let ls = [texto];
  if (tam < 200 && texto.includes(" ")) {
    const maior = Math.max(...texto.split(" ").map((p) => ctx.measureText(p).width));
    tam = Math.min(teto, (100 * LARGURA_UTIL) / maior);
    ctx.font = `900 ${tam}px ${FONTE_NUM}`;
    ls = linhas(ctx, texto, LARGURA_UTIL);
  }
  const passo = tam * 0.86;
  return {
    destaque: true,
    altura: ls.length * passo + 24,
    desenhar(y) {
      ctx.font = `900 ${tam}px ${FONTE_NUM}`;
      let yy = y;
      for (const l of ls) { yy += passo; ctx.fillText(l, CARTAO_M - 6, yy); }
    },
  };
}

function blocoSelos(ctx, selos, cores) {
  const fonte = `600 40px ${FONTE_TXT}`, alt = 66, gap = 14, folga = 26;
  ctx.font = fonte;
  const linhasDe = [[]];
  let x = 0;
  for (const s of selos) {
    const w = ctx.measureText(s).width + 2 * folga;
    if (x + w > LARGURA_UTIL && x > 0) { linhasDe.push([]); x = 0; }
    linhasDe[linhasDe.length - 1].push([s, x, w]);
    x += w + gap;
  }
  return {
    altura: 24 + linhasDe.length * (alt + gap),
    desenhar(y) {
      ctx.font = fonte;
      linhasDe.forEach((linha, i) => {
        const yy = y + 24 + i * (alt + gap);
        for (const [s, xx, w] of linha) {
          ctx.fillStyle = corDe("brasa");
          ctx.beginPath(); ctx.roundRect(CARTAO_M + xx, yy, w, alt, alt / 2); ctx.fill();
          ctx.fillStyle = cores.tinta;
          ctx.fillText(s, CARTAO_M + xx + folga, yy + alt * 0.66);
        }
      });
      ctx.fillStyle = cores.texto;
    },
  };
}

function blocoEspaco(altura) { return { altura, desenhar() {} }; }

function blocosDoConteudo(ctx, tela, cores) {
  const contexto = (t) => blocoTexto(ctx, t, `500 50px ${FONTE_TXT}`, 66);
  const fato = (t) => blocoTexto(ctx, t, `500 46px ${FONTE_TXT}`, 62, 14);
  const b = [];

  if (tela.tipo === "numero") {
    b.push(contexto(tela.contexto));
    b.push(blocoGrande(ctx, tela.numero != null ? fmt.format(tela.numero) : tela.grande));
    if (tela.unidade) b.push(blocoTexto(ctx, tela.unidade, `700 100px ${FONTE_NUM}`, 104), blocoEspaco(20));
    for (const f of tela.fatos || []) b.push(fato(f));
  }

  if (tela.tipo === "marcas") {
    b.push(contexto(tela.contexto));
    const tamFig = 380, largNum = LARGURA_UTIL - tamFig - 20;
    ctx.font = `900 100px ${FONTE_NUM}`;
    const texto = fmt.format(tela.numero);
    const tamNum = Math.min(280, (100 * largNum) / ctx.measureText(texto).width);
    b.push({
      altura: tamFig + 10,
      desenhar(y) {
        const base = y + (tamFig - tamNum * 0.86 - 104) / 2 + tamNum * 0.86;
        ctx.font = `900 ${tamNum}px ${FONTE_NUM}`;
        ctx.fillStyle = cores.destaque;
        ctx.fillText(texto, CARTAO_M - 6, base);
        ctx.fillStyle = cores.texto;
        ctx.font = `700 100px ${FONTE_NUM}`;
        ctx.fillText(tela.unidade, CARTAO_M, base + 104);
        Figuras.desenhar(ctx, tela.figura, CARTAO_L - CARTAO_M - tamFig + 20, y, tamFig, corDe);
      },
    });
    if (tela.serie) b.push({
      placar: true, altura: 0,
      desenhar(y) {
        Graficos.desenharMarcas(ctx, tela.serie, CARTAO_M, y + 40, LARGURA_UTIL, this.altura - 80, { texto: cores.texto, destaque: cores.destaque });
      },
    });
    for (const f of tela.fatos || []) b.push(fato(f));
  }

  if (tela.tipo === "ranking") {
    b.push(contexto(tela.contexto), blocoEspaco(16));
    const tamanhos = [190, 148, 118, 100, 88];
    tela.lista.forEach(([nome, qtd], i) => {
      const tam = tamanhos[i];
      b.push({
        altura: tam + 40,
        desenhar(y) {
          const base = y + tam + 12;
          ctx.font = `900 64px ${FONTE_NUM}`;
          ctx.fillText(String(i + 1), CARTAO_M, base - tam * 0.12);
          ctx.font = `900 ${tam}px ${FONTE_NUM}`;
          const larg = Math.min(ctx.measureText(nome).width, LARGURA_UTIL - 260);
          if (i === 0) ctx.fillStyle = cores.lima;
          ctx.fillRect(CARTAO_M + 70, y + 14, larg + 36, tam * 0.98);
          ctx.fillStyle = i === 0 ? cores.tinta : cores.fundo;
          ctx.fillText(nome, CARTAO_M + 88, base - tam * 0.1, LARGURA_UTIL - 296);
          ctx.fillStyle = cores.texto;
          ctx.font = `900 72px ${FONTE_NUM}`;
          ctx.textAlign = "right";
          ctx.fillText(fmt.format(qtd), CARTAO_L - CARTAO_M, base - tam * 0.12);
          ctx.textAlign = "left";
        },
      });
    });
  }

  if (tela.tipo === "quiz") {
    b.push(contexto(tela.contexto));
    b.push(blocoGrande(ctx, tela.grande, 300));
    const maximo = Math.max(...tela.serie);
    b.push({
      altura: 480,
      desenhar(y) {
        y += 60;
        const gap = 14, larg = (LARGURA_UTIL - gap * 11) / 12, alt = 330;
        tela.serie.forEach((v, i) => {
          const h = Math.max(6, (v / maximo) * alt);
          const x = CARTAO_M + i * (larg + gap);
          ctx.globalAlpha = i === tela.destaque ? 1 : 0.35;
          ctx.fillRect(x, y + 20 + alt - h, larg, h);
          ctx.globalAlpha = 1;
          ctx.font = `700 34px ${FONTE_TXT}`;
          ctx.textAlign = "center";
          ctx.fillText(MESES_LONGOS[i][0].toUpperCase(), x + larg / 2, y + alt + 76);
          ctx.textAlign = "left";
        });
      },
    });
    for (const f of tela.fatos || []) b.push(fato(f));
  }

  if (tela.tipo === "persona") {
    b.push(contexto(tela.contexto));
    b.push(blocoGrande(ctx, tela.grande, 260));
    for (const f of tela.fatos || []) b.push(fato(f));
    if (tela.selos && tela.selos.length) b.push(blocoSelos(ctx, tela.selos, cores));
    if (tela.combina.length) b.push(fato(`Combina com ${tela.combina.join(" e ")}.`));
  }

  return b;
}

function desenharResumo(ctx, tela) {
  const cor = (n) => corDe(n);
  const lima = cor("lima"), papel = cor("papel"), tinta = cor("tinta"), grafite = cor("grafite"), cinza = cor("cinza");
  ctx.fillStyle = tinta;
  ctx.fillRect(0, 0, CARTAO_L, CARTAO_A);
  for (const [x, y, r, a] of [[900, 230, 950, 0.22], [0, 1920, 900, 0.08]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(200, 255, 45, ${a})`);
    g.addColorStop(1, "rgba(200, 255, 45, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARTAO_L, CARTAO_A);
  }
  const estrela = new Path2D("M50 0 C54 34 66 46 100 50 C66 54 54 66 50 100 C46 66 34 54 0 50 C34 46 46 34 50 0 Z");
  for (const [x, y, t] of [[880, 150, 1], [770, 300, 0.5]]) {
    ctx.save(); ctx.translate(x, y); ctx.scale(t, t);
    ctx.fillStyle = lima; ctx.fill(estrela);
    ctx.restore();
  }

  const PAD = 40, RAIO = 40, gap = 22, largCard = (LARGURA_UTIL - gap) / 2;
  const LINHA_ROT = 50, ALT_CARD = 214;
  const pares = tela.grade.map(([rotulo, valor], i) => {
    const sozinho = i === tela.grade.length - 1 && i % 2 === 0;
    const w = sozinho ? LARGURA_UTIL : largCard, li = w - 2 * PAD;
    ctx.font = `500 ${ROTULO}px ${FONTE_TXT}`;
    return { rotulo: linhas(ctx, rotulo, li), valor, w, li, tamValor: tamanhoQueCabe(ctx, valor, 900, FONTE_NUM, li, 92, 56) };
  });
  const alturasLinha = [];
  for (let i = 0; i < pares.length; i += 2) {
    const n = Math.max(...pares.slice(i, i + 2).map((c) => c.rotulo.length));
    alturasLinha.push(ALT_CARD + (n - 1) * LINHA_ROT);
  }
  const altGrade = alturasLinha.reduce((s, a) => s + a + gap, 0);
  const PASSO_MOD = 64, TOPO_MOD = PAD + 30 + 30;
  const altModal = tela.top.length ? TOPO_MOD + tela.top.length * PASSO_MOD + PAD - 14 : 0;
  const resto = 130 + 30 + 48 + altGrade + altModal;
  const topoUtil = INICIO_BLOCOS - 20, fimUtil = FIM_BLOCOS + 10;

  let tam = 230, ls, passoNome;
  for (; tam > 80; tam -= 6) {
    ctx.font = `900 ${tam}px ${FONTE_NUM}`;
    ls = linhas(ctx, tela.grande, LARGURA_UTIL);
    passoNome = tam * 0.88;
    const cabe = ls.every((l) => ctx.measureText(l).width <= LARGURA_UTIL);
    if (cabe && resto + ls.length * passoNome <= fimUtil - topoUtil) break;
  }
  const total = resto + ls.length * passoNome;
  let y = topoUtil + Math.max(0, (fimUtil - topoUtil - total) / 2);

  Graficos.desenharEscudo(ctx, tela.chave, CARTAO_M, y, 130, { escudo: lima, traco: tinta });
  ctx.fillStyle = papel;
  ctx.font = `700 76px ${FONTE_NUM}`;
  ctx.fillText("O meu 2026", CARTAO_M + 158, y + 90);
  y += 130 + 30;

  ctx.font = `900 ${tam}px ${FONTE_NUM}`;
  let n = 0;
  for (const l of ls) {
    y += passoNome;
    let x = CARTAO_M - 6;
    for (const p of l.split(" ")) {
      ctx.fillStyle = n === 0 ? lima : papel;
      ctx.fillText(p, x, y);
      x += ctx.measureText(p + " ").width;
      n++;
    }
  }
  y += 48;

  pares.forEach((c, i) => {
    const alt = alturasLinha[Math.floor(i / 2)];
    const x = CARTAO_M + (i % 2) * (largCard + gap);
    ctx.fillStyle = i === 0 ? lima : grafite;
    ctx.beginPath(); ctx.roundRect(x, y, c.w, alt, RAIO); ctx.fill();
    ctx.fillStyle = i === 0 ? "rgba(14, 14, 12, .72)" : cinza;
    ctx.font = `500 ${ROTULO}px ${FONTE_TXT}`;
    c.rotulo.forEach((l, k) => ctx.fillText(l, x + PAD, y + PAD + 31 + k * LINHA_ROT));
    ctx.fillStyle = i === 0 ? tinta : papel;
    ctx.font = `900 ${c.tamValor}px ${FONTE_NUM}`;
    ctx.fillText(c.valor, x + PAD - 2, y + alt - PAD - 2);
    if (i % 2 === 1 || i === pares.length - 1) y += alt + gap;
  });

  if (tela.top.length) {
    ctx.fillStyle = grafite;
    ctx.beginPath(); ctx.roundRect(CARTAO_M, y, LARGURA_UTIL, altModal, RAIO); ctx.fill();
    ctx.fillStyle = cinza;
    ctx.font = `500 ${ROTULO}px ${FONTE_TXT}`;
    ctx.fillText("Modalidades mais feitas", CARTAO_M + PAD, y + PAD + 31);
    const xNome = CARTAO_M + PAD + 48 + 24;
    tela.top.forEach((nome, i) => {
      const cy = y + TOPO_MOD + i * PASSO_MOD + PASSO_MOD / 2 - 8;
      const cx = CARTAO_M + PAD + 24;
      ctx.fillStyle = lima;
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tinta; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(cx - 11, cy + 1); ctx.lineTo(cx - 3, cy + 9); ctx.lineTo(cx + 12, cy - 8); ctx.stroke();
      ctx.fillStyle = papel;
      const t = tamanhoQueCabe(ctx, nome, 600, FONTE_TXT, CARTAO_M + LARGURA_UTIL - PAD - xNome, 44, 32);
      ctx.font = `600 ${t}px ${FONTE_TXT}`;
      ctx.fillText(nome, xNome, cy + t * 0.36);
    });
  }

  rodapeFinal(ctx, papel, 1540);
}

const SITE = "retrospectiva-fit.squareweb.app";
const QUEM_PODE_FAZER = "Compatível com Mi Fitness e Saúde do iPhone";
// O Instagram cobre cerca de 250px em cima (perfil) e embaixo (resposta).
const SEGURO_TOPO = 250, SEGURO_FIM = 1670;
const ROTULO = 42, INICIO_BLOCOS = SEGURO_TOPO + 40, FIM_BLOCOS = 1450;

function numerosDoResumo(tela) {
  const n = tela.nums || {}, l = [];
  if (n.passos != null) l.push({ chave: "passos", valor: fmt.format(n.passos), rotulo: "Passos" });
  if (n.treinos != null) l.push({ chave: "treinos", valor: fmt.format(n.treinos), rotulo: "Treinos" });
  if (n.horas != null) l.push({ chave: "horas", valor: fmt.format(n.horas), rotulo: "Horas treinando" });
  if (n.bpm != null) l.push({ chave: "bpm", valor: `${n.bpm} bpm`, rotulo: "Coração em repouso" });
  if (n.sono != null) l.push({ chave: "sono", valor: horasMin(n.sono), rotulo: "Sono por noite" });
  if (n.km != null) l.push({ chave: "km", valor: `${fmt.format(Math.round(n.km))} km`, rotulo: "Distância a pé" });
  if (n.kcal != null) l.push({ chave: "kcal", valor: fmt.format(n.kcal), rotulo: "Calorias se mexendo" });
  return l;
}

function emLista(nomes) {
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0] || "";
}

function tamanhoQueCabe(ctx, texto, peso, familia, largura, maior, menor = 24) {
  let t = maior;
  for (; t > menor; t -= 2) {
    ctx.font = `${peso} ${t}px ${familia}`;
    if (ctx.measureText(texto).width <= largura) break;
  }
  return t;
}

function nomeQueCabe(ctx, nome, largura, maior, menor, maxLinhas) {
  for (let t = maior; t >= menor; t -= 4) {
    ctx.font = `900 ${t}px ${FONTE_NUM}`;
    let ls = linhas(ctx, nome, largura);
    if (ls.length === 2) {
      const p = nome.split(" ");
      let melhor = Infinity;
      for (let i = 1; i < p.length; i++) {
        const par = [p.slice(0, i).join(" "), p.slice(i).join(" ")];
        const maior = Math.max(...par.map((l) => ctx.measureText(l).width));
        if (maior < melhor) { melhor = maior; ls = par; }
      }
    }
    if (ls.length <= maxLinhas && ls.every((l) => ctx.measureText(l).width <= largura)) return { tam: t, ls };
  }
  ctx.font = `900 ${menor}px ${FONTE_NUM}`;
  return { tam: menor, ls: linhas(ctx, nome, largura) };
}

const vao = (h) => ({ h, d() {}, vao: true });
const somaAlturas = (bs) => bs.reduce((s, b) => s + b.h, 0);

function empilhar(montar, topo = INICIO_BLOCOS, fim = FIM_BLOCOS) {
  let blocos;
  for (let k = 1; k >= 0.6; k -= 0.05) {
    blocos = montar(k);
    while (blocos.length && blocos[blocos.length - 1].vao) blocos.pop();
    if (somaAlturas(blocos) <= fim - topo) break;
  }
  let y = topo + Math.max(0, (fim - topo - somaAlturas(blocos)) / 2);
  for (const b of blocos) { b.d(y); y += b.h; }
}

function rodapeFinal(ctx, cor, y = 1520) {
  ctx.textAlign = "left";
  ctx.fillStyle = cor;
  ctx.font = `800 54px ${FONTE_NUM}`;
  ctx.fillText("Retrospectiva Fit 2026", CARTAO_M, y);
  ctx.font = `500 36px ${FONTE_TXT}`;
  ctx.globalAlpha = 0.85;
  ctx.fillText(`Faça a sua em ${SITE}`, CARTAO_M, y + 52);
  avisoMiFitness(ctx, y + 96);
}

function avisoMiFitness(ctx, y) {
  ctx.font = `500 32px ${FONTE_TXT}`;
  ctx.globalAlpha = 0.7;
  ctx.fillText(QUEM_PODE_FAZER, CARTAO_M, y);
  ctx.globalAlpha = 1;
}

function numeroComRotulo(ctx, n, x, y, tV, corRot, corVal) {
  ctx.fillStyle = corRot;
  ctx.font = `600 ${ROTULO}px ${FONTE_TXT}`;
  ctx.fillText(n.rotulo, x, y + ROTULO * 0.78);
  ctx.fillStyle = corVal;
  ctx.font = `900 ${tV}px ${FONTE_NUM}`;
  ctx.fillText(n.valor, x, y + ROTULO + 16 + tV * 0.78);
}
const alturaNumero = (tV) => ROTULO + 16 + tV * 0.78;

function desenharCartaz(ctx, tela) {
  const c = corDe;
  ctx.fillStyle = c("oliva");
  ctx.fillRect(0, 0, CARTAO_L, CARTAO_A);
  const nums = numerosDoResumo(tela).slice(0, 4);
  const separador = () => ({ h: 76, d(y) { ctx.fillStyle = c("musgo"); ctx.fillRect(CARTAO_M, y + 36, LARGURA_UTIL, 4); } });

  empilhar((k) => {
    const b = [];
    const esc = 132;
    b.push({ h: esc, d(y) {
      Graficos.desenharEscudo(ctx, tela.chave, CARTAO_M - 6, y, esc, { escudo: c("lima"), traco: c("oliva") });
      ctx.fillStyle = c("lima");
      ctx.font = `800 76px ${FONTE_NUM}`;
      ctx.fillText("O meu 2026", CARTAO_M + esc + 24, y + esc / 2 + 28);
    } });
    b.push(vao(56));

    const { tam, ls } = nomeQueCabe(ctx, tela.grande, LARGURA_UTIL, Math.round(176 * k), 96, 2);
    b.push({ h: ls.length * tam * 0.9 + tam * 0.12, d(y) {
      ctx.fillStyle = c("papel");
      ctx.font = `900 ${tam}px ${FONTE_NUM}`;
      ls.forEach((l, i) => ctx.fillText(l, CARTAO_M - 4, y + (i + 1) * tam * 0.9));
    } });

    if (nums.length) {
      b.push(separador());
      const larg = (LARGURA_UTIL - 48) / 2;
      const tV = Math.min(...nums.map((n) => tamanhoQueCabe(ctx, n.valor, 900, FONTE_NUM, larg, Math.round((tela.top.length ? 124 : 150) * k), 64)));
      const filas = Math.ceil(nums.length / 2), entre = 52;
      b.push({ h: filas * alturaNumero(tV) + (filas - 1) * entre, d(y) {
        nums.forEach((n, i) => numeroComRotulo(ctx, n, CARTAO_M + (i % 2) * (larg + 48),
          y + Math.floor(i / 2) * (alturaNumero(tV) + entre), tV, c("salvia"), c("lima")));
      } });
    }

    if (tela.top.length) {
      b.push(separador());
      const linha = 76;
      b.push({ h: ROTULO + 16 + tela.top.length * linha, d(y) {
        ctx.fillStyle = c("salvia");
        ctx.font = `600 ${ROTULO}px ${FONTE_TXT}`;
        ctx.fillText("Mais feitas", CARTAO_M, y + ROTULO * 0.78);
        tela.top.forEach((nome, i) => {
          const base = y + ROTULO + 16 + i * linha + 60;
          ctx.fillStyle = c("lima");
          ctx.font = `900 66px ${FONTE_NUM}`;
          ctx.fillText(String(i + 1), CARTAO_M, base);
          ctx.fillStyle = c("papel");
          ctx.font = `600 ${tamanhoQueCabe(ctx, nome, 600, FONTE_TXT, LARGURA_UTIL - 70, 54, ROTULO)}px ${FONTE_TXT}`;
          ctx.fillText(nome, CARTAO_M + 70, base - 6);
        });
      } });
    }
    return b;
  });
  rodapeFinal(ctx, c("papel"));
}

function desenharRecibo(ctx, tela) {
  const c = corDe, tinta = c("tinta"), apagada = "rgba(14, 14, 12, .68)";
  ctx.fillStyle = c("brasa");
  ctx.fillRect(0, 0, CARTAO_L, CARTAO_A);
  Graficos.desenharMotivo(ctx, "listras", 0, 0, CARTAO_L, CARTAO_A, "rgba(14, 14, 12, .08)");
  const nums = numerosDoResumo(tela).slice(0, 4);
  const X = CARTAO_M, L = LARGURA_UTIL, P = 60, XI = X + P, LI = L - 2 * P;
  const tracejado = (y) => {
    ctx.save(); ctx.strokeStyle = "rgba(14, 14, 12, .45)"; ctx.lineWidth = 3; ctx.setLineDash([14, 12]);
    ctx.beginPath(); ctx.moveTo(XI, y); ctx.lineTo(XI + LI, y); ctx.stroke(); ctx.restore();
  };

  empilhar((k) => {
    const linhaItem = Math.round(110 * k);
    const tV = Math.round(84 * Math.max(k, 0.8));
    const { tam, ls } = nomeQueCabe(ctx, tela.grande, LI, Math.round(140 * k), 80, 2);
    ctx.font = `600 46px ${FONTE_TXT}`;
    const top = tela.top.length ? linhas(ctx, emLista(tela.top), LI) : [];
    const partes = [
      { h: 150, d(y) {
        ctx.textAlign = "center";
        ctx.fillStyle = tinta;
        ctx.font = `800 84px ${FONTE_NUM}`;
        ctx.fillText("O meu 2026", X + L / 2, y + 70);
        ctx.fillStyle = apagada;
        ctx.font = `600 ${ROTULO}px ${FONTE_TXT}`;
        ctx.fillText("Recibo do ano em movimento", X + L / 2, y + 130);
        ctx.textAlign = "left";
      } },
      { h: 72, d(y) { tracejado(y + 36); } },
      { h: nums.length * linhaItem, d(y) {
        nums.forEach((n, i) => {
          const base = y + i * linhaItem + linhaItem * 0.62;
          ctx.fillStyle = apagada;
          ctx.font = `600 44px ${FONTE_TXT}`;
          ctx.fillText(n.rotulo, XI, base);
          const fimRot = XI + ctx.measureText(n.rotulo).width + 18;
          ctx.fillStyle = tinta;
          ctx.font = `900 ${tV}px ${FONTE_NUM}`;
          ctx.textAlign = "right";
          ctx.fillText(n.valor, XI + LI, base + 4);
          const iniVal = XI + LI - ctx.measureText(n.valor).width - 18;
          ctx.textAlign = "left";
          ctx.fillStyle = "rgba(14, 14, 12, .35)";
          for (let x = fimRot; x < iniVal - 4; x += 16) ctx.fillRect(x, base - 4, 5, 5);
        });
      } },
    ];
    if (top.length) partes.push({ h: 24 + ROTULO + 14 + top.length * 56, d(y) {
      ctx.fillStyle = apagada;
      ctx.font = `600 44px ${FONTE_TXT}`;
      ctx.fillText("Mais feitas", XI, y + 24 + 36);
      ctx.fillStyle = tinta;
      ctx.font = `600 46px ${FONTE_TXT}`;
      top.forEach((l, i) => ctx.fillText(l, XI, y + 24 + ROTULO + 14 + 40 + i * 56));
    } });
    partes.push({ h: 72, d(y) { tracejado(y + 36); } });
    partes.push({ h: ROTULO + 20 + ls.length * tam * 0.9 + tam * 0.1, d(y) {
      ctx.fillStyle = apagada;
      ctx.font = `600 44px ${FONTE_TXT}`;
      ctx.fillText("Total", XI, y + 36);
      ctx.fillStyle = tinta;
      ctx.font = `900 ${tam}px ${FONTE_NUM}`;
      ls.forEach((l, i) => ctx.fillText(l, XI - 3, y + ROTULO + 20 + (i + 1) * tam * 0.9));
    } });
    if (k >= 0.8) partes.push({ h: 130, d(y) {
      ctx.fillStyle = tinta;
      let x = XI, i = 0;
      const nome = tela.grande;
      while (x < XI + LI - 8) {
        const cod = nome.charCodeAt(i % nome.length) + i * 7;
        const w = 3 + (cod % 4) * 3;
        if (i % 2 === 0) ctx.fillRect(x, y + 44, w, 80);
        x += w + 3 + ((cod >> 2) % 3) * 2;
        i++;
      }
    } });

    const alto = P + somaAlturas(partes) + P;
    return [{ h: alto + 26, d(y) {
      ctx.save();
      ctx.shadowColor = "rgba(14, 14, 12, .35)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
      ctx.fillStyle = c("papel");
      ctx.beginPath();
      ctx.moveTo(X, y); ctx.lineTo(X + L, y); ctx.lineTo(X + L, y + alto);
      const dente = 24, n = Math.round(L / dente);
      for (let j = n; j > 0; j--) {
        const xx = X + (j / n) * L;
        ctx.lineTo(xx - L / n / 2, y + alto + (j % 1 === 0 ? 22 : 0));
        ctx.lineTo(xx - L / n, y + alto);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
      let yy = y + P;
      for (const p of partes) { p.d(yy); yy += p.h; }
    } }];
  });
  rodapeFinal(ctx, tinta);
}

const ESTILOS_FINAL = [
  { chave: "cartoes", nome: "Cartões", desenhar: desenharResumo },
  { chave: "cartaz", nome: "Cartaz", desenhar: desenharCartaz },
  { chave: "recibo", nome: "Recibo", desenhar: desenharRecibo },
];

async function desenharCartao(tela, estilo = "cartoes") {
  await Promise.all([
    document.fonts.load(`900 200px ${FONTE_NUM}`),
    document.fonts.load(`700 80px ${FONTE_NUM}`),
    document.fonts.load(`500 48px ${FONTE_TXT}`),
    document.fonts.load(`600 48px ${FONTE_TXT}`),
  ]).catch(() => {});

  const canvas = document.createElement("canvas");
  canvas.width = CARTAO_L; canvas.height = CARTAO_A;
  const ctx = canvas.getContext("2d");
  if (tela.tipo === "resumo") {
    (ESTILOS_FINAL.find((e) => e.chave === estilo) || ESTILOS_FINAL[0]).desenhar(ctx, tela);
    return new Promise((ok) => canvas.toBlob(ok, "image/png"));
  }
  const cores = {
    fundo: corDe(tela.cor),
    texto: corDe(ESCURAS.has(tela.cor) ? "papel" : "tinta"),
    destaque: corDe(ESCURAS.has(tela.cor) ? "lima" : "tinta"),
    lima: corDe("lima"), tinta: corDe("tinta"),
  };

  ctx.fillStyle = cores.fundo;
  ctx.fillRect(0, 0, CARTAO_L, CARTAO_A);
  ctx.fillStyle = cores.texto;
  ctx.textBaseline = "alphabetic";

  const blocos = blocosDoConteudo(ctx, tela, cores);
  if (tela.tipo === "marcas") {
    let topo = INICIO_BLOCOS;
    const placar = blocos.find((b) => b.placar);
    const resto = FIM_CONTEUDO - topo - blocos.reduce((s, b) => s + b.altura, 0);
    if (placar) placar.altura = resto;
    else topo += Math.max(0, resto / 2);
    let y = topo;
    for (const b of blocos) { ctx.fillStyle = b.destaque ? cores.destaque : cores.texto; b.desenhar(y); y += b.altura; }
    desenharRodape(ctx, cores);
    return new Promise((ok) => canvas.toBlob(ok, "image/png"));
  }
  const total = blocos.reduce((s, b) => s + b.altura, 0);
  const pintar = (y, livre) => {
    const escala = Math.min(1, livre / total), y0 = y;
    ctx.save();
    if (escala < 1) { ctx.translate(CARTAO_M, y0); ctx.scale(escala, escala); ctx.translate(-CARTAO_M, -y0); }
    for (const b of blocos) { ctx.fillStyle = b.destaque ? cores.destaque : cores.texto; b.desenhar(y); y += b.altura; }
    ctx.restore();
  };

  if (tela.tipo === "persona") {
    const topoEsc = SEGURO_TOPO + 10;
    const tam = Math.max(220, Math.min(460, FIM_CONTEUDO - total - 50 - topoEsc));
    const inicio = topoEsc + tam + 50;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, CARTAO_L, inicio - 10); ctx.clip();
    Graficos.desenharMotivo(ctx, tela.motivo, 0, 0, CARTAO_L, 2 * (topoEsc + tam / 2), cores.destaque);
    ctx.restore();
    Graficos.desenharEscudo(ctx, tela.chave, (CARTAO_L - tam) / 2, topoEsc, tam, { escudo: cores.lima, traco: cores.tinta });
    pintar(Math.max(inicio, FIM_CONTEUDO - total), FIM_CONTEUDO - inicio);
    desenharRodape(ctx, cores);
    return new Promise((ok) => canvas.toBlob(ok, "image/png"));
  }

  const faixa = Math.max(240, Math.min(FAIXA_CARTAO[tela.tipo] || 0, FIM_CONTEUDO - 60 - total));
  const motivo = tela.tipo === "resumo" ? "pista" : tela.motivo;
  if (motivo && faixa) Graficos.desenharMotivo(ctx, motivo, 0, 0, CARTAO_L, faixa, cores.destaque);

  const livre = FIM_CONTEUDO - (faixa + 60);
  let y = ["ranking", "quiz"].includes(tela.tipo)
    ? faixa + 60 + Math.max(0, (livre - total) / 2)
    : Math.max(faixa + 60, FIM_CONTEUDO - total);
  pintar(y, livre);

  desenharRodape(ctx, cores);
  return new Promise((ok) => canvas.toBlob(ok, "image/png"));
}

function desenharRodape(ctx, cores) {
  ctx.fillStyle = cores.texto;
  ctx.fillRect(CARTAO_M, 1458, LARGURA_UTIL, 5);
  ctx.font = `700 64px ${FONTE_NUM}`;
  ctx.fillText("Retrospectiva Fit 2026", CARTAO_M, 1534);
  ctx.font = `500 36px ${FONTE_TXT}`;
  ctx.globalAlpha = 0.85;
  ctx.fillText(`Faça a sua em ${SITE}`, CARTAO_M, 1584);
  avisoMiFitness(ctx, 1628);
}

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function compartilharTela(tela, modo = "compartilhar", { estilo, botao, pronta } = {}) {
  botao = botao || document.getElementById(modo === "baixar" ? "botao-baixar" : "botao-compartilhar");
  const textoOriginal = botao.textContent;
  if (modo !== "baixar" && !pronta) botao.textContent = "Gerando imagem…";
  try {
    const blob = pronta || await desenharCartao(tela, estilo);
    const arquivo = new File([blob], "retrospectiva-fit-2026.png", { type: "image/png" });
    if (modo !== "baixar" && navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      await navigator.share({ files: [arquivo] });
    } else {
      baixar(blob, arquivo.name);
    }
  } catch (e) {
    if (modo !== "baixar" && e && e.name !== "AbortError") {
      botao.textContent = "Não deu para gerar a imagem";
      setTimeout(() => { botao.textContent = textoOriginal; }, 2000);
      return;
    }
  }
  if (modo !== "baixar") botao.textContent = textoOriginal;
}

window.desenharCartao = desenharCartao;
window.ESTILOS_FINAL = ESTILOS_FINAL;
window.compartilharTela = compartilharTela;
