# Campo v2 · manobrista e motorista

Página para o celular: `https://julio-damasio.github.io/campo-torre/`

**Manobrista** (digita o nome, sem senha): vê todos os CDs de hoje, toca na linha da rota e registra **Encosta** (foto da doca), **Foto do lacre** (saída do CD) e **Confirmar volta** (só liga depois que o motorista fotografa o último lacre).
**Motorista** (só a placa, sem senha): vê a própria viagem e fotografa o lacre a cada saída de loja (o da próxima) e o último lacre da volta.
Ninguém digita número de viagem: a lista do dia vem da Torre. A foto sai com horário e local escritos nela, e o botão **Compartilhar foto** manda a mesma foto para o WhatsApp (no iPhone e no Android o aparelho abre a lista de aplicativos; se não abrir, segure na foto para copiar ou salvar).

O horário vale o do servidor do Google (a página corrige o relógio do celular; o script guarda a diferença em `desvio_s`).

## De onde vem a lista do dia
A Torre grava a aba **Viagens do dia** na planilha "Torre C&A · Respostas do campo" (colunas em `campo_api.gs`, `COLUNAS_VIAGENS`). O script só aceita registro de viagem que está nessa aba **para hoje**. Sem a aba preenchida, a lista fica vazia e o motorista não entra.

## Registros (aba Respostas)
As 12 colunas de sempre não mudam. Entram no fim: `papel, tipo, loja, ordem`. Tipos: `Encosta`, `Lacre CD` (aparece como "Liberação" em `momento`), `Lacre loja`, `Ultimo lacre`, `Volta`. Repetir o mesmo registro (mesma viagem, tipo e loja) não grava de novo.

## Ligar a v2 (só o dono do produto)
1. Apps Script "App C&A": cole o `campo_api.gs` novo, execute `prepararV2`, implante **nova versão** (o `/exec` continua o mesmo).
2. Compartilhe a planilha do campo como **Editor** com a conta `bi-ca-publicador` (a Torre grava a lista) e como Leitor com a `bi-ca-leitura`.
3. **Ensaio**: em Propriedades do script, crie `ENSAIO_IDS` com os números das viagens de teste (separados por vírgula). Essas viagens gravam na aba **Ensaio** (a Torre não lê), com faixa "ENSAIO" na tela. Apague a propriedade para encerrar.
4. Enquanto `config.js` tiver `API_URL` vazio a página roda em modo teste, com dados fictícios, e não envia nada.

## Roteiro de aceite (ensaio, 5 passos)
1. Manobrista entra e vê a rota de ensaio. 2. Encosta com foto. 3. Foto do lacre da saída. 4. Motorista entra pela placa e fotografa o lacre de cada loja e o último. 5. Manobrista confirma a volta. Conferir as linhas na aba Ensaio.

## Segurança e riscos aceitos
- Manobrista entra só com o nome (decisão de 30/12, por enquanto). Risco: quem tiver o link entra e registra em nome de qualquer pessoa.
- Motorista: **só a placa** (decisão do dono do produto, 29/12). Quem souber uma placa de hoje consegue registrar no lugar dele; proteção = bloqueio do celular. Limite: 5 tentativas por placa e 100 no total a cada 15 minutos.
- Manobrista vê todos os CDs por enquanto (separar por CD fica como pendência de segurança).
- Foto em pasta privada do Drive de quem publicou o script. Sem nome de pessoa: o manobrista é o código de usuário e o motorista é a placa.

## Testes (no computador, sem tocar no Google)
`node --test testes/api.test.js` roda o `campo_api.gs` num Apps Script de mentira. `node testes/tela.test.js` abre a página de verdade (precisa do Playwright) e percorre os dois caminhos, em claro e escuro, com a internet caindo no meio.
