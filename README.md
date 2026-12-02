# CORTEX AI 1.0 — Versão final (Acabamento)

> Pense melhor. Organize tudo. Construa o futuro.

**Versão 1.0.3 — modo foco imersivo:** no `/assistente` o rosto do Cortex fica grande, à esquerda (até ~82% da altura da tela no computador), e o fundo ocupa a tela inteira (`components/assistant/neural-field.tsx`): atrás, faixas de energia que atravessam a tela de ponta a ponta; na frente, uma rede de neurônios espalhada pela tela e ligada a uma nuvem de neurônios sobre a cabeça (o rosto é marcado com `data-neural-anchor`). Em repouso a rede só respira; quando o Cortex pensa (Server Action, navegação ou resposta da IA) os neurônios disparam em cascata e sinais correm pelas sinapses, e ao falar a rede fica a meio ritmo. Longe do rosto a rede acende mais de leve para não atrapalhar a leitura; no celular há menos neurônios e o topo fica livre. Pausa com a aba escondida (~36 quadros/s) e, com "reduzir movimento", desenha um quadro parado.

**Versão 1.0.2 — modo claro, escuro e do sistema:** uma **lâmpada** fixa na lateral direita da tela (acesa = claro, apagada = escuro, selinho de monitor = automático) abre o menu de tema; a escolha fica guardada neste aparelho (localStorage + cookie `cortex-theme`) e vale já no primeiro desenho, sem piscar (script no `<head>`). Também dá para **pedir ao Cortex, por texto ou voz**: "Cortex, por favor, modo claro", "modo escuro", "tema do sistema", "acende a lâmpada" ou "apaga a luz". Esses pedidos são tratados no próprio aparelho (`lib/theme-command.ts`), funcionam mesmo sem chave de IA e o Cortex só confirma depois de ler de volta o tema realmente aplicado. Quem usa o tema é a cor, não cada tela: o modo claro remapeia as variáveis do Tailwind em `globals.css` (`html.light`). **Erro 404:** página "Não encontrei esta página" com o endereço digitado, atalhos para todas as áreas e botão Voltar (dentro do app mantém o menu lateral); rotas `/api/*` inexistentes devolvem JSON 404; ids malformados em arquivos e CSV viram 404 (antes 500). No modo claro o céu de estrelas fica quase invisível, mas continua desenhado: escondê-lo de vez faz o navegador parar de gerar quadros e a tela atrasa segundos para refletir uma ação. A lâmpada tem fundo sólido e só aparece depois de carregar (assim não diverge do HTML do servidor).

**Movimentos (após a Etapa 6):** céu de estrelas piscando com estrelas cadentes no fundo (`components/fx/starfield.tsx`, leve: estrelas paradas pré-desenhadas, 30 quadros/s, pausa com a aba escondida); explosão de galáxia colorida ao tocar em botões (`components/fx/galaxy-burst.tsx`); gráficos que se desenham ao aparecer, com brilho que passa pelos cartões, números que sobem até o valor e barras de progresso que crescem; e o Cortex respirando em repouso e "pensando" (anéis girando, rede neural acendendo, brilho e varredura mais fortes, status "Pensando...") sempre que há uma ação ou troca de tela em andamento (`lib/cortex-activity.ts`). Quem ativa "reduzir movimento" no celular ou computador vê tudo parado.

**Melhorias pós-acabamento:** páginas de erro e de "não encontrada" amigáveis (nunca mostram a mensagem técnica, só um código curto); **Ajustes → Backup dos seus dados** baixa um JSON com tudo que é seu (finanças, agenda, projetos, notas, conversas, avisos), sem chaves, tokens, IP nem os vetores da busca, no máximo 3 por hora e registrado na auditoria; **`/api/saude`** responde `{"status":"ok"}` (ou 503) para um monitor externo gratuito, como o UptimeRobot, sem expor nada.

