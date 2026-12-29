// Os três tipos de objeto que a rede guarda, e as regras de cada um.
//
//   lote       — doação anonimizada (Fase 2), sem assinatura: o contribuidor é
//                pseudônimo e assinar o ligaria a uma chave fixa.
//   nota       — nota de contexto sobre um conteúdo, um autor, um relatório ou
//                um endereço público. Assinada. Exige evidência. Revisões
//                apontam para a versão anterior: o histórico não se apaga.
//   avaliacao  — o respaldo que alguém dá a uma nota: forte, parcial, fraco, ou
//                contesta (que exige evidência). Assinada. É o registro de dissenso.
//
// Lista de permitidos, como no esquema dos lotes: campo fora da lista recusa.

import { validarLote } from './validar.mjs';
import { conferirAssinatura, FORMATO_CHAVE } from './assinatura.mjs';

export const HASH = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
export const NIVEIS = ['forte', 'parcial', 'fraco', 'contesta'];
const ALVOS = ['conteudo', 'autor', 'relatorio', 'endereco'];
const TIPOS_EVIDENCIA = ['fonte_primaria', 'registro', 'dados'];
const FUTURO_TOLERADO_MS = 10 * 60e3;

function soCampos(obj, permitidos, onde, erros) {
  for (const k of Object.keys(obj)) if (!permitidos.includes(k)) erros.push(`${onde}.${k}: campo não permitido`);
}

function texto(v, max, onde, erros, obrigatorio = true) {
  if (v === undefined && !obrigatorio) return;
  if (typeof v !== 'string' || !v.trim()) erros.push(`${onde}: texto obrigatório`);
  else if ([...v].length > max) erros.push(`${onde}: mais de ${max} caracteres`);
}

function evidencias(lista, minimo, onde, erros) {
  if (lista === undefined) {
    if (minimo === 0) return;
    lista = [];
  }
  if (!Array.isArray(lista)) { erros.push(`${onde}: deve ser lista`); return; }
  if (lista.length < minimo) erros.push(`${onde}: precisa de pelo menos ${minimo} evidência(s) — fonte primária, registro datado ou dados auditáveis`);
  if (lista.length > 20) erros.push(`${onde}: mais de 20 evidências`);
  lista.forEach((e, i) => {
    const o = `${onde}[${i}]`;
    if (!e || typeof e !== 'object') { erros.push(`${o}: deve ser objeto`); return; }
    soCampos(e, ['tipo', 'ref', 'descricao'], o, erros);
    if (!TIPOS_EVIDENCIA.includes(e.tipo)) erros.push(`${o}.tipo: um de ${TIPOS_EVIDENCIA.join(', ')}`);
    texto(e.ref, 500, `${o}.ref`, erros);
    texto(e.descricao, 300, `${o}.descricao`, erros, false);
    // Evidência do tipo "dados" aponta para um objeto da própria rede, por hash.
    if (e.tipo === 'dados' && !HASH.test(e.ref || '')) erros.push(`${o}.ref: evidência "dados" é o hash de um objeto da rede`);
  });
}

function assinado(obj, erros, agora) {
  if (!FORMATO_CHAVE.test(obj.autor || '')) erros.push('$.autor: chave pública inválida');
  if (!ISO.test(obj.criado || '')) erros.push('$.criado: data ISO em UTC');
  else if (Date.parse(obj.criado) > agora + FUTURO_TOLERADO_MS) erros.push('$.criado: no futuro');
  if (!erros.length && !conferirAssinatura(obj)) erros.push('$.assinatura: não confere com o autor');
}

