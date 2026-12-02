# Memória Musical

Encontre uma música por palavras lembradas, pistas de contexto e canto. [Abrir o app](https://app-musica.pages.dev)

## Buscar

Em **Escrever um trecho**, experimente `sonnez matines`, `hino alegria` ou o nome de um artista. A demonstração inclui três temas, com títulos alternativos, frases, etiquetas e sequências de notas. O ranking normaliza o texto, compara palavras e grafia em janelas de tamanho variável e dá um reforço ao contexto. Uma pista de contexto isolada pode sugerir um tema da demonstração. Uma pista contraditória não elimina uma boa correspondência.

Em **Cantar ou assobiar**, grave ou escolha um arquivo de até 4 MB. Ouça o trecho e, para reconhecimento externo, marque a opção de envio ao ACRCloud. O navegador decodifica o áudio, renderiza em mono a 16 kHz, corta em 15 segundos e gera WAV PCM de 16 bits. O app guarda a preparação e o resultado do áudio apenas em memória até trocar ou remover o trecho. Erros permitem nova tentativa. O formulário apresenta até cinco sugestões com origem e evidências. A confirmação fica na página.

## Cloudflare Pages

Branch `main`, comando `node pages/build.mjs`, saída `dist` e diretório raiz do repositório. O Cloudflare compila `functions/api/` separadamente do conteúdo público. Após alterar variáveis de produção, publique uma nova implantação para aplicá-las.

| Binding de produção | Função |
| --- | --- |
| `ACRCLOUD_HOST` | Host de identificação do projeto `kisestudios`, `identify-us-west-2.acrcloud.com`. |
| `ACRCLOUD_ACCESS_KEY`, `ACRCLOUD_ACCESS_SECRET` | Secrets de acesso e assinatura. O segundo corresponde a **Secret Key**. |
| `MUSIXMATCH_API_KEY` | Secret de uma conta licenciada para pesquisar letras por conteúdo. |
| `MUSIXMATCH_COMPARE_TEXT` | Opcional. Configure `1` apenas quando o contrato permitir buscar e processar a letra. |

**GET /api/config** informa somente a presença de configuração. **POST /api/search** recebe JSON com `words` e `context` (até 180 caracteres por campo), consulta as demonstrações e, quando disponível, recupera candidatas pelo parâmetro oficial `q_lyrics` do Musixmatch. A ordenação mantém IDs de faixa e versões. O modo opcional compara janelas de linhas em memória para as três primeiras candidatas. Nenhuma letra é guardada ou devolvida ao navegador. Confirme os direitos de uso e atribuição para o seu plano antes de ativar o serviço. [Especificação do Musixmatch](https://github.com/musixmatch/musixmatch-sdk/blob/master/swagger/swagger.json) · [Termos da API](https://www.musixmatch.com/apiterms/)

**POST /api/identify** recebe o corpo binário `audio/wav` no formato canônico emitido pelo cliente. A Function valida o cabeçalho, duração, volume mínimo e tamanho durante a leitura. Assina o multipart com Web Crypto e envia para o host do binding. Retorna candidatas de `humming` e `music` mantendo a ordem de cada modalidade, IDs, versão, pontuação original e links construídos a partir de IDs de plataforma válidos. A interface não converte a pontuação em probabilidade. A aplicação não persiste o áudio. [Contrato ACRCloud](https://docs.acrcloud.com/reference/identification-api/identification-api) · [Humming](https://docs.acrcloud.com/reference/identification-api/metadata/humming) · [Gravações](https://docs.acrcloud.com/reference/identification-api/metadata/music)

## Executar e testar

Use Node 22.12 ou superior para os testes. O build não requer pacotes adicionais.

```sh
npm test
npm run build
npx wrangler pages dev dist
node evaluation/run.mjs
```

Para testar serviços externos localmente, use os bindings em um arquivo privado `.dev.vars` na raiz. A prévia Wrangler executa as Functions. Um servidor de arquivos serve somente a interface.

A implementação original com Python 3.12 e FFmpeg continua disponível para experimentos locais. Ative um ambiente virtual, rode `python -m pip install -r requirements.txt` e `python -m uvicorn app:app --no-access-log`. Abra [localhost:8000](http://localhost:8000). Os testes Python rodam com `python -m unittest discover -s tests -v`. O adaptador Musixmatch e a integração publicada de áudio são implementados nas Pages Functions.

## Avaliação reproduzível

As expectativas estão em [evaluation/cases.json](evaluation/cases.json). O script separa acerto na primeira posição, acerto entre os três primeiros, falsos positivos sobre casos negativos e latência por consulta. O conjunto local é pequeno e serve como regressão. Os testes do adaptador usam respostas simuladas, incluindo erro de autenticação, cota, timeout e ausência de resultado.

Para avaliar a pista da captura, rode `node evaluation/run.mjs lyrics https://app-musica.pages.dev` com Musixmatch configurado. A expectativa registrada é *Burnt Matches*, de LEAP. [Referência da letra](https://lyricstranslate.com/en/leap-burnt-matches-lyrics)

O exemplo de canto usa **Happy Birthday Gerard**, de Celestianpower, liberado pelo autor em domínio público. Em **Como funciona a identificação?**, escolha **Carregar exemplo de canto**, ouça, marque o envio ao ACRCloud e busque. A pista textual deve ficar vazia. Registre título sugerido, modalidade, posição, duração da consulta e eventual ausência de resultado. Avalie a composição *Happy Birthday* separadamente da identidade da gravação. O arquivo do Wikimedia não acompanha o repositório. [Fonte, autoria e permissão](https://commons.wikimedia.org/wiki/File:Happy_Birthday_Gerard.ogg)

Para repetir pelo endpoint, converta a gravação autorizada para PCM mono a 16 kHz nos primeiros 15 segundos e use o cabeçalho canônico de 44 bytes (por exemplo, com o módulo Python `wave`). Com `happy-birthday-gerard.wav` no diretório atual, rode `node evaluation/run.mjs humming https://app-musica.pages.dev`. A avaliação de gravação comercial requer uma amostra com autorização separada. O script nunca considera falha do provedor como acerto ou ausência de música.

[Resultados medidos na primeira avaliação em produção](evaluation/resultado-2026-12-02.md)