**Acabamento:** pronto para publicar. **Segurança**: só os e-mails de `CORTEX_ALLOWED_EMAILS` entram (o painel avisa se estiver vazio); no máximo 3 links de login pendentes por e-mail e 30 no total a cada 45 min; cabeçalhos de proteção (CSP sem scripts de fora, sem abrir em iframe, câmera e microfone só no próprio Cortex, HTTPS forçado na Vercel); dependências de produção sem vulnerabilidades conhecidas; revisão de todas as consultas (toda leitura e alteração confere o dono); módulos do servidor marcados `server-only`; modos de teste (IA, busca, push) desligados em produção. **Ajustes > Status do sistema** mostra o que está ligado (login, Google, cofre, IA, voz, busca, arquivos, push, rotina) e o que falta configurar, sem nunca mostrar os valores das chaves. Guia de publicação passo a passo no documento entregue junto.

**Etapa 9:** **Avisos** em `/notificacoes`, com contador no menu e sino no topo do celular: contas vencendo (com a antecedência escolhida em cada conta), contas atrasadas, faturas, lembretes da agenda na hora certa, tarefas atrasadas, prazos de projeto, metas alcançadas, resumo do dia, revisão de segunda-feira e relatório do mês. Cada aviso é criado uma única vez; tocar abre o lugar certo e marca como lido. **No celular (push)**: Ativar neste aparelho (Android/Chrome; no iPhone, com o Cortex instalado na tela inicial), aviso de teste que só diz "enviado" se o celular aceitou, silêncio noturno (lembretes da agenda tocam mesmo assim), muitos avisos juntos viram um só, celular que cancelou é removido. Preferências por tipo (avisar / celular) e horário do resumo do dia. **Relatórios** em `/relatorios`: Resumo do dia (com "para preparar": notas da Memória ligadas a cada compromisso), Revisão da semana, Finanças do mês (entradas, saídas, resultado, quanto guardou, gasto acumulado dia a dia, categorias, maiores gastos, metas, comparação com o mês anterior) e Projetos do mês. Os números vêm direto do banco; "Análise do Cortex" pede à IA uma leitura desses números (marcada como escrita pela IA). Recalcular, baixar os lançamentos do período em CSV (padrão do Excel brasileiro, protegido contra fórmulas) e imprimir/salvar em PDF sem menus. Automáticos: resumo diário no horário escolhido, revisão toda segunda, finanças e projetos no dia 1º. O Cortex Assistant responde "qual meu resumo do dia?" e "como foi meu mês?". PWA: service worker com página offline (nenhum dado pessoal fica guardado no aparelho).

**Etapa 8:** o Cortex Assistant conversa por texto e por voz, no painel lateral (computador) e no modo foco `/assistente` (celular e computador). Ele **consulta** seus dados reais (saldo e contas do mês, agenda, Memória com fontes [1] [2] que abrem a nota, caixa de entrada) e **propõe** ações: lançar despesa ou receita (também pela **foto do comprovante**), criar evento, criar tarefa num projeto, guardar nota e organizar item da caixa de entrada. **Toda proposta vira um cartão de confirmação**; nada é gravado antes do seu toque em Confirmar, e o cartão só mostra "Gravado" com o registro devolvido pelo banco (Regra de Veracidade). Dois toques ao mesmo tempo gravam uma vez só; propostas vencem em 24 h; cada execução vai para a auditoria como ação do assistente. Transferências, pagamentos e exclusões a IA não faz. Voz: ditado pelo microfone, "Conversar por voz" (ouve, responde falando e volta a ouvir) e leitura em voz alta, com a **boca do rosto acompanhando a fala** (voz natural da OpenAI com volume medido em tempo real, ou a voz do próprio navegador quando não há chave). Conversas ficam guardadas com título automático; fotos enviadas não ficam no banco. Imagens guardadas na Memória passam a ser lidas pela IA para entrar na busca. Sem chave de IA, o Cortex avisa o que falta e nada quebra.

