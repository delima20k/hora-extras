# Controle de Horas Extras

PWA mobile-first para registrar horas extras pessoais. O aplicativo funciona localmente no navegador: não exige conta, não envia dados a servidores e pode ser instalado em dispositivos Android compatíveis.

## Funcionalidades

- Perfil único com foto, jornada, salário e configuração de fechamento.
- Calendário mensal navegável e persistência do período selecionado.
- Lançamentos de horas extras, inclusive atravessando a meia-noite, com validação de conflitos e exclusão lógica.
- Total mensal de duração e estimativa financeira simples baseada em salário mensal/jornada cadastrada.
- Instalação PWA, cache offline após o primeiro acesso e suporte a tema escuro do sistema.

> Os valores são estimativas de horas extras e adicional noturno. Confira a jornada, os feriados e a norma aplicável antes de usá-los em folha; o aplicativo não calcula impostos, encargos, reflexos ou banco de horas.

## Arquitetura e privacidade

- JavaScript ES Modules, HTML5, CSS3, Vite e Vitest.
- IndexedDB para perfil, jornada, configurações e lançamentos; LocalStorage somente para período do calendário e dispensa temporária da instalação.
- O banco usa transações para salvar o perfil e índices por funcionário/data para consultas eficientes.
- Avatares JPG, JPEG, PNG e WEBP de até 5 MB são redimensionados localmente e salvos como dados binários; imagens antigas armazenadas como `Blob` continuam sendo lidas e preservadas.
- Dados do usuário são inseridos na interface com APIs DOM seguras; não há envio de dados, analytics, tokens ou segredos.

Não há Firebase Authentication, Firestore, Cloud Functions, App Check, SmartThings, bridge local, WebSocket, controle remoto, integrações de streaming ou backend neste projeto. Portanto, auditorias desses serviços são **não aplicáveis** à versão atual.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Testes e validação

```bash
npm run test
npm run test:e2e
npm run build:firebase
npm run build:github
npm audit --omit=dev
```

Os testes unitários cobrem modelos, persistência, cálculo de tempo, perfil, calendário, rotas e regressões de transação/cache. Os testes de navegador cobrem menu por teclado, acessibilidade com Axe, Service Worker e larguras de 320 a 1440 px.

Os testes de atualização do Service Worker e recuperação por backup utilizam origens e bancos fictícios isolados. Para rodar sem WebKit: `npx playwright test --project=chromium --project=firefox`. Playwright WebKit não substitui a validação em um dispositivo iOS real; dependências do navegador podem ser instaladas pelo administrador com `sudo npx playwright install-deps webkit`. Na execução isolada, a recarga offline é testada desligando o servidor de teste e verificando a recuperação do cache e do IndexedDB.

## Regras e limites dos cálculos

- A estimativa tem como referência o trabalho urbano com salário mensal e hora noturna reduzida, usando o divisor cadastrado e os percentuais informados. Os padrões de horas extras são 65% em dias normais e 100% em descanso/feriado; o padrão noturno é 20%. Os percentuais não substituem a verificação da convenção aplicável.
- A jornada automática usa os horários e intervalos normais configurados, inclusive substituições individuais por dia, sem considerar lançamentos ocasionais, faltas ou feriados. O divisor é a jornada semanal multiplicada por cinco, sem arredondamento intermediário. As bases anteriores já registradas são preservadas por vigência.
- Novos lançamentos podem incluir jornada normal e extra; informe no lançamento o intervalo efetivamente realizado. Os lançamentos antigos continuam classificados como horas extras, para preservar sua interpretação anterior. A jornada normal noturna acrescenta somente o ajuste noturno à remuneração mensal já cadastrada.
- Uma folha vencida pode ser reaberta mediante confirmação. O fechamento anterior permanece como registro histórico e não é recalculado automaticamente; ao reabrir, os lançamentos atuais podem divergir desse histórico.
- Em navegadores compatíveis e contexto seguro, a pasta externa escolhida recebe cópias sucessivas após alterações, sem remover backups anteriores. A autorização pode ser revogada pelo navegador, inclusive após reinicialização ou limpeza dos dados do site; selecione novamente a pasta ou use o backup manual. As cópias externas devem ser guardadas em local protegido, pois contêm dados pessoais sem criptografia adicional.
- O intervalo informado no lançamento é subtraído dos minutos trabalhados e da parte noturna correspondente. A prorrogação após as 5h é estimada apenas nos casos reconhecidos pelo aplicativo; jornadas mistas, interrupções entre jornada e lançamento e normas coletivas podem exigir tratamento diferente. Não há suporte específico a trabalho rural, servidores públicos ou escala 12×36.
- O cálculo divide o lançamento por data e aplica a cada trecho os parâmetros, dias de trabalho e feriados vigentes. Feriados estaduais e municipais devem ser cadastrados no perfil com data anual ou específica; pontos facultativos não são automaticamente feriados. A escala determina o tratamento padrão do descanso, mas acordos e folgas compensatórias podem exigir conferência manual.
- Os históricos são usados quando existem dados de vigência; não é possível reconstruir salários ou jornadas anteriores que não foram armazenados. Fechamentos já salvos são preservados e não são recalculados automaticamente após correções das regras. Fechamento de folha, reflexos e arredondamentos de instrumentos coletivos podem seguir critérios diferentes.

## Dados e backup

Perfil, escalas, parâmetros de remuneração, lançamentos e fechamentos são guardados no IndexedDB. O aplicativo solicita armazenamento persistente, sujeito à decisão do navegador. O backup versionado exporta as coleções IndexedDB; preferências temporárias do calendário e de instalação no LocalStorage não fazem parte do arquivo. A restauração não sobrescreve chaves existentes: itens com a mesma chave são ignorados, portanto uma restauração sobre dados já existentes não é uma substituição integral. Guarde uma cópia externa em local seguro. Limpar todos os dados do site, desinstalar o navegador ou perder o dispositivo pode apagar os dados locais, inclusive quando a persistência foi concedida.

## Publicação

### Firebase Hosting

O `firebase.json` serve `dist` e redireciona rotas para `index.html`.

```bash
npm run build:firebase
firebase login
firebase use --add
firebase deploy --only hosting
```

O Firebase CLI e o projeto Firebase devem ser configurados pelo responsável pela conta. Nenhuma credencial é armazenada neste repositório.

### GitHub Pages

```bash
npm run build:github
```

Publique o conteúdo de `dist` no repositório `delima20k/hora-extras` usando GitHub Pages. Esse build usa a base `/hora-extras/`; o build Firebase usa `/`.

## Auditoria de produção

| Achado | Correção |
| --- | --- |
| Calendário não recebia mês/ano inicial válidos | Estado padronizado em `selectedMonth` e `selectedYear`. |
| Consulta de lançamentos filtrava todo o histórico | Índice composto `employeeId_date` e consulta por faixa mensal. |
| Atualizações assíncronas podiam renderizar tela fechada | Controladores de dia e total cancelam respostas obsoletas. |
| Menu lateral não continha foco | Foco inicial, retorno ao gatilho, Escape, overlay e ciclo de Tab implementados. |
| Cache do Service Worker podia interferir no Vite local | Módulos de desenvolvimento não são cacheados; cache de produção é versionado. |
| Contraste do calendário abaixo de WCAG AA | Cores ajustadas e verificadas com Axe. |
| Documentação descrevia uma etapa antiga | README atualizado com comportamento, limites, testes e deploy atuais. |

## Limites conhecidos

- O aplicativo é local a cada navegador/dispositivo; não há sincronização ou backup em nuvem.
- A licença ainda não foi definida pelo proprietário do repositório.