// ler(hash) → objeto guardado ou null. Devolve { erros, falta }:
// `falta` é o hash de uma dependência ainda não recebida (tentar de novo depois),
// diferente de erro (recusar para sempre).
export function validarObjeto(obj, ler, agora = Date.now()) {
  const erros = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { erros: ['$: deve ser objeto'] };

  if (obj.tipo === 'lote') {
    soCampos(obj, ['tipo', 'lote'], '$', erros);
    erros.push(...validarLote(obj.lote).map((e) => e.replace(/^\$/, '$.lote')));
    return { erros };
  }

  if (obj.tipo === 'nota') {
    soCampos(obj, ['tipo', 'alvo', 'texto', 'evidencias', 'anterior', 'autor', 'criado', 'assinatura'], '$', erros);
    const a = obj.alvo;
    if (!a || typeof a !== 'object') erros.push('$.alvo: obrigatório');
    else {
      soCampos(a, ['tipo', 'valor'], '$.alvo', erros);
      if (!ALVOS.includes(a.tipo)) erros.push(`$.alvo.tipo: um de ${ALVOS.join(', ')}`);
      if (['conteudo', 'autor', 'relatorio'].includes(a.tipo) && !HASH.test(a.valor || '')) erros.push('$.alvo.valor: hash de 64 caracteres');
      if (a.tipo === 'endereco' && !/^https:\/\/\S{4,500}$/.test(a.valor || '')) erros.push('$.alvo.valor: endereço https');
    }
    texto(obj.texto, 2000, '$.texto', erros);
    evidencias(obj.evidencias, 1, '$.evidencias', erros);
    if (obj.anterior !== undefined) {
      if (!HASH.test(obj.anterior)) erros.push('$.anterior: hash');
      else if (!erros.length) {
        const ant = ler(obj.anterior);
        if (!ant) return { erros, falta: obj.anterior };
        if (ant.tipo !== 'nota') erros.push('$.anterior: não é uma nota');
        else if (ant.autor !== obj.autor) erros.push('$.anterior: só o autor revisa a própria nota; quem discorda escreve outra nota ou contesta');
      }
    }
    if (!erros.length) assinado(obj, erros, agora);
    return { erros };
  }

  if (obj.tipo === 'avaliacao') {
    soCampos(obj, ['tipo', 'nota', 'nivel', 'justificativa', 'evidencias', 'autor', 'criado', 'assinatura'], '$', erros);
    if (!NIVEIS.includes(obj.nivel)) erros.push(`$.nivel: um de ${NIVEIS.join(', ')}`);
    texto(obj.justificativa, 1000, '$.justificativa', erros);
    evidencias(obj.evidencias, obj.nivel === 'contesta' ? 1 : 0, '$.evidencias', erros);
    if (!HASH.test(obj.nota || '')) erros.push('$.nota: hash');
    else if (!erros.length) {
      const n = ler(obj.nota);
      if (!n) return { erros, falta: obj.nota };
      if (n.tipo !== 'nota') erros.push('$.nota: não é uma nota');
    }
    if (!erros.length) assinado(obj, erros, agora);
    return { erros };
  }

  if (obj.tipo === 'relatorio') {
    // Relatório de auditoria. A rede confere estrutura, assinatura e que os
    // lotes existem; a CONTA é conferida à parte (src/metodologia.mjs), porque
    // nós com versões diferentes do código não podem recusar uns aos outros.
    soCampos(obj, ['tipo', 'titulo', 'rodada', 'lotes', 'metodologia', 'resultados', 'autor', 'criado', 'assinatura'], '$', erros);
    texto(obj.titulo, 200, '$.titulo', erros);
    if (obj.rodada !== undefined && !/^[0-9a-f]{16}$/.test(obj.rodada)) erros.push('$.rodada: código de 16 caracteres');
    const m = obj.metodologia;
    if (!m || typeof m !== 'object') erros.push('$.metodologia: obrigatória');
    else {
      soCampos(m, ['versao', 'codigo'], '$.metodologia', erros);
      if (!/^\d+\.\d+\.\d+$/.test(m.versao || '')) erros.push('$.metodologia.versao: x.y.z');
      if (!HASH.test(m.codigo || '')) erros.push('$.metodologia.codigo: hash do código da análise');
    }
    if (!obj.resultados || typeof obj.resultados !== 'object' || Array.isArray(obj.resultados)) erros.push('$.resultados: obrigatório');
    if (!Array.isArray(obj.lotes) || !obj.lotes.length || obj.lotes.length > 5000) erros.push('$.lotes: lista de 1 a 5000 hashes');
    else if (obj.lotes.some((h) => !HASH.test(h))) erros.push('$.lotes: só hashes');
    else if (new Set(obj.lotes).size !== obj.lotes.length) erros.push('$.lotes: hash repetido');
    else if (!erros.length) {
      for (const h of obj.lotes) {
        const l = ler(h);
        if (!l) return { erros, falta: h };
        if (l.tipo !== 'lote') { erros.push(`$.lotes: ${h.slice(0, 12)}… não é lote`); break; }
        if (obj.rodada && l.lote.contexto?.par_auditoria !== obj.rodada) { erros.push(`$.lotes: ${h.slice(0, 12)}… não é desta rodada`); break; }
      }
    }
    if (!erros.length) assinado(obj, erros, agora);
    return { erros };
  }

  return { erros: ['$.tipo: um de lote, nota, avaliacao, relatorio'] };
}
