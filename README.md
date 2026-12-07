<p align="center"><img src="docs/icone.svg" width="64" height="64" alt="Ícone da Retrospectiva Fit"></p>
<h1 align="center">Retrospectiva Fit</h1>
<p align="center">O seu ano de passos, treinos, sono e coração em telas para os Stories.</p>
<p align="center"><strong>Mi Fitness</strong> · <strong>Saúde do iPhone</strong> · Nada guardado</p>

<p align="center"><img src="docs/telas/inicio.png" width="180" alt="Tela inicial com o ano em destaque e os dois apps compatíveis"> <img src="docs/telas/passos.png" width="180" alt="Tela de passos com o total do ano em número grande"> <img src="docs/telas/perfil.png" width="180" alt="Tela do perfil do ano com escudo, título e selos"></p>

A Retrospectiva Fit transforma o ano de atividade física em uma sequência de telas no estilo dos Stories: total de passos, mês mais ativo, treinos por modalidade, noites de sono, pulso em repouso e um perfil do ano montado a partir do que a pessoa mais fez. Cada tela vira uma imagem 1080x1920 pronta para postar.

No ar em [retrospectiva-fit.squareweb.app](https://retrospectiva-fit.squareweb.app). Projeto independente, sem ligação com a Xiaomi ou a Apple.

## Usar

Abra o site no celular e escolha de onde vêm os dados.

**Mi Fitness:** toque em **Entrar com a conta Xiaomi**, aprove o acesso na página da Xiaomi que abre em outra aba e volte. A coleta do ano leva cerca de um minuto.

**Saúde do iPhone:** no app Saúde, toque na foto do perfil, em **Exportar Todos os Dados de Saúde**, e escolha o arquivo `exportar.zip` no site. O arquivo é lido no próprio aparelho.

Toque à direita para avançar e à esquerda para voltar; segure para pausar. Para ver as telas sem entrar em nenhuma conta, abra o site com `?exemplo=1`.

<details>
<summary>Imagem para os Stories</summary>

<p align="center"><img src="docs/telas/imagem-cartoes.jpg" width="180" alt="Imagem no estilo Cartões"> <img src="docs/telas/imagem-cartaz.jpg" width="180" alt="Imagem no estilo Cartaz"> <img src="docs/telas/imagem-recibo.jpg" width="180" alt="Imagem no estilo Recibo"></p>

Qualquer tela pode ser baixada ou compartilhada como imagem; na última, a pessoa escolhe entre **Cartões**, **Cartaz** e **Recibo**. A imagem é desenhada no navegador e compartilhada direto quando o celular permite; senão, é baixada. O texto fica fora das faixas que o Instagram cobre em cima e embaixo.

</details>

## Rodar localmente

Requer Python 3.14. Na pasta `backend`:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python -m app.servidor
```

O site abre em `http://127.0.0.1:8000`. Use sempre `app.servidor` em vez de chamar o uvicorn direto: ele desliga o log de acesso e deixa os logs de rede em `WARNING`.

Os testes rodam sem falar com a Xiaomi: `.\.venv\Scripts\python -m pytest`. Em `ferramentas` ficam um gerador de exportação falsa do app Saúde e a checagem de layout com perfis extremos.

<details>
<summary>Variáveis de ambiente</summary>

| Variável | Para quê |
|---|---|
| `HOST`, `PORT` | Endereço e porta. Padrão `127.0.0.1:8000`. |
| `CABECALHO_IP` | Cabeçalho com o IP de quem acessa, quando há um proxy na frente (`CF-Connecting-IP` na Cloudflare). Só use se o servidor for alcançável apenas pelo proxy. |
| `FORCAR_HTTPS` | `1` recusa pedidos que chegaram por http. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | Liga a verificação anti-robô da Cloudflare no login e no envio do iPhone. |
| `REGISTRO` | Arquivo onde cada tentativa vira uma linha com horário e resultado. |

</details>

## Publicar

O `squarecloud.app` na raiz aponta para `iniciar.py`, que ajusta as variáveis para a [Square Cloud](https://squarecloud.app) (porta 80 e IP vindo da Cloudflare) e sobe o servidor. A chave secreta do Turnstile fica só no painel da hospedagem.

## Dados e privacidade

O login na Xiaomi devolve o `passToken`, que dá acesso à conta inteira. O servidor troca essa chave por um token que só vale para o serviço de saúde e a descarta na hora, sem renovação. Os dados do ano viram os números das telas, são entregues uma única vez e somem da memória; nada vai para banco, disco ou log.

No caminho do iPhone, só os totais de cada dia saem do aparelho. O arquivo exportado nunca é enviado.

O registro de tentativas guarda apenas horário, caminho, etapa e resultado, sem IP, conta ou dado de saúde. O servidor limita pedidos por IP e no total, só atende a própria página e envia cabeçalhos de segurança (CSP, HSTS e afins). `backend/tests/test_vazamento.py` roda o fluxo inteiro com respostas falsas da Xiaomi e falha se algum token aparecer em resposta, log ou erro.

## Créditos

O login e a leitura dos dados usam uma cópia revisada do [mifit](https://github.com/Jenwein/mifit), sob licença MIT, em `backend/vendor`; o que foi mudado está em `backend/vendor/LEIA-ME.md`. Os nomes das modalidades seguem a tabela do [Gadgetbridge](https://codeberg.org/Freeyourgadget/Gadgetbridge).
