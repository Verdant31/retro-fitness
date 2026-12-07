"use strict";

// Desenhos usados nas telas (SVG) e na imagem de compartilhar (canvas).
// Tudo é descrito como caminhos SVG, para os dois lados desenharem igual.

const SIMBOLOS = {
  sol: "M12 72 H88 M28 72 A22 22 0 0 1 72 72 M50 38 V24 M24 50 L15 41 M76 50 L85 41",
  lua: "M64 18 A34 34 0 1 0 84 70 A27 27 0 1 1 64 18 Z",
  haltere: "M16 50 H84 M26 32 V68 M36 38 V62 M74 32 V68 M64 38 V62",
  cronometro: "M50 60 m-28 0 a28 28 0 1 0 56 0 a28 28 0 1 0 -56 0 M50 60 L50 42 M42 18 H58 M50 18 V32 M74 34 L80 28",
  roda: "M10 64 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M58 64 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M26 64 L42 38 L74 64 M42 38 H64 M38 30 H48",
  rota: "M18 84 C34 66 22 50 46 46 S70 34 70 22 M70 22 m-10 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0",
  onda: "M10 42 q10 -13 20 0 t20 0 t20 0 t20 0 M10 66 q10 -13 20 0 t20 0 t20 0 t20 0",
  raio: "M58 12 L30 56 H52 L44 88 L74 40 H52 Z",
  seta: "M14 74 L40 48 L56 62 L84 32 M64 32 H84 V52",
  broto: "M50 88 V50 M50 60 C30 60 22 46 22 34 C40 34 50 44 50 60 M50 50 C50 36 60 26 78 26 C78 42 68 50 50 50",
  coracao: "M50 84 C20 62 12 46 12 34 C12 22 22 14 32 14 C40 14 46 18 50 26 C54 18 60 14 68 14 C78 14 88 22 88 34 C88 46 80 62 50 84 Z",
  montanha: "M8 82 L38 30 L52 54 L64 38 L92 82 Z M30 44 L38 50 L45 43",
  medalha: "M34 10 L50 42 L66 10 M50 68 m-22 0 a22 22 0 1 0 44 0 a22 22 0 1 0 -44 0 M50 58 V78",
  estrela: "M50 8 C55 38 62 45 92 50 C62 55 55 62 50 92 C45 62 38 55 8 50 C38 45 45 38 50 8 Z",
  chama: "M50 90 C28 90 18 74 22 58 C26 44 40 40 38 16 C54 26 70 42 70 62 C70 54 66 48 62 46 C66 58 64 90 50 90 Z",
};

const ESCUDO = "M50 4 L92 18 V50 C92 76 72 92 50 98 C28 92 8 76 8 50 V18 Z";

const SIMBOLO_DA_PERSONA = {
  forca: "haltere", corrida: "cronometro", bike: "roda", caminhada: "rota",
  trilha: "montanha", agua: "onda", hibrido: "raio", triatlo: "medalha",
  completo: "estrela", andarilho: "seta", passo_firme: "rota", comeco: "broto",
  equilibrio: "sol", danca: "estrela", bola: "medalha", luta: "chama", cardio: "coracao", livre: "estrela",
};