**Etapa 7:** Memória em `/memoria`, o segundo cérebro. **Captura rápida** (na Memória, no Dashboard e na aba Documentos de cada projeto): escreva, cole um link ou toque em **Ditar** e fale; antes de guardar o Cortex mostra o que entendeu ("Vai como Ideia · #carros"). Prefixos `ideia:`, `prompt:`, `resumo:`, `termo:` e `código:` escolhem o tipo; código entre crases vira snippet com a linguagem detectada; `termo: definição` vira glossário. Tudo cai na **caixa de entrada** para organizar depois (tipo e etiquetas sugeridas). Tipos: notas, ideias, links (título e descrição do site, com proteção contra endereços internos), códigos (fonte monoespaçada e botão Copiar), prompts (com `{{variáveis}}`), resumos, glossário, notas de voz e arquivos. **Arquivos**: PDF, TXT, MD, CSV e imagens até 10 MB, conferidos pelo conteúdo e não pelo nome, guardados privados (só o dono abre); o texto do PDF entra na busca. **Ligações** `[[Nome da nota]]` viram links, e cada nota mostra suas conexões (quem ela cita, quem cita ela, etiquetas em comum e, com IA, notas de assunto parecido). **Busca** sem acento e por começo de palavra ("objecao" acha "objeção", "vend" acha "vendas"), `#etiqueta` filtra, e com `OPENAI_API_KEY` também busca por significado. Cada resultado vem numerado [1], [2]… com o trecho que respondeu: são as fontes que a IA vai citar na Etapa 8. Ctrl+K busca na memória de qualquer tela. Lixeira em vez de exclusão definitiva (o arquivo guardado é apagado).

**Etapa 6:** Projetos em `/projetos`: lista com progresso, próxima fase, receitas e custos e **saúde de cada projeto** (prazo vencido ou apertado, tarefas atrasadas ou bloqueadas, projeto parado há 14+ dias, orçamento em 80% ou estourado), filtros por Ativos, Ideias, Concluídos e Arquivados, e "Virar projeto" para ideias. Cada projeto tem abas: Visão geral (próximos passos, agenda do projeto, alertas), Tarefas em quadro (A fazer, Fazendo, Bloqueada, Feita), Roadmap por fases (MVP e Melhorias futuras), Diário (decisões técnicas, bugs resolvidos, aprendizados), Documentos e equipe (links e responsáveis), Finanças (receitas, custos, 6 meses, planejado x realizado, contas e lançamentos ligados) e Ajustes. Tarefas e marcos aparecem na Agenda e no Dashboard com link para o projeto; no celular, Projetos entrou na barra de baixo e Ajustes foi para o topo.

**Etapa 5:** Agenda em `/agenda` com visões de dia, semana (grade de horários), mês e lista; eventos com dia inteiro, local, projeto, contexto pessoal/profissional, prioridade, data importante e até 5 lembretes; repetição diária, dias úteis, semanal (dias escolhidos), mensal e anual, com fim por data ou número de vezes, editando ou excluindo só uma ocorrência ou a série; **linha do tempo cruzada** com contas a pagar, faturas, tarefas, marcos e prazos de projetos, e alertas de conflito de horário, dia cheio com vencimento, vencimentos acima do saldo e contas atrasadas; **Google Agenda nos dois sentidos** (OAuth com PKCE, tokens cifrados AES-256-GCM, sincronização incremental com syncToken, conflito resolvido pela alteração mais recente, lembretes enviados ao Google, sincronização a cada 15 minutos pelo agendamento da Vercel e botão Sincronizar). O Dashboard passa a mostrar as séries expandidas.

