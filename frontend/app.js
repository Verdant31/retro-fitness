"use strict";

const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("pt-BR");
const fmt1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEM_MOVIMENTO = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CHAVE = "retrofit-pedido";

function guardar(valor) {
  try { valor ? sessionStorage.setItem(CHAVE, valor) : sessionStorage.removeItem(CHAVE); } catch (_) {}
}
function lerGuardado() {
  try { return sessionStorage.getItem(CHAVE); } catch (_) { return null; }
}

function mostrar(id) {
  for (const t of document.querySelectorAll("body > main")) t.hidden = t.id !== id;
  document.body.classList.toggle("modo-coleta", id === "tela-coleta");
  window.scrollTo(0, 0);
  if (window.Graficos) desenharMotivosFixos();
}

function dataCurta(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} de ${MESES_CURTOS[m - 1]}`;
}
function horasMin(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (h === 0) return `${m} min`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

const ERROS = {
  nao_aprovado: ["O login não foi concluído", "Passaram 5 minutos sem o login na Xiaomi. Comece de novo e entre na sua conta pela página que abrir."],
  confirmacao_xiaomi: ["A Xiaomi pediu uma confirmação", "A sua conta pediu uma verificação extra. Entre uma vez no app Mi Fitness ou em account.xiaomi.com e tente de novo."],
  sem_dados: ["Não achamos dados de 2026", "A conta entrou, mas não tem passos registrados nos últimos 30 dias. Confira se é a mesma conta do seu relógio no Mi Fitness."],
  falha_xiaomi: ["A Xiaomi não respondeu", "O serviço da Xiaomi falhou no meio do caminho. Tente de novo em alguns minutos."],
  lotado: ["Muita gente ao mesmo tempo", "O site está cheio agora. Tente de novo em alguns minutos."],
  muitas_tentativas: ["Muitas tentativas seguidas", "Espere alguns minutos antes de tentar de novo."],
  expirado: ["Esse pedido expirou", "Os dados são apagados depois de alguns minutos. Comece de novo para montar a retrospectiva."],
  interno: ["Algo deu errado aqui", "Um erro do nosso lado interrompeu a montagem. Tente de novo."],
  nao_e_saude: ["Esse não é o arquivo do app Saúde", "Escolha o exportar.zip que o app Saúde criou, ou o export.xml de dentro dele."],
  arquivo: ["Não deu para ler o arquivo", "O arquivo parece incompleto. Exporte de novo no app Saúde e tente com o arquivo novo."],
  navegador_antigo: ["O navegador não consegue abrir o arquivo", "Atualize o iPhone (iOS 16.4 ou mais novo) ou abra o site no Chrome."],
  robo: ["Não deu para confirmar que você não é um robô", "Recarregue a página e tente de novo. Se continuar, desligue o bloqueador de anúncios neste site."],
  sem_dados_apple: ["Não achamos dados de 2026", "O arquivo não tem passos, sono nem treinos de 2026. Confira se exportou do iPhone que você usa no dia a dia."],
};
const ERROS_DO_ARQUIVO = {
  nao_e_zip: "nao_e_saude", sem_xml: "nao_e_saude", nao_e_saude: "nao_e_saude",
  zip_estranho: "arquivo", leitura: "arquivo", navegador_antigo: "navegador_antigo",
};
let telaDeOrigem = "tela-inicio";

function mostrarErro(codigo) {
  const [titulo, texto] = ERROS[codigo] || ERROS.interno;
  $("erro-titulo").textContent = titulo;
  $("erro-texto").textContent = texto;
  guardar(null);
  pararAcompanhamento();
  mostrar("tela-erro");
}

const novoRobo = (caixa, acao, botao) => ({ caixa, acao, botao, ativo: false, id: null, token: null, falhou: false, toque: false });
const robo = novoRobo("turnstile", "login", "botao-entrar");
const roboApple = novoRobo("turnstile-apple", "apple", "apple-escolher");

const STATUS_DO_ROBO = {
  verificando: "Confirmando que você não é um robô…",
  ok: "Verificação anti-robô concluída.",
  toque: "Toque na caixa acima para confirmar que você não é um robô.",
};
function estadoDoRobo(r) {
  if (r.falhou) return "erro";
  if (r.token) return "ok";
  return r.toque ? "toque" : "verificando";
}
function atualizarRobo(r) {
  const status = $(`${r.caixa}-status`);
  if (!r.ativo) { status.hidden = true; return; }
  const estado = estadoDoRobo(r);
  status.dataset.estado = estado;
  status.textContent = estado === "erro" ? avisoDoRobo(r) : STATUS_DO_ROBO[estado];
  status.hidden = false;
  // O seletor de arquivo do iPhone só abre direto do toque: o botão espera a verificação.
  if (r === roboApple) {
    if (estado === "ok") $(r.botao).removeAttribute("aria-disabled");
    else $(r.botao).setAttribute("aria-disabled", "true");
  }
}
const turnstileConfig = { chave: null, script: null };

async function prepararTurnstile() {
  let chave = null;
  try {
    const r = await fetch("/api/config", { cache: "no-store" });
    chave = (await r.json()).turnstile;
  } catch (_) {}
  if (!chave) return;
  turnstileConfig.chave = chave;
  robo.ativo = roboApple.ativo = true;
  atualizarRobo(robo);
  atualizarRobo(roboApple);
  turnstileConfig.script = new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = ok;
    s.onerror = falha;
    document.head.append(s);
  });
  renderizarRobo(robo);
  if (!$("tela-apple").hidden) renderizarRobo(roboApple);
}

function renderizarRobo(r) {
  if (!turnstileConfig.script || r.id !== null) return;
  turnstileConfig.script.then(() => {
    if (r.id !== null) return;
    const caixa = $(r.caixa);
    r.id = window.turnstile.render(`#${r.caixa}`, {
      sitekey: turnstileConfig.chave,
      action: r.acao,
      theme: "dark",
      language: "pt-br",
      appearance: "interaction-only",
      // O formato normal pede 300px; em celular estreito ele corta o texto.
      size: caixa.clientWidth < 300 ? "compact" : "normal",
      callback: (t) => { r.token = t; r.falhou = false; atualizarRobo(r); },
      "expired-callback": () => { r.token = null; atualizarRobo(r); },
      "error-callback": () => { r.token = null; r.falhou = true; atualizarRobo(r); },
      "before-interactive-callback": () => { caixa.classList.add("visivel"); r.toque = true; atualizarRobo(r); },
      "after-interactive-callback": () => { caixa.classList.remove("visivel"); r.toque = false; atualizarRobo(r); },
    });
  }, () => { r.falhou = true; atualizarRobo(r); });
}

