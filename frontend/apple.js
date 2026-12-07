"use strict";

// Lê o arquivo que o app Saúde do iPhone exporta (exportar.zip, ou o export.xml
// de dentro dele) aqui mesmo no navegador. O arquivo não sai do aparelho: daqui
// só saem os totais de cada dia do ano, que o servidor transforma nas telas.
// O arquivo pode ter vários GB, então nada é lido inteiro na memória: o zip é
// aberto pelo índice do final, a parte do XML é descomprimida aos pedaços e cada
// pedaço é varrido atrás das poucas marcações que interessam.

(function () {
  const TIPOS = {
    HKQuantityTypeIdentifierStepCount: "passos",
    HKQuantityTypeIdentifierDistanceWalkingRunning: "distancia",
    HKQuantityTypeIdentifierRestingHeartRate: "repouso",
    HKQuantityTypeIdentifierHeartRate: "fc",
    HKQuantityTypeIdentifierActiveEnergyBurned: "kcal",
    HKQuantityTypeIdentifierAppleExerciseTime: "exercicio",
    HKCategoryTypeIdentifierSleepAnalysis: "sono",
  };
  const DORMINDO = {
    HKCategoryValueSleepAnalysisAsleep: "dormindo",
    HKCategoryValueSleepAnalysisAsleepUnspecified: "dormindo",
    HKCategoryValueSleepAnalysisAsleepCore: "fase",
    HKCategoryValueSleepAnalysisAsleepREM: "fase",
    HKCategoryValueSleepAnalysisAsleepDeep: "profundo",
  };
  const EMENDA_SONO_S = 60 * 60;
  const MAX_SOBRA = 16 << 20;
  // Uma exportação real encolhe uns 20 vezes no zip. Muito mais que isso é uma
  // "bomba de zip": pouco arquivo que vira gigabytes ao descompactar.
  const MAX_RAZAO_ZIP = 200;

  class ErroArquivo extends Error {
    constructor(codigo) { super(codigo); this.codigo = codigo; }
  }


  async function bytes(arquivo, inicio, fim) {
    return new DataView(await arquivo.slice(inicio, fim).arrayBuffer());
  }

  const u64 = (v, p) => Number(v.getBigUint64(p, true));

  async function entradasDoZip(arquivo) {
    const tam = arquivo.size;
    const lido = Math.min(tam, 22 + 65535 + 20);
    const fim = await bytes(arquivo, tam - lido, tam);
    let p = -1;
    for (let i = lido - 22; i >= 0; i--) {
      if (fim.getUint32(i, true) === 0x06054b50) { p = i; break; }
    }
    if (p < 0) throw new ErroArquivo("nao_e_zip");
    let total = fim.getUint16(p + 10, true);
    let cdTam = fim.getUint32(p + 12, true);
    let cdIni = fim.getUint32(p + 16, true);
    if (total === 0xffff || cdTam === 0xffffffff || cdIni === 0xffffffff) {
      // Zip com mais de 4 GB: os números de verdade ficam no registro ZIP64.
      const loc = p - 20;
      if (loc < 0 || fim.getUint32(loc, true) !== 0x07064b50) throw new ErroArquivo("zip_estranho");
      const ini64 = u64(fim, loc + 8);
      const z = await bytes(arquivo, ini64, ini64 + 56);
      if (z.getUint32(0, true) !== 0x06064b50) throw new ErroArquivo("zip_estranho");
      total = u64(z, 32);
      cdTam = u64(z, 40);
      cdIni = u64(z, 48);
    }
    const cd = await bytes(arquivo, cdIni, cdIni + cdTam);
    const nomes = new TextDecoder();
    const entradas = [];
    let q = 0;
    for (let n = 0; n < total && q + 46 <= cd.byteLength; n++) {
      if (cd.getUint32(q, true) !== 0x02014b50) break;
      const metodo = cd.getUint16(q + 10, true);
      let comprimido = cd.getUint32(q + 20, true);
      let original = cd.getUint32(q + 24, true);
      const nLen = cd.getUint16(q + 28, true);
      const xLen = cd.getUint16(q + 30, true);
      const cLen = cd.getUint16(q + 32, true);
      let local = cd.getUint32(q + 42, true);
      const nome = nomes.decode(new Uint8Array(cd.buffer, q + 46, nLen));
      for (let x = q + 46 + nLen, xFim = x + xLen; x + 4 <= xFim;) {
        const id = cd.getUint16(x, true);
        const sz = cd.getUint16(x + 2, true);
        if (id === 0x0001) {
          let y = x + 4;
          if (original === 0xffffffff) { original = u64(cd, y); y += 8; }
          if (comprimido === 0xffffffff) { comprimido = u64(cd, y); y += 8; }
          if (local === 0xffffffff) { local = u64(cd, y); y += 8; }
        }
        x += 4 + sz;
      }
      entradas.push({ nome, metodo, comprimido, original, local });
      q += 46 + nLen + xLen + cLen;
    }
    return entradas;
  }

  // O XML principal: o maior .xml que não é o export_cda (registros clínicos).
  function escolherXml(entradas) {
    const xmls = entradas.filter((e) => {
      const nome = e.nome.toLowerCase();
      return nome.endsWith(".xml") && !nome.includes("cda") && !nome.includes("__macosx");
    });
    if (!xmls.length) throw new ErroArquivo("sem_xml");
    return xmls.reduce((a, b) => (b.original > a.original ? b : a));
  }

  function contador(aoLer) {
    let lidos = 0;
    return new TransformStream({
      transform(pedaco, controle) {
        lidos += pedaco.byteLength;
        aoLer(lidos);
        controle.enqueue(pedaco);
      },
    });
  }

  function limiteDescompactado(maximo) {
    let saida = 0;
    return new TransformStream({
      transform(pedaco, controle) {
        saida += pedaco.byteLength;
        if (saida > maximo) throw new ErroArquivo("zip_estranho");
        controle.enqueue(pedaco);
      },
    });
  }

  async function fluxoDoArquivo(arquivo, aoLer) {
    const ehXml = /\.xml$/i.test(arquivo.name) || arquivo.type === "text/xml";
    if (ehXml) return { fluxo: arquivo.stream().pipeThrough(contador(aoLer)), total: arquivo.size };
    const entrada = escolherXml(await entradasDoZip(arquivo));
    const h = await bytes(arquivo, entrada.local, entrada.local + 30);
    if (h.getUint32(0, true) !== 0x04034b50) throw new ErroArquivo("zip_estranho");
    const inicio = entrada.local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let fluxo = arquivo.slice(inicio, inicio + entrada.comprimido).stream().pipeThrough(contador(aoLer));
    if (entrada.metodo === 8) {
      if (typeof DecompressionStream === "undefined") throw new ErroArquivo("navegador_antigo");
      fluxo = fluxo.pipeThrough(new DecompressionStream("deflate-raw"))
        .pipeThrough(limiteDescompactado(entrada.comprimido * MAX_RAZAO_ZIP + (64 << 20)));
    } else if (entrada.metodo !== 0) {
      throw new ErroArquivo("zip_estranho");
    }
    return { fluxo, total: entrada.comprimido };
  }


  function quando(s) {
    const sinal = s[20] === "-" ? -1 : 1;
    const fuso = sinal * (Number(s.slice(21, 23)) * 3600 + Number(s.slice(23, 25)) * 60);
    const utc = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10),
      +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19)) / 1000;
    return { epoch: utc - fuso, fuso, dia: s.slice(0, 10) };
  }

  function atributos(tag) {
    const o = {};
    const re = /([A-Za-z]+)="([^"]*)"/g;
    let m;
    while ((m = re.exec(tag))) o[m[1]] = m[2];
    return o;
  }

  const METROS = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144, cm: 0.01 };
  const KCAL = { kcal: 1, Cal: 1, cal: 0.001, kJ: 1 / 4.184, J: 1 / 4184 };
  const SEGUNDOS = { s: 1, min: 60, hr: 3600, h: 3600 };


  function novoAcumulador(ano) {
    return {
      ano: String(ano),
      anoAntes: String(ano - 1), // a noite de 31/12 termina no ano novo
      passos: new Map(), // dia -> fonte -> passos
      distancia: new Map(), // dia -> fonte -> metros
      kcal: new Map(), // dia -> fonte -> kcal
      exercicio: new Map(), // dia -> fonte -> minutos
      repouso: new Map(), // dia -> [soma, n]
      fcMax: new Map(), // dia -> bpm
      sono: new Map(), // fonte -> [{ini, fim, fuso, dia, tipo}]
      treinos: [],
    };
  }

  function somar(mapa, dia, fonte, valor) {
    let d = mapa.get(dia);
    if (!d) mapa.set(dia, (d = new Map()));
    d.set(fonte, (d.get(fonte) || 0) + valor);
  }

  function registro(acc, tipo, a) {
    const ini = a.startDate;
    if (!ini) return;
    if (tipo === "sono") {
      const fase = DORMINDO[a.value];
      if (!fase || !a.endDate) return;
      if (ini.slice(0, 4) !== acc.ano && a.endDate.slice(0, 4) !== acc.ano) return;
      const i = quando(ini), f = quando(a.endDate);
      if (f.epoch <= i.epoch) return;
      let lista = acc.sono.get(a.sourceName);
      if (!lista) acc.sono.set(a.sourceName, (lista = []));
      lista.push({ ini: i.epoch, fim: f.epoch, fuso: i.fuso, dia: f.dia, fase });
      return;
    }
    if (ini.slice(0, 4) !== acc.ano) return;
    const valor = Number(a.value);
    if (!Number.isFinite(valor) || valor < 0) return;
    const dia = ini.slice(0, 10);
    const fonte = a.sourceName || "?";
    if (tipo === "passos") somar(acc.passos, dia, fonte, valor);
    else if (tipo === "distancia") somar(acc.distancia, dia, fonte, valor * (METROS[a.unit] || 0));
    else if (tipo === "kcal") somar(acc.kcal, dia, fonte, valor * (KCAL[a.unit] || 0));
    else if (tipo === "exercicio") somar(acc.exercicio, dia, fonte, valor * (SEGUNDOS[a.unit] || 60) / 60);
    else if (tipo === "repouso") {
      const r = acc.repouso.get(dia) || [0, 0];
      r[0] += valor; r[1] += 1;
      acc.repouso.set(dia, r);
    } else if (tipo === "fc") {
      if (valor > (acc.fcMax.get(dia) || 0)) acc.fcMax.set(dia, valor);
    }
  }

  function treino(acc, bloco) {
    const fimTag = bloco.indexOf(">");
    const a = atributos(bloco.slice(0, fimTag));
    if (!a.startDate || a.startDate.slice(0, 4) !== acc.ano) return;
    const i = quando(a.startDate);
    let duracao = Number(a.duration) * (SEGUNDOS[a.durationUnit] || 60);
    if (!(duracao > 0) && a.endDate) duracao = quando(a.endDate).epoch - i.epoch;
    let metros = Number(a.totalDistance) * (METROS[a.totalDistanceUnit] || 0) || 0;
    let kcal = Number(a.totalEnergyBurned) * (KCAL[a.totalEnergyBurnedUnit] || 0) || 0;
    // A partir do iOS 16 os totais vêm em <WorkoutStatistics> dentro do treino.
    const re = /<WorkoutStatistics [^>]*>/g;
    let m;
    while ((m = re.exec(bloco))) {
      const s = atributos(m[0]);
      const soma = Number(s.sum);
      if (!Number.isFinite(soma)) continue;
      if (!metros && /Distance/.test(s.type)) metros = soma * (METROS[s.unit] || 0);
      if (!kcal && s.type === "HKQuantityTypeIdentifierActiveEnergyBurned") kcal = soma * (KCAL[s.unit] || 0);
    }
    acc.treinos.push([
      String(a.workoutActivityType || "").replace("HKWorkoutActivityType", "").slice(0, 40),
      i.epoch,
      i.fuso,
      Math.round(duracao) || 0,
      Math.round(metros),
      Math.round(kcal),
      /key="HKIndoorWorkout" value="1"/.test(bloco),
    ]);
  }

  const MARCA = /<(Record|Workout) /g;
  function varrer(acc, texto) {
    MARCA.lastIndex = 0;
    let feito = 0;
    let m;
    while ((m = MARCA.exec(texto))) {
      const ini = m.index;
      if (m[1] === "Record") {
        const aspas = texto.indexOf('"', ini + 14);
        if (aspas < 0) return ini;
        const tipo = TIPOS[texto.slice(ini + 14, aspas)];
        if (!tipo) { feito = aspas; continue; }
        // O app Saúde escapa "<" e ">" dentro dos valores, então o primeiro ">" fecha a marcação.
        const fim = texto.indexOf(">", aspas);
        if (fim < 0) return ini;
        const sd = texto.indexOf('startDate="', aspas);
        const anoReg = sd > 0 && sd < fim ? texto.slice(sd + 11, sd + 15) : "";
        if (anoReg === acc.ano || (tipo === "sono" && anoReg === acc.anoAntes)) {
          registro(acc, tipo, atributos(texto.slice(ini, fim)));
        }
        feito = fim;
        MARCA.lastIndex = fim;
      } else {
        const fimTag = texto.indexOf(">", ini);
        if (fimTag < 0) return ini;
        let fim;
        if (texto[fimTag - 1] === "/") fim = fimTag + 1;
        else {
          const fecha = texto.indexOf("</Workout>", fimTag);
          if (fecha < 0) return ini;
          fim = fecha + 10;
        }
        treino(acc, texto.slice(ini, fim));
        feito = fim;
        MARCA.lastIndex = fim;
      }
    }
    return Math.max(feito, texto.length - 16);
  }


  // Com iPhone e relógio, o mesmo passo aparece nas duas fontes. Fica a fonte que
  // contou mais naquele dia, como faz a soma do próprio app na maioria dos dias.
  function melhorFonte(fontes) {
    let melhor = null, valor = 0;
    for (const [f, v] of fontes) if (v > valor) { melhor = f; valor = v; }
    return [melhor, valor];
  }

  function uniao(intervalos) {
    const ord = intervalos.slice().sort((a, b) => a.ini - b.ini);
    if (!ord.length) return 0;
    let total = 0, ini = ord[0].ini, fim = ord[0].fim;
    for (const x of ord) {
      if (x.ini > fim) { total += fim - ini; ini = x.ini; fim = x.fim; }
      else fim = Math.max(fim, x.fim);
    }
    return total + (fim - ini);
  }

  function noites(acc) {
    const porDia = new Map(); // dia -> melhor fonte {min, profundo, sessoes}
    for (const lista of acc.sono.values()) {
      lista.sort((a, b) => a.ini - b.ini);
      const sessoes = [];
      for (const x of lista) {
        const s = sessoes[sessoes.length - 1];
        if (s && x.ini - s.fim <= EMENDA_SONO_S) {
          s.partes.push(x);
          s.fim = Math.max(s.fim, x.fim);
          s.dia = x.fim >= s.fim ? x.dia : s.dia;
        } else {
          sessoes.push({ ini: x.ini, fim: x.fim, fuso: x.fuso, dia: x.dia, partes: [x] });
        }
      }
      const daFonte = new Map();
      for (const s of sessoes) {
        if (s.dia.slice(0, 4) !== acc.ano) continue;
        const min = Math.round(uniao(s.partes) / 60);
        if (min < 1) continue;
        const temFases = s.partes.some((p) => p.fase !== "dormindo");
        const profundo = Math.round(uniao(s.partes.filter((p) => p.fase === "profundo")) / 60);
        const n = daFonte.get(s.dia) || { min: 0, profundo: null, sessoes: [] };
        n.min += min;
        if (temFases) n.profundo = (n.profundo || 0) + profundo;
        n.sessoes.push([s.ini, min, s.fuso]);
        daFonte.set(s.dia, n);
      }
      for (const [dia, n] of daFonte) {
        const atual = porDia.get(dia);
        if (!atual || n.min > atual.min) porDia.set(dia, n);
      }
    }
    return [...porDia].sort().map(([dia, n]) => [
      dia, Math.min(n.min, 1440), n.profundo === null ? null : Math.min(n.profundo, 1440), n.sessoes.slice(0, 12),
    ]);
  }

  function fechar(acc) {
    const passos = [];
    for (const [dia, fontes] of acc.passos) {
      const [fonte, total] = melhorFonte(fontes);
      if (total < 1) continue;
      const dist = acc.distancia.get(dia);
      const metros = dist ? (dist.get(fonte) || melhorFonte(dist)[1]) : 0;
      passos.push([dia, Math.round(total), Math.round(metros)]);
    }
    const dias = new Set([...acc.repouso.keys(), ...acc.fcMax.keys()]);
    const fc = [...dias].map((dia) => {
      const r = acc.repouso.get(dia);
      return [dia, r ? Math.round(r[0] / r[1]) : null, acc.fcMax.has(dia) ? Math.round(acc.fcMax.get(dia)) : null];
    });
    const diasAtiv = new Set([...acc.kcal.keys(), ...acc.exercicio.keys()]);
    const atividade = [...diasAtiv].map((dia) => [
      dia,
      Math.round(acc.exercicio.has(dia) ? melhorFonte(acc.exercicio.get(dia))[1] : 0),
      Math.round(acc.kcal.has(dia) ? melhorFonte(acc.kcal.get(dia))[1] : 0),
    ]);
    const ordem = (a, b) => (a[0] < b[0] ? -1 : 1);
    return {
      ano: Number(acc.ano),
      passos: passos.sort(ordem),
      sono: noites(acc),
      fc: fc.sort(ordem),
      atividade: atividade.sort(ordem),
      treinos: acc.treinos.sort((a, b) => a[1] - b[1]),
    };
  }


  async function lerExportacao(arquivo, ano, aoAvancar = () => {}) {
    if (typeof TextDecoderStream === "undefined" || !arquivo.stream) throw new ErroArquivo("navegador_antigo");
    const acc = novoAcumulador(ano);
    let total = 1;
    const { fluxo, total: t } = await fluxoDoArquivo(arquivo, (lidos) => aoAvancar(Math.min(0.99, lidos / total)));
    total = t || 1;
    const leitor = fluxo.pipeThrough(new TextDecoderStream()).getReader();
    let texto = "";
    let viuSaude = false;
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        texto += value;
        if (!viuSaude) {
          if (texto.length > 4096 && !texto.includes("<HealthData")) throw new ErroArquivo("nao_e_saude");
          viuSaude = texto.includes("<HealthData");
        }
        if (texto.length < 1 << 20) continue;
        texto = texto.slice(varrer(acc, texto));
        // Um registro de verdade tem poucos KB. Se sobra tanto texto sem fechar
        // nenhuma marcação, não é a exportação do app Saúde (ou foi feito para
        // travar a aba): para antes de acabar com a memória do celular.
        if (texto.length > MAX_SOBRA) throw new ErroArquivo("nao_e_saude");
      }
    } catch (e) {
      if (e instanceof ErroArquivo) throw e;
      throw new ErroArquivo("leitura");
    }
    varrer(acc, texto);
    if (!viuSaude) throw new ErroArquivo("nao_e_saude");
    aoAvancar(1);
    return fechar(acc);
  }

  window.AppleSaude = { lerExportacao, ErroArquivo };
})();