**Etapa 4:** módulo financeiro completo em `/financas` (8 abas): lançamentos com filtros, edição, lixeira e **lançamento rápido** por frase ou texto de comprovante (só preenche o formulário; nada é salvo sem conferir); receitas por tipo (salário, comissão, bônus, venda); transferências; centro de custo pessoal/empresarial e vínculo com projeto; **cartões** com fatura do mês certo (dia de fechamento e vencimento), parcelamento até 72x e pagamento total/parcial da fatura; **contas a pagar** com repetição mensal e "Paguei" com confirmação; **importação CSV/OFX** com pré-visualização, categoria sugerida, bloqueio de duplicadas e desfazer; **patrimônio** (contas, investimentos, bens, dívidas e foto mensal); **metas** com aportes e **planejamento** por categoria (planejado x gasto); e o **Radar Financeiro** com gráficos (Recharts): 6 meses de receita/despesa/resultado, para onde foi o dinheiro, o que aumentou (+15% contra a média de 3 meses), maiores despesas, recorrentes/assinaturas com "virar conta mensal", pessoal x empresarial e projeção de caixa de 3 ou 6 meses com a base do cálculo explicada.

**Etapa 3:** Dashboard Central ligado ao banco: saudação no seu fuso, resumo do dia, saldo disponível, receitas e despesas do mês, contas a vencer (7 dias), próximos compromissos, projetos em andamento com progresso real, tarefas prioritárias e alertas críticos. Dados de demonstração marcados como `[DADOS DE DEMONSTRAÇÃO]`, com botão para carregar e para limpar tudo (no dashboard e em Ajustes).

**Etapa 2:** login com Google e/ou link por e-mail (Auth.js v5, sessões no banco), proteção de todas as rotas, layout futurista com menu lateral recolhível e barra inferior no celular, busca rápida `Ctrl + K`, painel Cortex Assistant com o rosto holográfico, modo foco, boas-vindas no celular e Ajustes (perfil, fuso, aparelhos conectados, sair de todos os aparelhos).

**Etapa 1:** a fundação: projeto Next.js configurado, schema completo do banco (módulos A a H), migração inicial com pgvector, camada de acesso que isola os dados de cada usuário e o seed dos 5 espaços iniciais. 

## 1. Pré-requisitos

- Node.js 20 ou superior (`node -v`)
- Um banco PostgreSQL com pgvector: **Supabase** (recomendado) ou **Neon**
- Git

## 2. Criar o banco

**Supabase:** crie o projeto (região São Paulo) → *Project Settings > Database > Connection string* → copie a URI do **Session pooler** (porta 5432). A extensão `vector` é ativada pela própria migração.

**Neon:** crie o projeto → copie a connection string com `sslmode=require`.

## 3. Rodar este projeto

```bash
cd cortex-ai
cp .env.example .env          # cole a DATABASE_URL e gere o AUTH_SECRET (abaixo)
npx auth secret               # grava AUTH_SECRET no .env
# preencha o login: Google (AUTH_GOOGLE_ID/SECRET) e/ou e-mail (AUTH_RESEND_KEY) — veja o .env.example
npm install                   # também gera o Prisma Client
npm run db:deploy             # aplica a migração inicial no banco
npm run db:seed               # prepara categorias e os 5 espaços para usuários existentes
npm run dev                   # http://localhost:3000
```

Em desenvolvimento, para criar novas migrações depois de editar o schema: `npm run db:migrate`.
Para ver os dados: `npm run db:studio`.

## 4. Como este projeto foi criado (para reproduzir do zero)

```bash
npx create-next-app@15 cortex-ai --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm
cd cortex-ai
npm i @prisma/client @prisma/adapter-pg pg next-auth@beta @auth/prisma-adapter ai zod
npm i @fontsource-variable/inter @fontsource-variable/jetbrains-mono
npm i -D prisma@7 tsx dotenv
npx prisma init --datasource-provider postgresql
# substituir prisma/schema.prisma pelo deste projeto e então:
npx prisma migrate dev --name init
```

Entram nas próximas etapas (já previstos no plano):

```bash
npm i recharts                               # Etapa 4 — gráficos financeiros
npm i @ai-sdk/anthropic @ai-sdk/openai @ai-sdk/react  # Etapa 8 — provedores de IA e o chat (React 19.1.10 ou mais novo)
npm i web-push                               # Etapa 9 — notificações push
npm i -D vitest @playwright/test             # Etapa 11 — testes
```