function avisoDoRobo(r) {
  return r.falhou
    ? "A verificação anti-robô não carregou. Recarregue a página; se continuar, desligue o bloqueador de anúncios neste site."
    : "A verificação anti-robô não terminou. Recarregue a página. Se abriu o link dentro do Instagram, abra no navegador do celular.";
}

// Cada token vale uma vez: depois de usado, pede outro.
function renovarTurnstile(r = robo) {
  r.token = null;
  if (r.id !== null && window.turnstile) window.turnstile.reset(r.id);
  atualizarRobo(r);
}

async function entrar() {
  const aviso = $("inicio-erro");
  const botao = $("botao-entrar");
  if (botao.getAttribute("aria-disabled") === "true") return; // já está indo
  if (!$("aceite").checked) {
    aviso.textContent = "Marque a autorização acima para continuar.";
    aviso.hidden = false;
    $("aceite").focus();
    return;
  }
  aviso.hidden = true;
  if (robo.ativo && !robo.token) {
    const texto = botao.textContent;
    botao.setAttribute("aria-disabled", "true");
    botao.textContent = "Esperando a verificação…";
    await tokenDoRobo(robo, 20000);
    botao.textContent = texto;
    botao.removeAttribute("aria-disabled");
    if (!robo.token) {
      aviso.textContent = avisoDoRobo(robo);
      aviso.hidden = false;
      return;
    }
  }
  botao.setAttribute("aria-disabled", "true");
  const cabecalhos = robo.token ? { "X-Turnstile": robo.token } : {};
  try {
    const r = await fetch("/api/login", { method: "POST", headers: cabecalhos });
    const corpo = await r.json().catch(() => ({}));
    if (corpo.erro === "robo") {
      aviso.textContent = corpo.mensagem;
      aviso.hidden = false;
      return;
    }
    if (!r.ok) return mostrarErro(corpo.erro || "falha_xiaomi");
    guardar(JSON.stringify({ id: corpo.id, link: corpo.login_url }));
    abrirEspera(corpo.id, corpo.login_url);
  } catch (_) {
    aviso.textContent = "Sem conexão com o site. Confira a internet e tente de novo.";
    aviso.hidden = false;
  } finally {
    renovarTurnstile();
    botao.removeAttribute("aria-disabled");
  }
}

let temporizador = null;
let fraseTimer = null;
let acompanhando = null;
let rodada = 0;
let buscando = false;

function pararAcompanhamento() {
  clearTimeout(temporizador);
  clearInterval(fraseTimer);
  fraseTimer = null;
  acompanhando = null;
  rodada++; // pedidos ainda no ar não mexem mais na tela
}

// Só abre link https da própria Xiaomi (o servidor já confere; aqui é a segunda trava).
function linkDaXiaomi(link) {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && (u.hostname === "xiaomi.com" || u.hostname.endsWith(".xiaomi.com"));
  } catch (_) { return false; }
}

// O id do pedido vai em cabeçalho, nunca no endereço (endereços acabam em logs).
function comPedido(id, extra = {}) {
  return { cache: "no-store", ...extra, headers: { "X-Pedido": id } };
}

function abrirEspera(id, link) {
  if (!linkDaXiaomi(link)) return mostrarErro("falha_xiaomi");
  $("link-login").href = link;
  mostrar("tela-login");
  acompanhar(id);
}

const FRASES = [
  "Entrou. Agora é com a gente.",
  "Contando os passos de janeiro a dezembro…",
  "Somando as horas de treino…",
  "Medindo o coração em repouso…",
  "Escolhendo o seu perfil do ano…",
];
const FRASES_APPLE = [
  "Lendo o arquivo aqui no seu aparelho…",
  "Contando os passos de cada dia…",
  "Separando as noites de sono…",
  "Somando os treinos do ano…",
  "Arquivo grande, quase lá…",
];

function abrirColeta(frases = FRASES) {
  if (!$("tela-coleta").hidden) return;
  mostrar("tela-coleta");
  atualizarProgresso(0);
  let i = 0;
  $("coleta-frase").textContent = frases[0];
  fraseTimer = setInterval(() => {
    i = Math.min(i + 1, frases.length - 1);
    $("coleta-frase").textContent = frases[i];
  }, 9000);
}

function atualizarProgresso(fracao) {
  const pct = Math.round(fracao * 100);
  $("coleta-pct").textContent = pct;
  $("coleta-pista").setAttribute("aria-valuenow", pct);
  const raia = document.querySelector("#coleta-pista .progresso");
  if (raia) raia.style.strokeDashoffset = String(1 - fracao);
}