// Cada motivo devolve uma lista de peças:
//   { d, traco: largura } para linhas, { d } para preenchimentos,
//   { texto, x, y, tam } para os números das raias,
//   e, opcionalmente, t: [x, y, escala] para posicionar um símbolo de 100x100.
const MOTIVOS = {
  pista(L, A) {
    const n = 7, passo = A * 0.13, cy = A * 1.08, cx = L * 0.58;
    const rMax = cy - A * 0.06;
    const pecas = [];
    for (let i = 0; i < n; i++) {
      const r = rMax - i * passo;
      pecas.push({ d: `M -20 ${cy - r} H ${cx} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`, traco: Math.max(2, passo * 0.09) });
      if (i < n - 1) pecas.push({ texto: String(n - 1 - i), x: L * 0.05, y: cy - r + passo * 0.74, tam: passo * 0.62 });
    }
    const r = rMax - (n - 1) * passo;
    pecas.push({ d: `M -20 ${cy - r} H ${cx} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`, traco: Math.max(5, passo * 0.26), classe: "corredor", soTela: true });
    return pecas;
  },
  listras(L, A) {
    const larg = Math.max(18, L * 0.07), pecas = [];
    for (let x = -A; x < L + A; x += larg * 2) {
      pecas.push({ d: `M ${x} 0 L ${x + larg} 0 L ${x + larg + A} ${A} L ${x + A} ${A} Z`, classe: "listra", passo: larg * 2 });
    }
    return pecas;
  },
  ecg(L, A) {
    const meio = A * 0.58, w = Math.max(3, A * 0.035);
    let d = `M -10 ${meio}`;
    const bloco = Math.max(160, L * 0.55);
    for (let x = -10; x < L + 10; x += bloco) {
      d += ` H ${x + bloco * 0.35} L ${x + bloco * 0.42} ${meio - A * 0.12} L ${x + bloco * 0.48} ${meio}`
        + ` L ${x + bloco * 0.54} ${A * 0.1} L ${x + bloco * 0.62} ${A * 0.92} L ${x + bloco * 0.68} ${meio} H ${x + bloco}`;
    }
    return [{ d, traco: w }, { d, traco: w * 1.35, classe: "pulso", soTela: true }];
  },
  raios(L, A) {
    const cx = L / 2, cy = A / 2, R = Math.hypot(L, A), n = 16, pecas = [];
    for (let i = 0; i < n; i++) {
      const a1 = (i * 2 * Math.PI) / n, a2 = a1 + Math.PI / n;
      pecas.push({ d: `M ${cx} ${cy} L ${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)} L ${cx + R * Math.cos(a2)} ${cy + R * Math.sin(a2)} Z`, suave: true, classe: "raio" });
    }
    return pecas;
  },
};

const raiosDoSol = [-60, -30, 0, 30, 60].map((a, i) => {
  const s = Math.sin((a * Math.PI) / 180), c = Math.cos((a * Math.PI) / 180);
  const d = `M${(50 + 33 * s).toFixed(1)} ${(72 - 33 * c).toFixed(1)} L${(50 + 45 * s).toFixed(1)} ${(72 - 45 * c).toFixed(1)}`;
  return { d, classe: "sol-raio", i };
});
const estrela = (x, y, r) => {
  const k = r * 0.2;
  return `M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r} Z`;
};
const ROTA = "M18 84 C34 66 22 50 46 46 S70 34 70 22";
const circulo = (x, y, r) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
const ONDAS = ["M8 40 q10 -13 21 0 t21 0 t21 0 t21 0", "M8 66 q10 -13 21 0 t21 0 t21 0 t21 0"];

const ICONES = {
  sol: [
    { d: "M8 72 H92", classe: "sol-horizonte" },
    { d: "M28 72 A22 22 0 0 1 72 72", classe: "sol-disco" },
    ...raiosDoSol,
  ],
  lua: [
    { d: SIMBOLOS.lua, classe: "lua-corpo" },
    { d: estrela(15, 22, 10), classe: "brilho", traco: 0, i: 0 },
    { d: estrela(88, 32, 8), classe: "brilho", traco: 0, i: 1 },
    { d: estrela(84, 88, 6.5), classe: "brilho", traco: 0, i: 2 },
  ],
  chama: [
    { d: SIMBOLOS.chama, classe: "chama" },
    { d: "M50 84 C43 84 40 76 43 69 C46 73 50 71 49 62 C57 69 58 84 50 84 Z", classe: "chama-dentro", traco: 5 },
  ],
  roda: [
    { d: circulo(24, 64, 17) },
    { d: circulo(76, 64, 17) },
    { d: "M76 64 L64 36 L70 30 L64 36 H42 L39 30 L42 36 L24 64 H50 L64 36", classe: "quadro" },
    { d: "M24 50 V78 M10 64 H38", classe: "roda-raio", traco: 4 },
    { d: "M76 50 V78 M62 64 H90", classe: "roda-raio", traco: 4 },
  ],
  onda: [
    { d: ONDAS[0], classe: "onda-linha", i: 0 },
    { d: ONDAS[1], classe: "onda-linha", i: 1 },
    { d: ONDAS[0], classe: "onda-corredor", traco: 11, soTela: true },
  ],
  alvo: [
    { d: circulo(50, 50, 40), classe: "anel", i: 0 },
    { d: circulo(50, 50, 26), classe: "anel", i: 1 },
    { d: circulo(50, 50, 12), classe: "alvo-centro", traco: 0 },
  ],
  rota: [
    { d: ROTA },
    { d: ROTA, classe: "rota-corredor", traco: 12, soTela: true },
    { d: "M70 22 m-10 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0", classe: "rota-pino" },
  ],
};

