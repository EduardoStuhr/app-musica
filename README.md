# Memória Musical

Uma prova de conceito para encontrar uma música mesmo quando você só consegue assobiar a melodia ou lembrar algumas palavras. Roda localmente sem chave de API. A interface e as instruções estão em português.

## Cloudflare Pages

A publicação usa a branch `main`, o comando `node pages/build.mjs` e a pasta de saída `dist`. O navegador decodifica os primeiros 15 segundos de áudio e compara a melodia e as pistas de texto com as três músicas do catálogo. A gravação fica no dispositivo. O ACRCloud continua disponível na versão com servidor descrita abaixo.

## Rodar no computador

Requer Python 3.12, FFmpeg disponível no terminal e um navegador com suporte a áudio.

```sh
git clone https://github.com/EduardoStuhr/app-musica.git
cd app-musica
python -m venv .venv
```

Ative o ambiente virtual com `source .venv/bin/activate` no macOS ou Linux, ou `.venv\Scripts\activate` no Prompt de Comando do Windows. Execute na pasta do projeto:

```sh
python -m pip install -r requirements.txt
python -m uvicorn app:app --no-access-log
```

Abra [localhost:8000](http://localhost:8000). Digite **frere jaques** e acrescente **sinos** como contexto. O resultado esperado é **Frère Jacques**, com as duas pistas indicadas. Para testar o microfone, grave a primeira frase de **Brilha, Brilha, Estrelinha** e clique em **Buscar música**. Também é possível escolher um arquivo. Em outro dispositivo, o navegador exige HTTPS para acessar o microfone.

## O que está implementado

| Entrada | Como funciona |
| --- | --- |
| Canto, assobio ou arquivo | O FFmpeg extrai até 15 s em mono a 16 kHz. O motor estima notas por autocorrelação e compara intervalos melódicos por alinhamento dinâmico. |
| Palavras lembradas | A busca compara trechos aproximados com títulos e frases do catálogo, ignorando acentos e diferenças entre maiúsculas e minúsculas. |
| Contexto | As pistas são comparadas com as etiquetas de cada tema, por exemplo, “orquestra” e “sinos”. |
| Várias pistas | Reciprocal Rank Fusion combina os rankings locais e cada resultado mostra as pistas encontradas. Quando nenhum sinal atinge o limiar, a busca retorna vazia. |

O arquivo `catalog.json` contém temas de **Brilha, Brilha, Estrelinha**, **Frère Jacques** e **Ode à Alegria**. O motor local compara notas com esses trechos cadastrados. A aplicação processa o áudio em memória e a busca pode ser refinada mantendo o mesmo trecho na página.

## Consultar o ACRCloud (opcional)

Configure um projeto ACRCloud habilitado para *Humming Recognition*. Copie `.env.example` para `.env`, preencha o hostname de identificação fornecido pelo serviço (sem `https://`), a chave de acesso e o segredo. Instale o leitor de arquivos de ambiente e reinicie o servidor:

```sh
python -m pip install python-dotenv
python -m uvicorn app:app --env-file .env --no-access-log
```

Ao marcar a opção do ACRCloud e buscar com áudio, o servidor envia somente o trecho convertido ao provedor. Os candidatos do serviço aparecem em uma lista própria. As letras digitadas e as pistas de contexto consultam apenas o catálogo local. O áudio bruto não é gravado pelo app. As pistas textuais seguem na query da API; desative o registro de URLs também em qualquer proxy usado durante os testes.

[Referência da API de identificação](https://docs.acrcloud.com/reference/identification-api/identification-api) · [Formato dos resultados de humming](https://docs.acrcloud.com/reference/identification-api/metadata/humming)

## Testes e limites da prova de conceito

```sh
python -m unittest discover -s tests -v
```

Os testes passam arquivos WAV sintéticos transpostos pelo endpoint real, incluindo o FFmpeg. Também cobrem buscas por palavras e contexto, silêncio, arquivos inválidos, limite de tamanho e envio opcional ao provedor. O teste do adaptador usa transporte HTTP simulado. Ainda faltam medições com vozes e assobios humanos e com o serviço externo ativo.

Para a próxima avaliação, use gravações autorizadas, registre a música esperada antes da consulta e compare a primeira tentativa com uma segunda pista. Meça Top-1, Top-3, ausência de resposta e latência por modalidade. Esta versão inicial usa FastAPI e uma página estática, sem banco de dados. Persistência de sessões, catálogo ampliado e benchmark com repertório brasileiro ficam para a próxima etapa.