// Com o navegador minimizado, o celular congela a página e um pedido pode ficar
// pendurado para sempre, sem dar erro. Por isso cada pedido tem prazo.
async function buscarComPrazo(url, opcoes, prazoMs = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), prazoMs);
  try {
    return await fetch(url, { ...opcoes, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function acompanhar(id) {
  clearTimeout(temporizador);
  acompanhando = id;
  const minha = ++rodada; // uma retomada cancela a rodada anterior
  const passo = async () => {
    if (minha !== rodada) return;
    let estado;
    try {
      const r = await buscarComPrazo("/api/login/estado", comPedido(id));
      if (minha !== rodada) return;
      if (r.status === 404) return mostrarErro("expirado");
      estado = await r.json();
    } catch (_) {
      if (minha !== rodada) return;
      temporizador = setTimeout(passo, 3000); // sem rede ou sem resposta: tenta de novo
      return;
    }
    if (minha !== rodada) return;
    if (estado.estado === "erro") return mostrarErro(estado.erro);
    if (estado.estado === "coletando" || estado.estado === "pronto") {
      abrirColeta();
      atualizarProgresso(estado.progresso || 0);
    }
    if (estado.estado === "pronto") return buscarResultado(id);
    temporizador = setTimeout(passo, 1500);
  };
  passo();
}

async function buscarResultado(id) {
  clearTimeout(temporizador);
  const minha = rodada;
  buscando = true;
  try {
    const r = await buscarComPrazo("/api/resultado", comPedido(id), 30000);
    if (minha !== rodada) return;
    if (!r.ok) return mostrarErro("expirado");
    const dados = await r.json();
    pararAcompanhamento();
    guardar(null);
    iniciarStories(dados);
  } catch (_) {
    if (minha !== rodada) return;
    temporizador = setTimeout(() => acompanhar(id), 2000);
  } finally {
    buscando = false;
  }
}

// Voltou para a aba no meio da espera: pergunta de novo na hora, em vez de
// esperar um pedido que pode ter morrido enquanto o navegador estava minimizado.
function retomarSeEsperando() {
  if (document.hidden || !acompanhando || buscando) return;
  if ($("tela-coleta").hidden && $("tela-login").hidden) return;
  acompanhar(acompanhando);
}
document.addEventListener("visibilitychange", retomarSeEsperando);
window.addEventListener("pageshow", retomarSeEsperando);

async function tokenDoRobo(r, esperaMs = 15000) {
  if (!r.ativo) return null;
  for (let t = 0; !r.token && !r.falhou && (t < esperaMs || (r.toque && t < 120000)); t += 250) {
    await new Promise((ok) => setTimeout(ok, 250));
  }
  return r.token;
}

function abrirApple() {
  telaDeOrigem = "tela-apple";
  $("apple-erro").hidden = true;
  mostrar("tela-apple");
  renderizarRobo(roboApple);
}

function escolherArquivoApple() {
  const aviso = $("apple-erro");
  if (!$("apple-aceite").checked) {
    aviso.textContent = "Marque a autorização acima para continuar.";
    aviso.hidden = false;
    $("apple-aceite").focus();
    return;
  }
  if (roboApple.ativo && !roboApple.token) {
    aviso.textContent = roboApple.falhou ? avisoDoRobo(roboApple)
      : "Espere a verificação anti-robô terminar: o botão libera sozinho em alguns segundos.";
    aviso.hidden = false;
    return;
  }
  aviso.hidden = true;
  $("apple-arquivo").value = "";
  $("apple-arquivo").click();
}

async function lerArquivoApple() {
  const arquivo = $("apple-arquivo").files[0];
  if (!arquivo) return;
  abrirColeta(FRASES_APPLE);
  let totais;
  try {
    totais = await AppleSaude.lerExportacao(arquivo, new Date().getFullYear(), (f) => atualizarProgresso(f * 0.9));
  } catch (e) {
    return mostrarErro(ERROS_DO_ARQUIVO[e && e.codigo] || "arquivo");
  }
  try {
    // O token vence em 5 minutos e a Cloudflare troca sozinha; uma leitura longa
    // pode terminar bem na troca, então espera um pouco pelo novo.
    const token = await tokenDoRobo(roboApple);
    if (roboApple.ativo && !token) return mostrarErro("robo");
    renovarTurnstile(roboApple); // este já vai ser gasto; a próxima tentativa usa outro
    const r = await fetch("/api/apple", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", ...(token ? { "X-Turnstile": token } : {}) },
      body: JSON.stringify(totais),
    });
    const corpo = await r.json().catch(() => ({}));
    if (r.status === 422) return mostrarErro("sem_dados_apple");
    if (!r.ok) {
      const conhecidos = ["muitas_tentativas", "arquivo", "robo"];
      return mostrarErro(conhecidos.includes(corpo.erro) ? corpo.erro : "interno");
    }
    atualizarProgresso(1);
    pararAcompanhamento();
    iniciarStories(corpo);
  } catch (_) {
    mostrarErro("interno");
  }
}

async function cancelar() {
  const g = lerGuardado();
  guardar(null);
  pararAcompanhamento();
  if (g) {
    try { await fetch("/api/login", comPedido(JSON.parse(g).id, { method: "DELETE" })); } catch (_) {}
  }
  mostrar("tela-inicio");
}

const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MEDIA_MUNDIAL_PASSOS = 5000; // Althoff et al., Nature, 2017: cerca de 5 mil por dia
const OMS_MIN_SEMANA = 150;        // OMS: 150 minutos de atividade moderada por semana

const DURACAO = { abertura: 5000, teaser: 3200, numero: 7500, marcas: 8500, ranking: 8500, quiz: 8500, persona: 9000, resumo: 0 };
const maiuscula = (t) => t[0].toUpperCase() + t.slice(1);

function opcoesDoQuiz(serie) {
  const certa = serie.indexOf(Math.max(...serie));
  const outras = serie.map((v, i) => [v, i]).filter(([v, i]) => v > 0 && i !== certa);
  if (outras.length < 2) return null;
  outras.sort((a, b) => b[0] - a[0]);
  const escolhidas = [certa, outras[0][1], outras[outras.length - 1][1]].sort((a, b) => a - b);
  return { certa, opcoes: escolhidas };
}

const KM_MARATONA = 42.195, KM_SP_RIO = 430, KM_CANAL_DA_MANCHA = 34;
const DISTANCIA = {
  corrida: { contexto: "Só correndo, foram", motivo: "pista", ref: KM_MARATONA, comp: (x) => `Dá ${fmt1.format(x)} maratonas.` },
  caminhada: { contexto: "Só nas caminhadas, foram", motivo: "icone:rota", ref: KM_MARATONA, comp: (x) => `Dá ${fmt1.format(x)} maratonas, a pé.` },
  trilha: { contexto: "Só em trilha, foram", motivo: "icone:rota", ref: KM_MARATONA, comp: (x) => `Dá ${fmt1.format(x)} maratonas, no mato.` },
  bike: {
    contexto: "Só pedalando, foram", motivo: "icone:roda", ref: KM_SP_RIO,
    comp: (x) => x >= 1 ? `Dá ${fmt1.format(x)} viagens de São Paulo ao Rio.` : `Dá ${Math.round(x * 100)}% do caminho de São Paulo ao Rio.`,
  },
  agua: {
    contexto: "Só nadando, foram", motivo: "icone:onda", ref: KM_CANAL_DA_MANCHA,
    comp: (x) => x >= 1 ? `Dá ${fmt1.format(x)} travessias do Canal da Mancha, que tem 34 km.` : `Dá ${Math.round(x * 100)}% da travessia do Canal da Mancha, que tem 34 km.`,
  },
};

function telaDeDistancia(tr) {
  const [grupo, km] = Object.entries(tr.km_por_grupo || {}).find(([g]) => DISTANCIA[g]) || [];
  if (!grupo || km < 10) return null;
  const info = DISTANCIA[grupo];
  const fatos = [info.comp(km / info.ref)];
  const longo = tr.mais_longo;
  if (longo && longo.data && longo.min >= 30) {
    fatos.push(`O treino mais longo do ano foi de ${longo.modalidade.toLowerCase()}: ${horasMin(longo.min)}, em ${dataCurta(longo.data)}.`);
  }
  return { tipo: "numero", cor: "lima", motivo: info.motivo, contexto: info.contexto, numero: Math.round(km), unidade: "quilômetros", fatos };
}

function montarTelas(d) {
  const t = [];
  const p = d.passos || {}, tr = d.treinos || {}, c = d.coracao || {};
  const s = d.sono || {}, at = d.atividade || {}, cu = d.curiosidades || {};

  t.push({ tipo: "abertura", cor: "oliva", motivo: "pista", grande: "2026", fato: "O seu ano em movimento, do primeiro ao último dia." });

  if (p.mostrar) {
    t.push({ tipo: "teaser", cor: "tinta", motivo: "listras", frase: "Você andou. A gente contou." });
    const fatos = [`Isso dá ${fmt1.format(p.km)} km, ou ${fmt1.format(cu.maratonas)} maratonas.`];
    if (p.media_dia > MEDIA_MUNDIAL_PASSOS) {
      fatos.push(`A sua média foi de ${fmt.format(p.media_dia)} por dia. A média mundial fica perto de 5 mil.`);
    }
    t.push({ tipo: "numero", cor: "lima", motivo: "pista", contexto: "Neste ano você deu", numero: p.total, unidade: "passos", fatos });

    const quiz = p.por_mes && opcoesDoQuiz(p.por_mes);
    if (quiz) {
      t.push({
        tipo: "quiz", cor: "salvia", motivo: "icone:rota",
        pergunta: "Em que mês você mais andou?",
        opcoes: quiz.opcoes.map((i) => maiuscula(MESES_LONGOS[i])), certa: quiz.opcoes.indexOf(quiz.certa),
        contexto: "O seu mês mais andado", grande: maiuscula(MESES_LONGOS[quiz.certa]),
        serie: p.por_mes, destaque: quiz.certa,
        fatos: [`${fmt.format(p.por_mes[quiz.certa])} passos. E o seu dia recorde foi ${dataCurta(p.dia_recorde.data)}, com ${fmt.format(p.dia_recorde.passos)} passos.`],
      });
    }
    if (p.dias_na_meta >= 20) {
      const fatos = [];
      if (p.maior_sequencia_meta >= 3) fatos.push(`A maior sequência foi de ${fmt.format(p.maior_sequencia_meta)} dias seguidos.`);
      const contexto = p.meta_propria === false ? `Você passou de ${fmt.format(p.meta)} passos em` : `Você bateu a meta de ${fmt.format(p.meta)} passos em`;
      t.push({
        tipo: "numero", cor: "brasa", motivo: "icone:alvo", contexto,
        numero: p.dias_na_meta, unidade: "dias", fatos,
      });
    }
  }

  if (tr.mostrar) {
    t.push({ tipo: "teaser", cor: "tinta", motivo: "listras", frase: "Agora, o suor.", apoio: d.fonte === "apple" ? "Tudo o que ficou registrado como treino." : "Tudo o que o relógio marcou como treino." });
    const horas = cu.filmes_de_2h >= 2 ? `Foram ${fmt.format(tr.horas)} horas, o mesmo que ${fmt.format(cu.filmes_de_2h)} filmes de 2 horas.`
      : tr.minutos >= 120 ? `Foram ${horasMin(tr.minutos)} de treino, mais que um filme inteiro.`
      : `Foram ${fmt.format(tr.minutos)} minutos de treino.`;
    const serieTreinos = (tr.por_mes || []).some((v) => v > 0) ? tr.por_mes : null;
    const lista = Object.entries(tr.por_modalidade).slice(0, 5);
    const fatosTreino = [];
    if (serieTreinos) {
      const melhor = serieTreinos.indexOf(Math.max(...serieTreinos));
      const u = Graficos.valorDoRisco(serieTreinos);
      fatosTreino.push(`O mês mais cheio foi ${MESES_LONGOS[melhor]}, com ${fmt.format(serieTreinos[melhor])} treinos.`);
      if (u > 1) fatosTreino.push(`Cada risco vale ${u} treinos.`);
    }
    if (!serieTreinos || lista.length <= 1) fatosTreino.push(horas);
    t.push({
      tipo: "marcas", cor: "musgo", figura: Figuras.deModalidade(tr.favorita),
      contexto: "Você treinou", numero: tr.quantidade, unidade: "vezes", serie: serieTreinos, fatos: fatosTreino,
    });
    if (lista.length > 1) {
      t.push({ tipo: "ranking", cor: "papel", motivo: "listras", contexto: "As suas modalidades", lista, fatos: [horas] });
    } else if (tr.favorita !== "Outros") {
      t.push({ tipo: "numero", cor: "papel", motivo: "listras", contexto: "A sua modalidade do ano", grande: tr.favorita, unidade: `${fmt.format(tr.quantidade)} treinos`, fatos: [] });
    }
    const distancia = telaDeDistancia(tr);
    if (distancia) t.push(distancia);
    const manha = tr.hora_favorita >= 5 && tr.hora_favorita < 18;
    t.push({
      tipo: "numero", cor: "oliva", motivo: manha ? "icone:sol" : "icone:lua",
      contexto: "O horário em que você mais treinou", grande: `${tr.hora_favorita}h`,
      fatos: [`E ${tr.dia_favorito} foi o dia da semana com mais treinos.`],
    });
    if (tr.maior_sequencia_semanas >= 3) {
      t.push({
        tipo: "numero", cor: "brasa", motivo: "icone:chama", contexto: "A sua maior sequência", numero: tr.maior_sequencia_semanas,
        unidade: "semanas seguidas", fatos: ["Treinando pelo menos uma vez em cada uma delas."],
      });
    }
  }

  if (c.mostrar || s.mostrar) {
    const partes = [c.mostrar && "coração", s.mostrar && "sono", at.kcal_ativas && "energia"].filter(Boolean);
    t.push({ tipo: "teaser", cor: "tinta", motivo: "ecg", frase: "E por dentro?", apoio: `${maiuscula(emLista(partes))}.` });
  }

  if (c.mostrar) {
    const v = c.repouso_variacao;
    const fato = c.dias < 120 ? `Média dos ${fmt.format(c.dias)} dias com o relógio no pulso.`
      : v <= -2 ? `Caiu ${-v} bpm do começo para o fim do ano.`
      : v >= 2 ? `Subiu ${v} bpm do começo para o fim do ano.`
      : "Ficou firme o ano inteiro.";
    t.push({ tipo: "numero", cor: "brasa", motivo: "ecg", contexto: "O seu coração em repouso", numero: c.repouso_media, unidade: "batidas por minuto", fatos: [fato] });
  }

  if (s.mostrar && s.modo === "completo") {
    t.push({
      tipo: "numero", cor: "oliva", motivo: "icone:lua", contexto: "Você dormiu, em média,", grande: horasMin(s.media_min), unidade: "por noite",
      fatos: [
        `A melhor noite foi em ${dataCurta(s.melhor_noite.data)}: ${horasMin(s.melhor_noite.min)}.`,
        ...(s.hora_dormir ? [`Você costuma pegar no sono por volta das ${s.hora_dormir.replace(":", "h")}.`] : []),
      ],
    });
  } else if (s.mostrar && s.modo === "pouco") {
    t.push({
      tipo: "numero", cor: "musgo", motivo: "icone:lua", contexto: "A sua melhor noite teve",
      grande: horasMin(s.melhor_noite.min), unidade: "de sono", fatos: [`Foi em ${dataCurta(s.melhor_noite.data)}.`],
    });
  }

  if (at.kcal_ativas) {
    const fatos = [`O mesmo que ${fmt.format(cu.brigadeiros)} brigadeiros.`];
    const porSemana = at.dias ? Math.round(at.minutos_ativos / (at.dias / 7)) : 0;
    if (porSemana >= OMS_MIN_SEMANA) fatos.push(`E ${fmt.format(porSemana)} minutos ativos por semana. A OMS recomenda 150.`);
    t.push({ tipo: "numero", cor: "lima", motivo: "icone:chama", contexto: "Você gastou, se mexendo,", numero: at.kcal_ativas, unidade: "calorias", fatos });
  }

  t.push({ tipo: "teaser", cor: "tinta", motivo: "raios", frase: "Hora do seu perfil." });
  t.push({
    tipo: "persona", cor: "oliva", motivo: "raios", chave: d.persona.chave, contexto: "O seu perfil de 2026",
    grande: d.persona.nome, fatos: [d.persona.frase], selos: d.persona.selos || [],
    combina: (d.persona.selos || []).length >= 2 ? [] : d.persona.combina || [],
  });

  const grade = [];
  if (p.mostrar) grade.push(["Passos", fmt.format(p.total)]);
  if (tr.mostrar) grade.push(["Treinos", fmt.format(tr.quantidade)], ["Horas treinando", fmt.format(tr.horas)]);
  if (c.mostrar) grade.push(["Pulso em repouso", `${c.repouso_media} bpm`]);
  if (s.mostrar && s.modo === "completo") grade.push(["Sono por noite", horasMin(s.media_min)]);
  const soUm = grade.length <= 1;
  const km = soUm && p.mostrar && p.km >= 1 ? p.km : null;
  if (km != null) grade.push(["Distância a pé", `${fmt.format(Math.round(km))} km`]);
  const kcal = soUm && at.kcal_ativas ? at.kcal_ativas : null;
  if (kcal != null) grade.push(["Calorias se mexendo", fmt.format(kcal)]);
  t.push({
    tipo: "resumo", cor: "preto", chave: d.persona.chave, grande: d.persona.nome, grade: grade.slice(0, 4),
    top: tr.mostrar ? Object.keys(tr.por_modalidade).slice(0, 3) : [],
    nums: {
      passos: p.mostrar ? p.total : null,
      treinos: tr.mostrar ? tr.quantidade : null,
      horas: tr.mostrar ? tr.horas : null,
      bpm: c.mostrar ? c.repouso_media : null,
      sono: s.mostrar && s.modo === "completo" ? s.media_min : null,
      km, kcal,
    },
  });
  return t;
}

let telas = [];
let atual = 0;

function iniciarStories(dados) {
  telas = montarTelas(dados);
  atual = 0;
  $("stories-barras").replaceChildren(...telas.map(() => {
    const s = document.createElement("span");
    s.append(document.createElement("i"));
    return s;
  }));
  mostrar("tela-stories");
  desenharTela();
}

function criar(tag, cls, texto, atraso) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto != null) e.textContent = texto;
  if (atraso != null) e.style.setProperty("--atraso", `${atraso}ms`);
  return e;
}