function motivoIcone(nome, L, A) {
  const tam = A * 0.86;
  const t = [L - tam - L * 0.05, (A - tam) / 2, tam / 100];
  const partes = ICONES[nome] || [{ d: SIMBOLOS[nome] }];
  return partes.map((p) => ({ traco: 7, ...p, t }));
}

function pecasDoMotivo(nome, L, A) {
  if (!nome || L <= 0 || A <= 0) return [];
  if (nome.startsWith("icone:")) return motivoIcone(nome.slice(6), L, A);
  return MOTIVOS[nome] ? MOTIVOS[nome](L, A) : [];
}


const NS = "http://www.w3.org/2000/svg";

function svgDoMotivo(nome, L, A, vivo = false) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${L} ${A}`);
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("motivo", `motivo-${nome.split(":")[0]}`);
  for (const p of pecasDoMotivo(nome, L, A)) {
    if (p.soTela && !vivo) continue;
    if (p.passo) svg.style.setProperty("--passo", `${p.passo}px`);
    let el;
    if (p.texto != null) {
      el = document.createElementNS(NS, "text");
      el.setAttribute("x", p.x); el.setAttribute("y", p.y);
      el.setAttribute("font-size", p.tam);
      el.textContent = p.texto;
    } else {
      el = document.createElementNS(NS, "path");
      el.setAttribute("d", p.d);
      if (p.traco) {
        el.setAttribute("fill", "none");
        el.setAttribute("stroke-width", p.traco);
        el.setAttribute("pathLength", "1");
        el.classList.add("traco");
      } else el.classList.add(p.suave ? "suave" : "cheio");
      if (p.classe) el.classList.add(...p.classe.split(" "));
      if (p.i != null) el.style.setProperty("--i", p.i);
      if (p.t) {
        // O posicionamento fica num grupo, para a animação poder usar transform.
        const g = document.createElementNS(NS, "g");
        g.setAttribute("transform", `translate(${p.t[0]} ${p.t[1]}) scale(${p.t[2]})`);
        g.append(el);
        el = g;
      }
    }
    svg.append(el);
  }
  return svg;
}

function svgEscudo(chave) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-4 -4 108 108");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("escudo");
  const fundo = document.createElementNS(NS, "path");
  fundo.setAttribute("d", ESCUDO);
  fundo.classList.add("escudo-fundo");
  const simbolo = document.createElementNS(NS, "path");
  simbolo.setAttribute("d", SIMBOLOS[SIMBOLO_DA_PERSONA[chave] || "raio"]);
  simbolo.setAttribute("transform", "translate(22 20) scale(.56)");
  simbolo.classList.add("escudo-simbolo");
  svg.append(fundo, simbolo);
  return svg;
}


const MESES_PLACAR = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const RISCOS_POR_LINHA = 50; // acima disso, cada risco passa a valer mais de um treino

function valorDoRisco(serie) {
  return Math.max(1, Math.ceil(Math.max(0, ...serie) / RISCOS_POR_LINHA));
}

function pecasDasMarcas(serie, L, A) {
  const maximo = Math.max(1, ...serie);
  const u = valorDoRisco(serie);
  const destaque = serie.indexOf(Math.max(...serie));
  const alturaLinha = A / 12;
  const tamRotulo = Math.min(alturaLinha * 0.8, L * 0.045);
  const colRotulo = tamRotulo * 2.3;
  const altRisco = alturaLinha * 0.72;
  const grupos = Math.max(2, Math.ceil(maximo / u / 5));
  const passo = Math.min(altRisco * 0.5, (L - colRotulo) / (grupos * 5.2));
  const traco = Math.max(2, Math.min(passo * 0.42, altRisco * 0.15));
  const pecas = [];
  let ordem = 0;
  serie.forEach((v, m) => {
    const marcas = v > 0 ? Math.max(1, Math.round(v / u)) : 0;
    const embaixo = (m + 1) * alturaLinha - (alturaLinha - altRisco) / 2;
    const em_cima = embaixo - altRisco;
    pecas.push({ texto: MESES_PLACAR[m], x: 0, y: embaixo - altRisco * 0.06, tam: tamRotulo, apagado: v === 0, destaque: m === destaque && v > 0 });
    for (let k = 0; k < marcas; k++) {
      const gx = colRotulo + Math.floor(k / 5) * 5.2 * passo + passo * 0.5;
      const j = k % 5;
      let d;
      if (j < 4) {
        const x = gx + j * passo;
        d = `M${x + passo * 0.1} ${em_cima} L${x - passo * 0.06} ${embaixo}`;
      } else {
        d = `M${gx - passo * 0.55} ${embaixo - altRisco * 0.2} L${gx + passo * 3.55} ${em_cima + altRisco * 0.2}`;
      }
      pecas.push({ d, traco, destaque: m === destaque, ordem: ordem++ });
    }
  });
  return { pecas, total: ordem };
}

function svgDasMarcas(serie, L, A, duracao = 1300, inicio = 200) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${L} ${A}`);
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("motivo", "marcas");
  const { pecas, total } = pecasDasMarcas(serie, L, A);
  for (const p of pecas) {
    let el;
    if (p.texto != null) {
      el = document.createElementNS(NS, "text");
      el.setAttribute("x", p.x); el.setAttribute("y", p.y);
      el.setAttribute("font-size", p.tam);
      el.textContent = p.texto;
      if (p.apagado) el.classList.add("apagado");
    } else {
      el = document.createElementNS(NS, "path");
      el.setAttribute("d", p.d);
      el.setAttribute("fill", "none");
      el.setAttribute("stroke-width", p.traco);
      el.setAttribute("pathLength", "1");
      el.classList.add("traco");
      el.style.animationDelay = `${inicio + (p.ordem * duracao) / Math.max(1, total)}ms`;
    }
    if (p.destaque) el.classList.add("destaque");
    svg.append(el);
  }
  return svg;
}


