// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// Validação de um lote doado. Duas camadas:
//  1. o esquema (esquema/observacao.schema.json), lido daqui mesmo — uma fonte só;
//  2. regras que o esquema não expressa (ordem, coerência, cara de dado pessoal).
// Devolve a lista de motivos; lista vazia = o lote serve.
// Sem nada do Node aqui: este arquivo roda igual dentro da extensão.

function tipoDe(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

// Subconjunto do JSON Schema que o esquema usa. Palavra-chave desconhecida é
// erro de programação: não deixar passar uma regra que ninguém está checando.
const CONHECIDAS = new Set([
  '$schema', '$id', 'title', 'description', 'type', 'additionalProperties',
  'required', 'properties', 'const', 'enum', 'pattern', 'maxLength',
  'minimum', 'items', 'minItems', 'maxItems',
]);

function checar(no, valor, caminho, erros) {
  for (const k of Object.keys(no)) {
    if (!CONHECIDAS.has(k)) throw new Error(`esquema usa '${k}', que o validador não implementa`);
  }
  if ('const' in no && valor !== no.const) {
    erros.push(`${caminho}: deve ser ${JSON.stringify(no.const)}`);
    return;
  }
  if (no.type) {
    const t = tipoDe(valor);
    const ok = t === no.type || (no.type === 'number' && t === 'integer');
    if (!ok) {
      erros.push(`${caminho}: esperado ${no.type}, veio ${t}`);
      return;
    }
  }
  if (no.enum && !no.enum.includes(valor)) {
    erros.push(`${caminho}: '${valor}' não é um de ${no.enum.join(', ')}`);
  }
  if (typeof valor === 'string') {
    if (no.pattern && !new RegExp(no.pattern).test(valor)) {
      erros.push(`${caminho}: formato inválido`);
    }
    if (no.maxLength != null && [...valor].length > no.maxLength) {
      erros.push(`${caminho}: mais de ${no.maxLength} caracteres`);
    }
  }
  if (typeof valor === 'number' && no.minimum != null && valor < no.minimum) {
    erros.push(`${caminho}: menor que ${no.minimum}`);
  }
  if (Array.isArray(valor)) {
    if (no.minItems != null && valor.length < no.minItems) erros.push(`${caminho}: menos de ${no.minItems} itens`);
    if (no.maxItems != null && valor.length > no.maxItems) erros.push(`${caminho}: mais de ${no.maxItems} itens`);
    if (no.items) valor.forEach((v, i) => checar(no.items, v, `${caminho}[${i}]`, erros));
  }
  if (tipoDe(valor) === 'object') {
    const props = no.properties || {};
    for (const r of no.required || []) {
      if (!(r in valor)) erros.push(`${caminho}.${r}: obrigatório`);
    }
    for (const [k, v] of Object.entries(valor)) {
      if (k in props) checar(props[k], v, `${caminho}.${k}`, erros);
      else if (no.additionalProperties === false) erros.push(`${caminho}.${k}: campo não permitido`);
    }
  }
}

// Texto livre com cara de dado pessoal. Conservador de propósito: recusar um
// tópico legítimo custa pouco; deixar passar um email custa a confiança toda.
const CARA_DE_PESSOAL = [
  [/@/, 'arroba (conta ou email)'],
  [/https?:|www\.|\.com\b|\.br\b/i, 'endereço de página'],
  [/\d{5,}/, 'sequência longa de dígitos (telefone, documento)'],
];

// → o motivo, ou null.
export const caraDePessoal = (texto) => CARA_DE_PESSOAL.find(([re]) => re.test(texto))?.[1] ?? null;

function regrasExtras(lote, erros) {
  const itens = Array.isArray(lote.itens) ? lote.itens : [];
  itens.forEach((it, i) => {
    if (!it || typeof it !== 'object') return;
    if (it.posicao !== i + 1) {
      erros.push(`$.itens[${i}].posicao: esperado ${i + 1}, veio ${it.posicao} (repetida ou fora de ordem)`);
    }
    const temRotulo = typeof it.rotulo_patrocinio === 'string';
    if (it.patrocinado === true && !temRotulo) {
      erros.push(`$.itens[${i}]: patrocinado sem o rótulo que apareceu na tela`);
    }
    if (it.patrocinado === false && temRotulo) {
      erros.push(`$.itens[${i}]: rótulo de patrocínio num item não patrocinado`);
    }
  });

  const ctx = lote.contexto;
  if (ctx && typeof ctx === 'object') {
    if ('topico' in ctx && !('par_auditoria' in ctx)) {
      erros.push('$.contexto.topico: só existe dentro de um par de auditoria');
    }
    if ('par_auditoria' in ctx && ctx.tipo !== 'busca') {
      erros.push('$.contexto.par_auditoria: par de auditoria só em contexto de busca');
    }
    if (typeof ctx.topico === 'string') {
      const motivo = caraDePessoal(ctx.topico);
      if (motivo) erros.push(`$.contexto.topico: parece dado pessoal (${motivo})`);
    }
  }
}

export function validarLoteCom(esquema, lote) {
  const erros = [];
  checar(esquema, lote, '$', erros);
  if (tipoDe(lote) === 'object') regrasExtras(lote, erros);
  return erros;
}