const TETO_GRANDE = { marcas: 0.15, quiz: 0.17, persona: 0.2, resumo: 0.15 };

const FAIXA = { abertura: "34%", teaser: "40%", numero: "30%", marcas: "0px", ranking: "22%", quiz: "18%", persona: "34%", resumo: "0px" };

function desenharTela() {
  const tela = telas[atual];
  const slide = $("slide");
  const stories = $("tela-stories");
  stories.className = `stories cor-${tela.cor}`;
  slide.className = `slide tipo-${tela.tipo}`;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue(`--${tela.cor}`).trim();

  const faixa = criar("div", "slide-motivo");
  faixa.style.setProperty("--faixa", FAIXA[tela.tipo]);
  const conteudo = criar("div", "slide-conteudo");
  slide.replaceChildren(faixa, conteudo);

  CONTEUDO[tela.tipo](conteudo, tela);

  const grande = conteudo.querySelector(".slide-grande");
  const teto = TETO_GRANDE[tela.tipo] || 0.3;
  if (grande) tela.numero != null ? contar(grande, tela.numero, teto) : ajustar(grande, null, teto);
  if (tela.tipo === "resumo" && grande) {
    const [primeira, ...resto] = grande.textContent.split(" ");
    grande.replaceChildren(criar("span", "realce", primeira), resto.length ? " " + resto.join(" ") : "");
  }
  for (const dd of conteudo.querySelectorAll(".resumo-grade dd")) encolherAteCaber(dd, 18);
  let acima = Infinity;
  for (const nome of conteudo.querySelectorAll(".ranking .nome")) {
    encolherNome(nome);
    const tam = Math.min(acima, parseFloat(getComputedStyle(nome).fontSize));
    nome.style.setProperty("--tam", `${tam}px`);
    acima = tam;
  }
  encaixar(slide, conteudo, faixa, grande);

  const { width: L, height: A } = faixa.getBoundingClientRect();
  if (tela.motivo && A > 0) faixa.append(Graficos.svgDoMotivo(tela.motivo, Math.round(L), Math.round(A), true));
  if (tela.tipo === "persona") faixa.append(Graficos.svgEscudo(tela.chave));
  if (tela.figura) conteudo.querySelector(".marcas-figura").append(Figuras.svg(tela.figura));
  const placar = conteudo.querySelector(".placar");
  if (placar) {
    const r = placar.getBoundingClientRect();
    if (r.height > 0) placar.append(Graficos.svgDasMarcas(tela.serie, Math.round(r.width), Math.round(r.height)));
  }

  const mostraAcoes = !["abertura", "teaser"].includes(tela.tipo) && !(tela.tipo === "quiz" && !tela.respondida);
  $("stories-acoes").hidden = !mostraAcoes;
  $("stories-dica").hidden = atual !== 0;
  iniciarTempo();
}