## 5. Validação desta etapa

```bash
npx prisma validate        # schema válido
npm run typecheck          # TypeScript sem erros
npm run lint               # ESLint sem avisos
npm run build              # build de produção
npm test                   # 80 testes (5 de avisos: silêncio noturno, fuso, semana, vencimentos) + 75 (8 do assistente: nomes de contas e cartões, datas, voz, escolha da IA, roteiro) + 67 (14 da memória: tipos, etiquetas, busca, trechos e ligações) + 53 (7 de projetos: endereço, progresso e saúde) + 46 (13 da agenda: repetição, fuso, Google, sobreposição) + os anteriores: dashboard + finanças (valores, parcelas, ciclo de fatura, CSV/OFX, lançamento rápido, categorias, recorrentes, projeção)
npm run test:db            # 87 verificações contra um banco de TESTE (nunca o de produção): 9 base + 10 dashboard + 14 finanças + 14 agenda/Google + 9 projetos + 11 memória + 9 assistente + 11 avisos e relatórios
```

O `test:db` cria usuários de teste e confere: seed dos 5 espaços (idempotente), carimbo automático do dono, bloqueio de leitura/alteração/exclusão entre usuários, impossibilidade de trocar o dono, recusa de valores negativos, deduplicação de importação por `externalId`, auditoria somente inserção, ação do assistente aguardando confirmação e exclusão de conta com anonimização da auditoria.

Finanças (`tests/finance.integration.ts`): saldo calculado, compra parcelada distribuída nas faturas certas, pagamento de fatura, conta mensal que gera a próxima, importação com duplicadas bloqueadas e desfazer, metas, patrimônio e Radar, tudo isolado por usuário.

Agenda (`tests/agenda.integration.ts`): repetição com exceções, edição de uma ocorrência, isolamento entre usuários, linha do tempo cruzada e alertas; e, contra o simulador do Google (`tests/fake-google.ts`): conexão com tokens cifrados, envio, recebimento, edição e exclusão nos dois sentidos, conflito, série sem duplicar, syncToken vencido e renovação do token.

Para testar a conexão com o Google no navegador sem uma conta real: rode `npx tsx tests/fake-google.ts 4100` e preencha no .env as quatro variáveis `GOOGLE_*` de teste (veja o .env.example).

Avisos e relatórios (`tests/notifications.integration.ts`): cada aviso uma vez só; antecedência de cada conta; lembrete na hora exata (13:30 para 14:00, no fuso de São Paulo); resumo do dia ligado à nota da reunião; nada antes do horário escolhido; preferência desligada; ninguém mexe no aviso de outro; push agrupado, celular cancelado removido, silêncio noturno e aviso velho; relatório do mês igual aos lançamentos (cancelados fora); análise da IA usa os números; semana começa na segunda; projeto em risco.

Atualizar um banco que já existe: `npx prisma migrate deploy` aplica `20261202120000_notificacoes`. O agendamento `cortex-avisos` (vercel.json, a cada 15 min) precisa do `CRON_SECRET`. No plano Hobby da Vercel o horário pode variar até 15 min.

Roteiro manual da Etapa 9:
1. Avisos → Ativar neste aparelho (no iPhone: Compartilhar → Adicionar à Tela de Início antes) → Enviar aviso de teste: chega no celular.
2. Cadastre uma conta que vence amanhã e abra Avisos: aparece "vence amanhã". Toque: abre Contas a pagar.
3. Crie um evento daqui a 40 min com lembrete de 30 min: em uns 10 min o celular toca (com o agendamento ativo na Vercel).
4. Relatórios → Finanças do mês → confira os números com a tela de Finanças; baixe o CSV; Imprimir ou salvar PDF.
5. Dashboard → Resumo completo: veja as notas sugeridas para cada compromisso.