function desenharMotivo(ctx, nome, x, y, L, A, cor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.rect(0, 0, L, A); ctx.clip();
  ctx.strokeStyle = cor; ctx.fillStyle = cor;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const p of pecasDoMotivo(nome, L, A)) {
    if (p.soTela) continue;
    if (p.texto != null) {
      ctx.font = `900 ${p.tam}px "Big Shoulders Display", sans-serif`;
      ctx.fillText(p.texto, p.x, p.y);
      continue;
    }
    ctx.save();
    if (p.t) { ctx.translate(p.t[0], p.t[1]); ctx.scale(p.t[2], p.t[2]); }
    const caminho = new Path2D(p.d);
    if (p.traco) { ctx.lineWidth = p.traco; ctx.stroke(caminho); }
    else { ctx.globalAlpha = p.suave ? 0.16 : 1; ctx.fill(caminho); }
    ctx.restore();
  }
  ctx.restore();
}

function desenharEscudo(ctx, chave, x, y, tam, cores) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(tam / 108, tam / 108);
  ctx.translate(4, 4);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const fundo = new Path2D(ESCUDO);
  ctx.fillStyle = cores.escudo; ctx.fill(fundo);
  ctx.strokeStyle = cores.traco; ctx.lineWidth = 5; ctx.stroke(fundo);
  ctx.translate(22, 20); ctx.scale(0.56, 0.56);
  ctx.lineWidth = 9; ctx.stroke(new Path2D(SIMBOLOS[SIMBOLO_DA_PERSONA[chave] || "raio"]));
  ctx.restore();
}

function desenharMarcas(ctx, serie, x, y, L, A, cores) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = "round";
  for (const p of pecasDasMarcas(serie, L, A).pecas) {
    const cor = p.destaque ? cores.destaque : cores.texto;
    ctx.fillStyle = cor; ctx.strokeStyle = cor;
    if (p.texto != null) {
      ctx.globalAlpha = p.apagado ? 0.4 : 1;
      ctx.font = `800 ${p.tam}px "Big Shoulders Display", sans-serif`;
      ctx.fillText(p.texto, p.x, p.y);
      ctx.globalAlpha = 1;
    } else {
      ctx.lineWidth = p.traco;
      ctx.stroke(new Path2D(p.d));
    }
  }
  ctx.restore();
}

window.Graficos = { svgDoMotivo, svgEscudo, svgDasMarcas, desenharMotivo, desenharEscudo, desenharMarcas, valorDoRisco, SIMBOLOS };