function fatosEm(conteudo, fatos, atraso) {
  for (const f of fatos || []) { conteudo.append(criar("p", "slide-fato entra", f, atraso)); atraso += 120; }
}

const CONTEUDO = {
  abertura(c, tela) {
    c.append(criar("p", "slide-contexto entra", "Retrospectiva Fit", 0));
    c.append(criar("p", "slide-grande entra-grande", tela.grande, 120));
    c.append(criar("p", "slide-fato entra", tela.fato, 420));
  },
  teaser(c, tela) {
    c.append(criar("p", "teaser-frase entra", tela.frase, 150));
    if (tela.apoio) c.append(criar("p", "teaser-apoio entra", tela.apoio, 450));
  },
  numero(c, tela) {
    c.append(criar("p", "slide-contexto entra", tela.contexto, 0));
    c.append(criar("p", "slide-grande entra-grande", tela.numero != null ? "0" : tela.grande, 100));
    if (tela.unidade) c.append(criar("p", "slide-unidade entra", tela.unidade, 350));
    fatosEm(c, tela.fatos, 500);
  },
  marcas(c, tela) {
    c.append(criar("p", "slide-contexto entra", tela.contexto, 0));
    const topo = criar("div", "marcas-topo");
    const numero = criar("div", "marcas-numero");
    numero.append(criar("p", "slide-grande entra-grande", "0", 100), criar("p", "slide-unidade entra", tela.unidade, 350));
    topo.append(numero, criar("div", "marcas-figura"));
    c.append(topo);
    if (tela.serie) {
      const placar = criar("div", "placar");
      placar.setAttribute("aria-hidden", "true");
      c.append(placar);
    }
    fatosEm(c, tela.fatos, tela.serie ? 1300 : 500);
  },
  ranking(c, tela) {
    c.append(criar("p", "slide-contexto entra", tela.contexto, 0));
    const ol = criar("ol", "ranking");
    const tamanhos = ["3.4rem", "2.6rem", "2.1rem", "1.75rem", "1.5rem"];
    tela.lista.forEach(([nome, qtd], i) => {
      const li = criar("li", "entra", null, 120 + i * 90);
      const n = criar("span", "nome", nome);
      n.style.setProperty("--tam", tamanhos[i]);
      li.append(criar("span", "pos", String(i + 1)), n, criar("span", "qtd", fmt.format(qtd)));
      ol.append(li);
    });
    c.append(ol);
    fatosEm(c, tela.fatos, 650);
  },
  quiz(c, tela) {
    if (!tela.respondida) {
      c.append(criar("p", "slide-contexto entra", "Chute rápido", 0));
      c.append(criar("p", "teaser-frase entra", tela.pergunta, 100));
      const opcoes = criar("div", "quiz-opcoes");
      tela.opcoes.forEach((nome, i) => {
        const b = criar("button", "entra", nome, 300 + i * 90);
        b.type = "button";
        b.addEventListener("click", (e) => { e.stopPropagation(); responder(tela, i, opcoes); });
        opcoes.append(b);
      });
      c.append(opcoes);
      return;
    }
    c.append(criar("p", "slide-contexto entra", tela.acertou ? "Acertou. O seu mês mais andado" : "Quase. O seu mês mais andado", 0));
    c.append(criar("p", "slide-grande entra-grande", tela.grande, 100));
    const maximo = Math.max(...tela.serie);
    const barras = criar("div", "meses");
    barras.setAttribute("aria-hidden", "true");
    tela.serie.forEach((v, i) => {
      const b = criar("div", i === tela.destaque ? "topo" : "");
      b.style.setProperty("--h", `${Math.max(2, (v / maximo) * 100)}%`);
      b.style.setProperty("--i", i);
      barras.append(b);
    });
    const rotulos = criar("div", "meses-rotulos");
    rotulos.setAttribute("aria-hidden", "true");
    for (const m of MESES_LONGOS) rotulos.append(criar("span", "", m[0].toUpperCase()));
    c.append(barras, rotulos);
    fatosEm(c, tela.fatos, 600);
  },
  persona(c, tela) {
    c.append(criar("p", "slide-contexto entra", tela.contexto, 300));
    c.append(criar("p", "slide-grande entra-grande", tela.grande, 450));
    fatosEm(c, tela.fatos, 750);
    if (tela.selos.length) {
      const lista = criar("ul", "selos entra", null, 850);
      for (const s of tela.selos) lista.append(criar("li", "", s));
      c.append(lista);
    }
    if (tela.combina.length) {
      const linha = criar("p", "combina entra", "Combina com ", 1000);
      for (const nome of tela.combina) linha.append(criar("b", "", nome));
      c.append(linha);
    }
  },
  resumo(c, tela) {
    for (const cls of ["b1", "b2"]) {
      const e = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      e.setAttribute("viewBox", "0 0 100 100");
      e.setAttribute("aria-hidden", "true");
      e.classList.add("resumo-brilho", cls);
      e.innerHTML = '<path d="M50 0 C54 34 66 46 100 50 C66 54 54 66 50 100 C46 66 34 54 0 50 C34 46 46 34 50 0 Z"/>';
      c.append(e);
    }
    const topo = criar("div", "resumo-topo entra", null, 0);
    topo.append(Graficos.svgEscudo(tela.chave), criar("p", "", "O meu 2026"));
    c.append(topo);
    c.append(criar("p", "slide-grande resumo-nome entra-grande", tela.grande, 120));
    const dl = criar("dl", "resumo-grade entra", null, 350);
    tela.grade.forEach(([rotulo, valor], i) => {
      const item = criar("div", i === 0 ? "destaque" : "");
      item.append(criar("dt", "", rotulo), criar("dd", "", valor));
      dl.append(item);
    });
    c.append(dl);
    if (tela.top.length) {
      const bloco = criar("div", "resumo-modalidades entra", null, 500);
      const ul = document.createElement("ul");
      for (const nome of tela.top) ul.append(criar("li", "", nome));
      bloco.append(criar("p", "resumo-rotulo", "Modalidades mais feitas"), ul);
      c.append(bloco);
    }
    const rever = criar("button", "botao-rever entra", "Ver tudo de novo", 650);
    rever.type = "button";
    rever.addEventListener("click", (e) => { e.stopPropagation(); irPara(0); });
    c.append(rever);
  },

};