Assistente (`tests/assistant.integration.ts`, com um modelo de roteiro sem rede, `CORTEX_AI_PROVIDER=fake`): proposta não grava; confirmar grava uma vez mesmo com dois toques; cancelado e vencido não gravam; outro usuário não confirma; validações de valor, data, projeto e parcelas; evento às 10h de São Paulo gravado como 13h UTC; a IA usa as ferramentas, pergunta quando falta o valor e nunca diz que gravou; a conversa mostra o status verdadeiro dos cartões e não guarda fotos.

Roteiro manual da Etapa 8 (com `ANTHROPIC_API_KEY` no .env):
1. Abra o painel do Cortex (ou toque em Cortex no celular) e escreva "gastei 45,90 de almoço hoje": aparece o cartão. Confira em Finanças que **nada** foi lançado. Toque em Confirmar: agora aparece, e o cartão diz Gravado.
2. "Quanto tenho de saldo?" e "o que tenho na agenda esta semana?": os números são os das telas.
3. "O que eu anotei sobre preço?": a resposta traz [1]; toque para abrir a nota.
4. Câmera → foto de um comprovante → Enviar: o cartão vem com valor e data lidos da foto. Confira antes de confirmar.
5. Modo foco → "Conversar por voz": fale, ouça a resposta e veja a boca acompanhar a voz.

Memória (`tests/memory.integration.ts`): captura com tipo certo, caixa de entrada, busca sem acento e com prefixo, busca por significado com um gerador de vetores de teste, trechos citáveis, ligações e conexões, arquivo recusado pelo conteúdo, isolamento entre usuários e lixeira.

Atualizar um banco que já existe (produção): `npx prisma migrate deploy` aplica a migração `20261201120000_memoria`. Com pgvector (Neon, Supabase) os vetores usam o índice do Postgres; sem ele, o Cortex compara os vetores no servidor.

Roteiro manual da Etapa 7:
1. Memória → escreva "ideia: app que lembra a revisão do carro #carros" → aparece "Vai como Ideia" → Guardar.
2. Toque em Ditar, fale uma frase e Guarde: vira nota de voz. (No celular use Chrome ou Safari.)
3. Caixa de entrada → escolha tipo e etiquetas → Organizar.
4. Nova nota com "Ver [[CAC]]" → o link abre a nota CAC, que mostra quem cita ela.
5. Busque "objecao preco" (sem acento) e "#vendas"; os trechos vêm marcados e numerados.
6. Envie um PDF: o texto entra na busca. Mande para a lixeira: some e o arquivo é apagado.

Roteiro manual da Etapa 6:
1. Projetos → Novo projeto com orçamento e prazo, marcando as fases MVP e Melhorias futuras.
2. Tarefas: crie 3, mova uma para Fazendo e conclua outra; abra uma e marque como Bloqueada.
3. Roadmap: veja o progresso por fase e reordene as fases.
4. Finanças do projeto → Lançar custo do projeto: o formulário já vem com o projeto. Passe do orçamento e veja o alerta.
5. Na lista, o projeto aparece "Em risco" com os motivos. Na Agenda, os prazos levam ao projeto.

Roteiro manual da Etapa 5:
1. Agenda → Novo evento: "Reunião" amanhã 10:00–11:00 → aparece na semana.
2. Novo evento com repetição semanal (seg, qua, sex) → abra a quarta → Excluir "Só esta ocorrência".
3. Cadastre em Finanças uma conta a pagar desta semana: ela aparece na linha "dia todo".
4. Crie dois eventos no mesmo horário: aparece o alerta de conflito.
5. Agenda → Conectar Google Agenda → autorize → eventos de lá aparecem aqui; crie um aqui e confira no app do Google.

