# Modelos 3D e licenças

> Política de aceitação de modelos 3D, texturas e demais ativos visuais dos pacotes IVF do
> INITIAL AUTO. Este documento não é aconselhamento jurídico: em caso de dúvida, o ativo
> **não entra** no repositório até que um mantenedor confirme a licença.

## Objetivo e escopo

Esta política vale para todo ativo distribuído no repositório ou referenciado por um pacote IVF:
modelos glTF/GLB, texturas, mapas de ambiente (HDRI), ilustrações, fotografias e áudio.
O código-fonte do projeto usa a licença MIT (ver `LICENSE`); **cada ativo tem licença própria**,
declarada no manifest IVF (campo de licenças) e no arquivo de créditos do repositório.

Princípios:

1. **Origem comprovável** — só entra o que tem autor identificado e licença explícita.
2. **Redistribuição pública** — o repositório é open source; todo ativo será baixado e copiado
   por qualquer pessoa.
3. **Modificação permitida** — o pipeline otimiza, recorta e reorganiza malhas (compressão
   Meshopt, separação de componentes, offsets de desmontagem), o que constitui obra derivada.
4. **Honestidade visual** — geometria aproximada é identificada como demonstração, nunca como
   réplica fiel do veículo real.

## Critérios de aceitação de modelos

Um modelo só é aceito quando **todos** os critérios abaixo são atendidos e documentados no
pull request.

### Autoria