function responder(tela, escolhida, caixa) {
  tela.respondida = true;
  tela.acertou = escolhida === tela.certa;
  [...caixa.children].forEach((b, i) => {
    b.disabled = true;
    if (i === tela.certa) b.classList.add("certa");
    else if (i === escolhida) b.classList.add("errada");
  });
  setTimeout(() => { if (telas[atual] === tela) desenharTela(); }, 900);
}

function ajustar(elemento, textoFinal, tetoFrac = 0.3) {
  const largura = elemento.parentElement.clientWidth - 8;
  const medida = textoFinal || elemento.textContent;
  const original = elemento.textContent;
  elemento.style.fontSize = "100px";
  elemento.style.whiteSpace = "nowrap";
  elemento.style.width = "";
  const larguraDe = (texto) => { elemento.textContent = texto; return elemento.scrollWidth; };
  const teto = Math.min(340, window.innerHeight * tetoFrac);
  let tamanho = (100 * largura) / larguraDe(medida);
  let quebra = false;
  if (tamanho < 90 && medida.includes(" ")) {
    const maior = Math.max(...medida.split(" ").map(larguraDe));
    tamanho = (100 * largura) / maior;
    quebra = true;
  }
  tamanho = Math.min(teto, Math.max(44, tamanho));
  elemento.style.fontSize = tamanho + "px";
  elemento.style.whiteSpace = quebra ? "normal" : "nowrap";
  elemento.style.width = quebra ? "auto" : "";
  elemento.textContent = original;
}