Roteiro manual da Etapa 4 (o mesmo que o teste de navegador executa):
1. Finanças → **Contas e categorias**: cadastre uma conta com o saldo de uma data.
2. **Cartões**: cadastre um cartão (fecha dia 5, vence dia 12).
3. **Lançamentos**: escreva "gastei 150 de combustível ontem" → Interpretar → confira valor, data e categoria → Adicionar.
4. Lance uma compra de R$ 3.000 em 3x no cartão: aparecem 3 parcelas em 3 faturas.
5. **Cartões** → Pagar fatura (pede confirmação) → o valor sai do saldo da conta.
6. **Contas a pagar**: cadastre "Aluguel" mensal → Paguei → a próxima aparece para o mês seguinte.
7. **Importar**: envie um CSV → confira a pré-visualização → Confirmar. Envie o mesmo arquivo de novo: é recusado.
8. **Radar**, **Patrimônio** e **Metas**: números batem com o que foi lançado.

## 6. Estrutura de pastas

```
cortex-ai/
├── prisma/
│   ├── schema.prisma                 # todas as entidades (módulos A–H)
│   ├── migrations/20261128000000_init/migration.sql
│   └── seed.ts                       # categorias + 5 espaços iniciais
├── prisma.config.ts                  # configuração da CLI do Prisma
├── src/
│   ├── auth.ts                       # Auth.js: Google, link por e-mail, sessões no banco, 1º login
│   ├── middleware.ts                 # protege todas as rotas (runtime Node.js)
│   ├── app/
│   │   ├── (auth)/entrar/            # login e "confira seu e-mail"
│   │   ├── (app)/                    # layout logado: início, assistente (modo foco), configuracoes
│   │   ├── (app)/projetos/           # Etapa 6: lista, [slug] (abas), [slug]/tarefa/[id] + actions.ts
│   │   ├── (app)/notificacoes/       # Etapa 9: caixa de avisos, celular, preferências
│   │   ├── (app)/relatorios/         # Etapa 9: lista, gerar, [id] (gráficos, análise, CSV, PDF), hoje
│   │   ├── api/notificacoes/         # Etapa 9: contagem (sino) e push (inscrever/desligar)
│   │   ├── api/cron/notificacoes/    # Etapa 9: varredura e envio a cada 15 min (CRON_SECRET)
│   │   ├── offline/                  # página sem conexão (service worker)
│   │   ├── (app)/assistente/         # Etapa 8: modo foco (conversa, lista de conversas) + actions.ts (Confirmar/Cancelar)
│   │   ├── api/assistente/           # Etapa 8: chat (streaming), conversa, voz
│   │   ├── (app)/memoria/            # Etapa 7: busca, caixa de entrada, [id] (nota e conexões), nova + actions.ts
│   │   ├── api/memoria/arquivo/[id]/ # Etapa 7: entrega do arquivo só para o dono
│   │   ├── (app)/agenda/             # Etapa 5: visões, evento/novo, evento/[id], conexoes + actions.ts
│   │   ├── api/integracoes/google/   # conectar e callback do OAuth do Google Agenda
│   │   ├── api/cron/agenda/          # sincronização agendada (CRON_SECRET)
│   │   ├── (app)/financas/           # Etapa 4: lançamentos, contas, cartoes, radar, patrimonio, metas, importar, cadastros + actions.ts
│   │   └── api/auth/[...nextauth]/   # rotas do Auth.js
│   ├── components/
│   │   ├── shell/                    # menu lateral, barra do celular, busca Ctrl+K
│   │   ├── assistant/                # painel Cortex Assistant e avatar
│   │   ├── finance/                  # formulário de lançamento (com entrada rápida), gráficos do Radar, abas
│   │   └── ui/                       # componentes no padrão shadcn/ui
│   ├── lib/projects/                 # endereço do projeto, progresso e sinais de saúde
│   ├── lib/memory/                   # tipo da captura, etiquetas, trechos, [[ligações]], idioma
│   ├── lib/agenda/                   # repetição (RRULE), fuso, conversão para o Google, sobreposição
│   ├── lib/finance/                  # regras puras e testadas: dinheiro, parcelas, fatura, CSV/OFX, categorias, projeção
│   ├── generated/prisma/             # Prisma Client gerado (não versionar)
│   └── server/
│       ├── domain/projects/          # projetos, tarefas, fases, diário, documentos, equipe e finanças do projeto
│       ├── domain/memory/            # notas, captura, busca (texto + significado), vetores, arquivos, prévia de links
│       ├── ai/                       # models (qual IA), tools (o que a IA pode consultar e propor), vision, fake-model (só testes), embeddings
│       ├── domain/notifications/     # varredura, preferências, entrega por push (web-push)
│       ├── domain/reports/           # cálculo dos relatórios e análise da IA
│       ├── domain/assistant/         # actions (propor, confirmar, cancelar) e conversations
│       ├── domain/agenda/            # eventos, linha do tempo cruzada, sincronização com o Google
│       ├── integrations/             # cliente OAuth/Calendar do Google e fluxo de conexão
│       ├── crypto.ts                 # AES-256-GCM para tokens de integrações
│       ├── domain/finance/           # regras com banco: lançamentos, faturas, contas, importação, patrimônio, Radar
│       ├── db.ts                     # cliente Prisma + dbForUser (isolamento por usuário)
│       ├── audit.ts                  # grava a trilha de auditoria
│       ├── sessions.ts               # sessão atual e id público (hash) das sessões
│       └── seed/initial-workspace.ts # provisionamento do espaço de um usuário novo
├── tests/                            # unit/ (vitest) e *.integration.ts (banco de teste)
└── .env.example                      # todas as variáveis, só no servidor
```