- O autor (pessoa ou organização) está identificado, com link para a página original do ativo.
- Quem envia o ativo é o próprio autor ou mostra a página em que o autor publica a licença.
- Não há indícios de que o autor republicou trabalho de terceiros (ver
  [Licenças rejeitadas](#licenças-rejeitadas)).

### Licença

- A licença está escrita na página original ou em arquivo que acompanha o ativo, com versão
  explícita (por exemplo, "CC BY 4.0", e não apenas "Creative Commons").
- A licença está na lista de [Licenças aceitas](#licenças-aceitas).
- Uma cópia ou captura textual da declaração de licença é registrada no pull request.

### Redistribuição

- A licença permite redistribuir o arquivo original e versões modificadas, inclusive em
  repositório público e em pacotes baixados por terceiros.
- Licenças "somente uso pessoal", "somente visualização" ou "uso editorial" são rejeitadas.

### Modificação

- A licença permite obras derivadas: otimização, retopologia, separação em componentes,
  troca de materiais e conversão de formato.
- O pull request descreve as modificações feitas em relação ao original.

### Atribuição

- O crédito segue o formato exigido pela licença: título, autor, fonte (URL), licença (com link)
  e indicação de modificações.
- O crédito aparece em três lugares: no manifest IVF, no arquivo de créditos do repositório e na
  seção de créditos e licenças da página do veículo.

### Hospedagem pública

- O ativo pode ser servido publicamente (GitHub, hospedagem estática, API do catálogo) sem
  restrição de domínio, de número de downloads ou de plataforma.
- Os arquivos são servidos a partir do próprio projeto: pacotes IVF não referenciam URLs externas
  (ver D10 em `docs/DECISOES.md`).
- O GLB respeita os limites do formato (até 25 MB por arquivo) e tem hash registrado no manifest.

## Licenças aceitas

| Licença | Condição | Observação |
| --- | --- | --- |
| **CC0 1.0** (domínio público) | Aceita | Crédito ao autor é registrado mesmo sem obrigação legal. |
| **CC BY 4.0** | Aceita | Atribuição obrigatória no formato descrito acima, com indicação de modificações. |
| Obra própria do contribuidor | Aceita | Publicada pelo autor como CC0 1.0 ou CC BY 4.0 no próprio pull request. |
| Geometria procedural gerada pelo código do projeto | Aceita | Coberta pela licença MIT do código. |

Outras licenças permissivas (por exemplo, CC BY-SA 4.0, que impõe compartilhamento pela mesma
licença às obras derivadas) **não são aceitas automaticamente**: exigem uma ADR específica antes
do primeiro uso.

## Licenças rejeitadas

| Caso | Motivo |
| --- | --- |
| **CC BY-NC** (NonCommercial) e variantes NC | Restringe o uso por terceiros que reutilizem o projeto open source; incompatível com redistribuição livre. |
| **CC BY-ND** (NoDerivatives) e variantes ND | Proíbe modificações; o pipeline sempre gera obra derivada (otimização, separação de peças). |
| **Ripagens de jogos** (modelos extraídos de jogos de corrida ou simuladores) | O autor que republica não detém os direitos; a extração costuma violar os termos do jogo e direitos autorais. |
| Modelos de lojas com licença "Standard"/"Royalty Free" sem redistribuição | Permitem uso em produtos, mas não redistribuir o arquivo-fonte em repositório público. |
| Licença ausente, ambígua ou "free download" sem texto de licença | Sem licença explícita, todos os direitos são reservados ao autor. |
| Modelos gerados a partir de fotos, blueprints ou renders de terceiros sem permissão | Podem ser obra derivada não autorizada. |
| Ativos com logotipos e marcas registradas como elemento central | Risco de uso indevido de marca; emblemas são omitidos ou genéricos. |

Sinais de alerta de ripagem: nomes de arquivo ou texturas com padrões de jogos, atlas de textura
de jogo, malhas com nível de detalhe (LOD) típico de jogo, descrições como "extraído de" ou
"ported from", ou o mesmo modelo publicado por vários "autores".

## Checklist de verificação

Copie no pull request que adiciona ou altera um ativo e marque cada item:

- [ ] Autor identificado, com link para a página original do ativo.
- [ ] Licença explícita com versão (CC0 1.0 ou CC BY 4.0) e declaração registrada no pull request.
- [ ] A licença permite redistribuição pública do original e de versões modificadas.
- [ ] A licença permite modificação (obras derivadas).
- [ ] Nenhuma cláusula NC (NonCommercial) ou ND (NoDerivatives).
- [ ] Nenhum sinal de ripagem de jogo ou de republicação de trabalho de terceiros.
- [ ] Nenhum logotipo ou marca registrada como elemento central do ativo.
- [ ] Crédito registrado no manifest IVF, no arquivo de créditos e na página do veículo.
- [ ] Modificações em relação ao original descritas.
- [ ] Arquivo servido pelo próprio projeto, sem URL externa no manifest.
- [ ] GLB dentro do limite de tamanho, com hash registrado no manifest.
- [ ] Se a geometria é aproximada, o aviso de demonstração está presente.
- [ ] Revisão e aprovação de um mantenedor antes do merge.

Na dúvida em qualquer item, o ativo é recusado até a dúvida ser resolvida.

## Decisão para o MVP

**O MVP usa geometria procedural própria**, gerada pelo código do projeto, para o veículo de
exemplo AE86 (pacote `ae86-demo`). Ela é identificada em todas as superfícies (viewer, ficha
técnica, créditos e manifest IVF) com o texto:

> **Demonstration geometry — not an exact replica**

Em português, a interface pode exibir: "Geometria demonstrativa — não é uma réplica exata".

Justificativa:

- Sem acesso à rede neste ambiente, não é possível verificar autoria e licença de modelos de
  terceiros (ver D5 em `docs/DECISOES.md`).
- A geometria própria elimina o risco legal e é coberta pela licença MIT do código.
- Ela basta para validar a tecnologia: rotação, zoom, seleção, isolamento, vista explodida e a
  animação educacional do motor.
- O pipeline GLB (glTF Transform com Meshopt) fica pronto para receber, no futuro, um modelo
  licenciado que passe por esta política.

Limitações:

- Proporções e detalhes são aproximados; a geometria não deve ser usada como referência
  dimensional do veículo real.
- Nomes de fabricante e modelo são usados apenas para identificar o veículo descrito; o projeto
  não é afiliado a nenhum fabricante e não reproduz logotipos.

## Fluxo para contribuir com um modelo

1. Abra uma issue descrevendo o ativo, o autor, o link original e a licença.
2. Prepare o modelo (por exemplo, no Blender): escala em metros, eixo Y para cima, componentes
   separados e nomeados conforme o manifest IVF, materiais PBR simples.
3. Exporte em GLB e otimize com glTF Transform (Meshopt).
4. Atualize o manifest IVF (licenças, créditos, hash) e valide o pacote com o validador IVF.
5. Abra o pull request com o checklist acima preenchido.