// Quanto falta (negativo) ou sobra de altura no conteúdo. Usa offsetTop, que
// ignora os transforms das animações de entrada.
function sobraDe(conteudo) {
  const estilo = getComputedStyle(conteudo);
  const livre = conteudo.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom);
  const filhos = [...conteudo.children].filter((el) => el.offsetParent && getComputedStyle(el).position !== "absolute");
  if (!filhos.length) return livre;
  const ultimo = filhos[filhos.length - 1];
  const fim = ultimo.offsetTop + ultimo.offsetHeight + parseFloat(getComputedStyle(ultimo).marginBottom);
  return livre - (fim - filhos[0].offsetTop);
}

function encaixar(slide, conteudo, faixa, grande) {
  slide.classList.remove("compacto");
  if (sobraDe(conteudo) >= 0) return;
  slide.classList.add("compacto");
  const tamInicial = grande ? parseFloat(grande.style.fontSize) || 0 : 0;
  let tam = tamInicial;
  while (grande && sobraDe(conteudo) < 0 && tam > Math.max(40, tamInicial * 0.75)) {
    tam *= 0.94;
    grande.style.fontSize = `${tam}px`;
  }
  let h = faixa.getBoundingClientRect().height;
  const minimo = Math.min(h, innerHeight * 0.12);
  while (sobraDe(conteudo) < 0 && h > minimo) {
    h = Math.max(minimo, h * 0.88);
    faixa.style.height = `${h}px`;
  }
  while (grande && sobraDe(conteudo) < 0 && tam > 40) {
    tam *= 0.92;
    grande.style.fontSize = `${tam}px`;
  }
  const nomes = [...conteudo.querySelectorAll(".ranking .nome")];
  let escala = 1;
  while (nomes.length && sobraDe(conteudo) < 0 && escala > 0.5) {
    escala *= 0.92;
    for (const n of nomes) n.style.setProperty("--tam", `${parseFloat(getComputedStyle(n).fontSize) * 0.92}px`);
  }
  for (const sel of [".combina", ".selos li:nth-child(3)", ".resumo-modalidades", ".selos li:nth-child(2)"]) {
    if (sobraDe(conteudo) >= 0) break;
    const el = conteudo.querySelector(sel);
    if (el) el.hidden = true;
  }
}

function encolherAteCaber(el, minimo) {
  let tam = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth + 1 && tam > minimo) {
    tam *= 0.94;
    el.style.fontSize = `${tam}px`;
  }
}

function encolherNome(nome) {
  const qtd = nome.parentElement.querySelector(".qtd");
  let tam = parseFloat(getComputedStyle(nome).fontSize);
  while (nome.getBoundingClientRect().right > qtd.getBoundingClientRect().left - 8 && tam > 16) {
    tam *= 0.94;
    nome.style.setProperty("--tam", `${tam}px`);
  }
}

function contar(elemento, alvo, tetoFrac) {
  const final = fmt.format(alvo);
  ajustar(elemento, final, tetoFrac);
  if (SEM_MOVIMENTO) { elemento.textContent = final; return; }
  const inicio = performance.now() + 150, duracao = 1300;
  const quadro = (agora) => {
    const t = Math.max(0, Math.min(1, (agora - inicio) / duracao));
    const suave = 1 - Math.pow(1 - t, 3);
    elemento.textContent = fmt.format(Math.round(alvo * suave));
    if (t < 1 && elemento.isConnected) requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
}

function iniciarTempo() {
  const tela = telas[atual];
  [...$("stories-barras").children].forEach((b, i) => {
    b.className = i < atual ? "vista" : "";
    if (i === atual) {
      const nova = document.createElement("i");
      b.replaceChildren(nova);
      b.className = "agora";
      const duracao = DURACAO[tela.tipo];
      if (!duracao || (tela.tipo === "quiz" && !tela.respondida)) b.classList.add("esperando");
      b.style.setProperty("--duracao", `${duracao}ms`);
      nova.addEventListener("animationend", () => { if (telas[atual] === tela) irPara(atual + 1); });
    }
  });
}

function pausar(sim) {
  $("tela-stories").classList.toggle("pausado", sim);
}

function irPara(n) {
  if (n < 0 || n >= telas.length) return;
  atual = n;
  pausar(false);
  desenharTela();
}

$("botao-entrar").addEventListener("click", entrar);
$("botao-cancelar").addEventListener("click", cancelar);
$("botao-recomecar").addEventListener("click", () => {
  if (telaDeOrigem === "tela-apple") abrirApple(); else mostrar("tela-inicio");
});
$("botao-ir-apple").addEventListener("click", abrirApple);
$("apple-voltar").addEventListener("click", () => { telaDeOrigem = "tela-inicio"; mostrar("tela-inicio"); });
$("apple-escolher").addEventListener("click", escolherArquivoApple);
$("apple-arquivo").addEventListener("change", lerArquivoApple);

let seguraTimer = null, segurando = false;
$("slide").addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return;
  segurando = false;
  seguraTimer = setTimeout(() => { segurando = true; pausar(true); }, 220);
});
$("slide").addEventListener("pointerup", (e) => {
  clearTimeout(seguraTimer);
  if (e.target.closest("button")) return;
  if (segurando) { segurando = false; pausar(false); return; }
  const x = e.clientX / window.innerWidth;
  irPara(x < 0.3 ? atual - 1 : atual + 1);
});
$("slide").addEventListener("pointercancel", () => { clearTimeout(seguraTimer); if (segurando) { segurando = false; pausar(false); } });
$("slide").addEventListener("contextmenu", (e) => e.preventDefault());

