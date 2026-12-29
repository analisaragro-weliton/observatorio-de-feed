// GERADO por bin/montar-extensao.mjs a partir de esquema/observacao.schema.json. Não edite aqui.
export const ESQUEMA = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "observacao-de-feed/0.1.0",
  "title": "Observação de feed",
  "description": "Um lote doado por um contribuidor: o que um feed mostrou, em que ordem, numa sessão. Qualquer campo fora desta lista é recusado — é assim que dado pessoal fica de fora.",
  "type": "object",
  "additionalProperties": false,
  "required": ["versao_esquema", "contribuidor", "sessao", "plataforma", "contexto", "inicio", "itens"],
  "properties": {
    "versao_esquema": { "const": "0.1.0" },
    "contribuidor": {
      "description": "Pseudônimo sorteado no aparelho (128 bits). Não deriva da conta. O contribuidor pode trocar.",
      "type": "string",
      "pattern": "^[0-9a-f]{32}$"
    },
    "sessao": {
      "description": "Sorteado a cada sessão de rolagem (64 bits).",
      "type": "string",
      "pattern": "^[0-9a-f]{16}$"
    },
    "plataforma": {
      "type": "string",
      "enum": ["instagram", "tiktok", "youtube", "x", "facebook", "kwai", "outra"]
    },
    "contexto": {
      "type": "object",
      "additionalProperties": false,
      "required": ["tipo"],
      "properties": {
        "tipo": {
          "description": "De onde veio a lista: feed inicial, resultado de busca, aba de vídeos curtos.",
          "type": "string",
          "enum": ["feed_inicial", "busca", "videos_curtos", "outro"]
        },
        "topico": {
          "description": "Só em par de auditoria: o termo combinado que os perfis pesquisaram. Nunca o que a pessoa digitou por conta própria.",
          "type": "string",
          "maxLength": 60
        },
        "par_auditoria": {
          "description": "Identifica a rodada de comparação: perfis com o mesmo valor pesquisaram o mesmo tópico na mesma janela.",
          "type": "string",
          "pattern": "^[0-9a-f]{16}$"
        }
      }
    },
    "inicio": {
      "description": "Início da sessão em UTC, arredondado para baixo em 15 minutos. Hora exata ajuda a reidentificar.",
      "type": "string",
      "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:(00|15|30|45)Z$"
    },
    "itens": {
      "type": "array",
      "minItems": 1,
      "maxItems": 500,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["posicao", "conteudo", "autor", "tipo_midia", "patrocinado"],
        "properties": {
          "posicao": {
            "description": "Ordem em que apareceu, começando em 1.",
            "type": "integer",
            "minimum": 1
          },
          "conteudo": {
            "description": "SHA-256 de 'plataforma:id-da-publicação' com o sal público do projeto. Ver esquema/LEIA-ME.md.",
            "type": "string",
            "pattern": "^[0-9a-f]{64}$"
          },
          "autor": {
            "description": "SHA-256 de 'plataforma:id-do-autor' com o sal público do projeto.",
            "type": "string",
            "pattern": "^[0-9a-f]{64}$"
          },
          "tipo_midia": {
            "type": "string",
            "enum": ["video", "imagem", "carrossel", "texto", "ao_vivo", "outro"]
          },
          "patrocinado": { "type": "boolean" },
          "sem_autor": { "type": "boolean", "description": "true quando a tela não mostrou o autor (Shorts, alguns anúncios); o código em autor é só deste item" },
            "rotulo_patrocinio": {
            "description": "O texto do rótulo como apareceu na tela ('Patrocinado', 'Parceria paga'…). Ausente se não havia.",
            "type": "string",
            "maxLength": 40
          }
        }
      }
    }
  }
};
