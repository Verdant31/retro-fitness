// Checagem de layout com dados extremos. Para rodar: copie esta pasta para dentro
// de frontend/ (com _ na frente dos nomes), abra o site com ?exemplo=1 e carregue
// este arquivo pelo console. Não publicar junto com o site.
(() => {
  const base = () => JSON.parse(JSON.stringify(window.RESULTADO_EXEMPLO));

  function extremos(perfis, titulos) {
    const P = { exemplo: base(), ...perfis };

    const alto = base();
    Object.assign(alto.passos, { total: 12345678, km: 9876.5, media_dia: 33822, dias_na_meta: 365, maior_sequencia_meta: 365,
      dia_recorde: { data: "2026-12-31", passos: 88888 }, por_mes: [999999, 1088888, 1000000, 977777, 1000000, 1050000, 1100000, 1000000, 999999, 1000000, 1000000, 1129014] });
    Object.assign(alto.treinos, { quantidade: 1234, horas: 1888, minutos: 113280,
      por_modalidade: { "Corrida em trilha": 400, "Musculação": 333, "Bike indoor": 222, "Caminhada": 150, "Natação": 129 },
      favorita: "Corrida em trilha", maior_sequencia_semanas: 52, hora_favorita: 23,
      por_mes: [120, 99, 101, 100, 98, 97, 110, 105, 99, 101, 100, 104],
      km_por_grupo: { trilha: 12345.6 }, mais_longo: { modalidade: "Corrida em trilha", min: 299, data: "2026-12-31" },
      mes_mais_treinos: { mes: "dezembro", treinos: 120 } });
    Object.assign(alto.coracao, { repouso_media: 102, repouso_variacao: 14 });
    Object.assign(alto.sono, { media_min: 719, melhor_noite: { data: "2026-12-31", min: 1199 }, hora_dormir: "03:59" });
    Object.assign(alto.atividade, { kcal_ativas: 1234567, minutos_ativos: 99999 });
    Object.assign(alto.curiosidades, { maratonas: 234.1, brigadeiros: 12346, filmes_de_2h: 944 });
    alto.persona = { chave: "trilha", traco: "cedo", nome: "Trilha do Nascer do Sol",
      frase: "O segundo semestre teve muito mais treinos que o primeiro, com folga.",
      selos: ["Coração em repouso 14 bpm mais calmo", "12.346 km de trilha", "Meta de passos em 365 dias"],
      combina: ["Pé na Estrada", "Lenda do Asfalto"] };
    P.alto = alto;

    const minimo = base();
    minimo.treinos = { mostrar: false, quantidade: 0 };
    minimo.sono = { mostrar: false, modo: "nenhum", noites: 0 };
    minimo.coracao = { mostrar: false, dias: 0 };
    minimo.atividade = { dias: 0 };
    Object.assign(minimo.passos, { total: 31000, media_dia: 940, km: 23.1, dias_na_meta: 0, maior_sequencia_meta: 0 });
    minimo.curiosidades.maratonas = 0.5;
    minimo.persona = { chave: "comeco", traco: null, nome: "Primeiro Capítulo", frase: "Todo atleta começou por algum lugar. O seu foi este ano.", selos: [], combina: ["Passo Firme", "Pé na Estrada"] };
    P.minimo = minimo;

    const nada = JSON.parse(JSON.stringify(minimo));
    nada.passos = { mostrar: false, dias: 3 };
    P.nada = nada;

    const uma = base();
    Object.assign(uma.treinos, { quantidade: 6, horas: 5, por_modalidade: { "Musculação": 6 }, favorita: "Musculação",
      km_por_grupo: {}, maior_sequencia_semanas: 1, por_mes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6], hora_favorita: 0,
      mes_mais_treinos: { mes: "dezembro", treinos: 6 } });
    uma.sono = { mostrar: true, modo: "pouco", noites: 7, melhor_noite: { data: "2026-11-30", min: 95 } };
    uma.coracao.repouso_variacao = 0;
    uma.persona = { chave: "forca", traco: null, nome: "Rato de Academia", frase: "A academia já devia cobrar aluguel de você.", selos: ["Meta de passos em 187 dias"], combina: ["Motor Híbrido", "Canivete Suíço"] };
    P.uma = uma;

    // Um perfil por título, para a tela do perfil e o resumo.
    titulos.forEach((t, i) => {
      const d = base();
      d.persona = { ...t, traco: null, selos: ["Coração em repouso 14 bpm mais calmo", "12.346 km pedalados", "Meta de passos em 365 dias"], combina: [] };
      P[`titulo_${i}`] = d;
    });
    return P;
  }

  // Problemas de uma tela já desenhada.
  function problemas() {
    const achados = [];
    const W = innerWidth, H = innerHeight;
    const slide = document.getElementById("slide");
    const conteudo = slide.querySelector(".slide-conteudo");
    const faixa = slide.querySelector(".slide-motivo");
    const acoes = document.getElementById("stories-acoes");
    const nome = (el) => (el.className || el.tagName) + ` "${(el.textContent || "").trim().slice(0, 24)}"`;
    const folhas = [...conteudo.querySelectorAll("p, li, dd, dt, button, .marcas-figura, .placar, .ranking .nome")];
    for (const el of folhas) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.left < -1 || r.right > W + 1) achados.push(`sai pela lateral: ${nome(el)} (${Math.round(r.left)}..${Math.round(r.right)})`);
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) achados.push(`texto vaza da caixa: ${nome(el)} (${el.scrollWidth} > ${el.clientWidth})`);
      if (!acoes.hidden) {
        const a = acoes.getBoundingClientRect();
        if (r.bottom > a.top - 4 && r.top < a.bottom) achados.push(`por baixo dos botões: ${nome(el)}`);
      }
      if (r.bottom > H + 1) achados.push(`passa do fim da tela: ${nome(el)}`);
      const f = faixa.getBoundingClientRect();
      if (f.height > 0 && r.top < f.bottom - 2 && r.bottom > f.top) achados.push(`em cima do desenho: ${nome(el)}`);
      const barras = document.querySelector(".stories-barras").getBoundingClientRect();
      if (r.top < barras.bottom) achados.push(`em cima da barra de progresso: ${nome(el)}`);
    }
    // Grade do resumo: valores que não cabem no cartão.
    for (const dd of conteudo.querySelectorAll(".resumo-grade dd")) {
      if (dd.scrollWidth > dd.parentElement.clientWidth) achados.push(`valor maior que o cartão: ${nome(dd)}`);
    }
    return achados;
  }

  // Termina as animações de entrada (as infinitas ficam).
  function assentar() {
    for (const a of document.getAnimations()) {
      const it = a.effect && a.effect.getTiming().iterations;
      // A barra de progresso fica: terminá-la avançaria para a próxima tela.
      if (it !== Infinity && a.animationName !== "encher") { try { a.finish(); } catch (e) {} }
    }
  }

  async function rodar(P, filtro) {
    const saida = [];
    for (const [nomePerfil, dados] of Object.entries(P)) {
      if (filtro && !filtro(nomePerfil)) continue;
      iniciarStories(dados);
      for (let i = 0; i < telas.length; i++) {
        const t = telas[i];
        if (nomePerfil.startsWith("titulo_") && !["persona", "resumo"].includes(t.tipo)) continue;
        const estados = t.tipo === "quiz" ? [false, true] : [null];
        for (const respondida of estados) {
          if (respondida != null) { t.respondida = respondida; t.acertou = false; }
          irPara(i); pausar(true);
          await new Promise((r) => setTimeout(r, 80));
          assentar();
          // O número sobe com requestAnimationFrame; com a aba em segundo plano ele
          // não anda, então o valor final é posto direto, como ficaria no fim.
          const g = document.querySelector("#slide .slide-grande");
          if (g && t.numero != null) g.textContent = fmt.format(t.numero);
          await new Promise((r) => setTimeout(r, 30));
          const rotulo = respondida == null ? "" : respondida ? " (respondido)" : " (pergunta)";
          for (const p of problemas()) saida.push(`${nomePerfil} #${i} ${t.tipo}/${t.cor}${rotulo}: ${p}`);
        }
      }
    }
    return saida;
  }

  window.TesteLayout = { extremos, problemas, rodar, assentar };
})();