document.addEventListener("keydown", (e) => {
  if ($("tela-stories").hidden) return;
  if (!$("escolha").hidden) { if (e.key === "Escape") fecharEscolha(); return; }
  if (e.key === "ArrowRight") irPara(atual + 1);
  if (e.key === "ArrowLeft") irPara(atual - 1);
  if (e.key === " ") { e.preventDefault(); pausar(!$("tela-stories").classList.contains("pausado")); }
});
document.addEventListener("visibilitychange", () => { if (!$("tela-stories").hidden) pausar(document.hidden); });

async function acaoImagem(e, modo) {
  e.stopPropagation();
  if (telas[atual].tipo === "resumo") { abrirEscolha(e.currentTarget); return; }
  pausar(true);
  await compartilharTela(telas[atual], modo);
  pausar(false);
}

const escolha = { tela: null, imagens: {}, estilo: ESTILOS_FINAL[0].chave, voltarPara: null };

function marcarEscolha(chave, focar = false) {
  escolha.estilo = chave;
  for (const b of $("escolha-opcoes").children) {
    const sim = b.dataset.estilo === chave;
    b.setAttribute("aria-checked", String(sim));
    b.tabIndex = sim ? 0 : -1;
    if (sim && focar) b.focus();
  }
}

async function abrirEscolha(botao) {
  pausar(true);
  escolha.voltarPara = botao;
  const tela = telas[atual];
  if (escolha.tela !== tela) {
    Object.values(escolha.imagens).forEach((i) => URL.revokeObjectURL(i.url));
    escolha.tela = tela;
    escolha.imagens = {};
    $("escolha-opcoes").replaceChildren(...ESTILOS_FINAL.map((e) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "escolha-opcao";
      b.dataset.estilo = e.chave;
      b.setAttribute("role", "radio");
      b.innerHTML = `<span class="escolha-miniatura"></span><span class="escolha-nome">${e.nome}</span>`;
      b.addEventListener("click", () => marcarEscolha(e.chave));
      return b;
    }));
    marcarEscolha(escolha.estilo);
  }
  $("escolha").hidden = false;
  [...$("escolha-opcoes").children].find((b) => b.dataset.estilo === escolha.estilo).focus();
  for (const e of ESTILOS_FINAL) {
    if (escolha.imagens[e.chave]) continue;
    const blob = await desenharCartao(tela, e.chave);
    if (escolha.tela !== tela) return;
    const url = URL.createObjectURL(blob);
    escolha.imagens[e.chave] = { blob, url };
    const img = new Image();
    img.src = url;
    img.alt = `Imagem no visual ${e.nome}`;
    $("escolha-opcoes").querySelector(`[data-estilo="${e.chave}"] .escolha-miniatura`).append(img);
  }
}

function fecharEscolha() {
  $("escolha").hidden = true;
  if (escolha.voltarPara) escolha.voltarPara.focus();
  pausar(false);
}

async function usarEscolha(modo, botao) {
  const pronta = escolha.imagens[escolha.estilo];
  await compartilharTela(escolha.tela, modo, { estilo: escolha.estilo, botao, pronta: pronta && pronta.blob });
}

$("escolha-fechar").addEventListener("click", fecharEscolha);
$("escolha").addEventListener("click", (e) => { if (e.target === $("escolha")) fecharEscolha(); });
$("escolha-compartilhar").addEventListener("click", (e) => usarEscolha("compartilhar", e.currentTarget));
$("escolha-baixar").addEventListener("click", (e) => usarEscolha("baixar", e.currentTarget));
$("escolha-opcoes").addEventListener("keydown", (e) => {
  const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!passo) return;
  e.preventDefault();
  const i = ESTILOS_FINAL.findIndex((x) => x.chave === escolha.estilo);
  marcarEscolha(ESTILOS_FINAL[(i + passo + ESTILOS_FINAL.length) % ESTILOS_FINAL.length].chave, true);
});
$("botao-compartilhar").addEventListener("click", (e) => acaoImagem(e, "compartilhar"));
$("botao-baixar").addEventListener("click", (e) => acaoImagem(e, "baixar"));

let redimensionar = null;
window.addEventListener("resize", () => {
  clearTimeout(redimensionar);
  redimensionar = setTimeout(() => { if (!$("tela-stories").hidden) desenharTela(); }, 200);
});

function desenharMotivosFixos() {
  const inicio = $("inicio-motivo");
  if (!$("tela-inicio").hidden && inicio.clientWidth) {
    inicio.replaceChildren(Graficos.svgDoMotivo("pista", inicio.clientWidth, inicio.clientHeight));
  }
  const pista = $("coleta-pista");
  if (!$("tela-coleta").hidden && pista.clientWidth) {
    const svg = Graficos.svgDoMotivo("pista", pista.clientWidth, pista.clientHeight);
    const tracos = svg.querySelectorAll(".traco");
    tracos[tracos.length - 1].classList.add("progresso");
    pista.replaceChildren(svg);
    atualizarProgresso(Number(pista.getAttribute("aria-valuenow")) / 100);
  }
}

(function iniciar() {
  const params = new URLSearchParams(location.search);
  if (params.has("exemplo")) {
    document.fonts.ready.then(() => iniciarStories(window.RESULTADO_EXEMPLO));
    return;
  }
  prepararTurnstile();
  const g = lerGuardado();
  if (g) {
    try {
      const { id, link } = JSON.parse(g);
      return abrirEspera(id, link);
    } catch (_) { guardar(null); }
  }
  mostrar("tela-inicio");
})();