## 7. Regras de segurança já embutidas

- Isolamento por usuário: as consultas usam `dbForUser(userId)` (injeta o dono automaticamente) ou filtram explicitamente pelo `userId` da sessão (consultas financeiras agregadas em SQL); referências a contas, cartões, categorias e projetos são conferidas antes de gravar. Os testes de integração tentam ler e alterar dados de outro usuário e precisam falhar.
- Auditoria (`audit_logs`) bloqueada para alteração e exclusão por gatilho no banco.
- Valores monetários em `Decimal(14,2)` e restrições `CHECK` para valores positivos.
- Acesso restrito: `CORTEX_ALLOWED_EMAILS` (e-mails autorizados) e limite de pedidos de link de login.
- Cabeçalhos: Content-Security-Policy, `frame-ancestors 'none'`, COOP, Permissions-Policy e HTTPS forçado na Vercel (`next.config.ts`).
- Nenhuma variável com `NEXT_PUBLIC_`: chaves de IA, OAuth e push ficam só no servidor.
- Finanças: toda Server Action valida a entrada (zod), descobre o usuário pela sessão e confere que conta, cartão, categoria e projeto pertencem a ele; nenhuma ação recebe `userId` do navegador.
- Pagamentos, baixas, exclusões e desfazer importação pedem confirmação na tela; exclusão de lançamento é lógica (lixeira) e tudo gera registro de auditoria.
- Google Agenda: só os escopos `calendar.events` e `calendar.calendarlist.readonly`; OAuth com PKCE e `state` em cookie HttpOnly; tokens cifrados com AES-256-GCM e chave só no servidor; excluir no Cortex remove do Google só depois de confirmar na tela; desconectar revoga o acesso e mantém os eventos como cópia local.
- O saldo nunca é digitado depois do cadastro: é sempre calculado a partir dos lançamentos pagos.
- `isDemo` em todas as tabelas de dados para identificar e limpar `[DADOS DE DEMONSTRAÇÃO]` com um clique (Etapa 3).

## 8. Componentes de interface (shadcn/ui)

O `components.json` já está configurado. Para adicionar componentes oficiais no seu computador:

```bash
npx shadcn@latest add dialog dropdown-menu tooltip
```

Os componentes desta etapa (`Button`, `Card`) seguem o mesmo padrão e ficam em `src/components/ui/`.
