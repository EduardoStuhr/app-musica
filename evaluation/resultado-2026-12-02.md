# Avaliação de 2 de dezembro de 2026

Implantação avaliada em produção: `3bc41226a03e93ef3089259dbed99e4552440ebd`. O teste usou a interface pública em [app-musica.pages.dev](https://app-musica.pages.dev). As expectativas já constavam de `cases.json` no commit `06a7e57`, antes da consulta.

| Conjunto | Positivos | Top-1 | Top-3 | Negativos | Falsos positivos | Tempo observado |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Regressão de texto/contexto local (Node) | 5 | 5 | 5 | 2 | 0 | 0–3 ms por entrada, arredondado |
| Canto humano, título da composição (produção) | 1 | 1 | 1 | 0 | — | 5,4 s do clique à apresentação, incluindo automação do navegador |

**Canto.** A entrada foi a gravação “Happy Birthday Gerard”, de Celestianpower, em domínio público. Os campos de texto e contexto ficaram vazios. O navegador enviou o WAV preparado à Function com o envio externo marcado. A interface exibiu cinco candidatas de melodia cantada. A primeira foi “Happy Birthday”, associada pelo ACRCloud a Tsuyoshi Nagabuchi. O critério prévio era reconhecer a composição. A atribuição de intérprete da gravação enviada não foi confirmada. Um único exemplo não mede precisão geral.

**Letras.** Em produção, `sonnez matines` encontrou Frère Jacques. A frase `old habits no resting place` com a pista `BANDA INGESA` ficou sem candidata local. A interface indicou que a fonte ampliada estava sem configuração. A expectativa é Burnt Matches, do LEAP. A avaliação real do Musixmatch ficou pendente.

**Falhas observadas durante a integração.** O compilador do Pages recusou a primeira sintaxe de importação do catálogo. Depois da correção, a primeira tentativa real de áudio exibiu falha de transporte em aproximadamente 2,9 s. Com o tratamento de redirecionamento compatível com o runtime, a mesma amostra produziu o resultado acima. Erros de serviço são registrados separadamente das consultas sem correspondência.

**Configuração verificada.** O endpoint público retornou áudio configurado e letras ampliadas indisponíveis. Status de autenticação, cota, timeout, ausência de resultado e identificação de gravação/fingerprint foram cobertos por simulação. A chamada real acima cobriu o caminho de canto. Nenhuma amostra de visitante foi coletada para a avaliação.
