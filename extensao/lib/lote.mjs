// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// Monta um lote a partir do que o coletor leu na página.
// É AQUI que o identificador cru vira código: o que sai desta função não tem
// mais id de vídeo nem de canal, só os hashes. Quem chama descarta o cru.

import { codigoPublico, inicioArredondado } from './codigos.mjs';

export const VERSAO_ESQUEMA = '0.1.0';
export const MAX_ITENS = 500;

// itensBrutos: [{ idConteudo, idAutor?, tipo_midia, patrocinado, rotulo? }]
// contexto:    { tipo, par?: { codigo, topico } }  — par só quando a busca casou
//              com o tópico combinado; a consulta digitada nunca chega aqui.
export async function montarLote({ contribuidor, sessao, plataforma, contexto, inicioMs, itensBrutos }) {
  const ctx = { tipo: contexto.tipo };
  if (contexto.par) {
    ctx.topico = contexto.par.topico;
    ctx.par_auditoria = contexto.par.codigo;
  }

  const vistos = new Set();
  const itens = [];
  for (const b of itensBrutos) {
    if (itens.length >= MAX_ITENS) break;
    if (!b || !b.idConteudo || vistos.has(b.idConteudo)) continue; // o mesmo vídeo duas vezes conta uma
    vistos.add(b.idConteudo);
    const it = {
      posicao: itens.length + 1,
      conteudo: await codigoPublico(plataforma, b.idConteudo),
      // Sem autor na tela (shorts, alguns anúncios): código próprio do item,
      // para não juntar todos os "sem autor" num autor fictício gigante.
      autor: await codigoPublico(plataforma, b.idAutor ? `autor:${b.idAutor}` : `sem-autor:${b.idConteudo}`),
      tipo_midia: b.tipo_midia,
      patrocinado: !!b.patrocinado,
    };
    if (!b.idAutor) it.sem_autor = true;
    if (it.patrocinado) it.rotulo_patrocinio = String(b.rotulo || '(rótulo não lido)').slice(0, 40);
    itens.push(it);
  }

  return {
    versao_esquema: VERSAO_ESQUEMA,
    contribuidor,
    sessao,
    plataforma,
    contexto: ctx,
    inicio: inicioArredondado(new Date(inicioMs)),
    itens,
  };
}

// A mesma regra nos dois lados: a busca casa com o tópico combinado?
export function normalizarConsulta(t) {
  return String(t || '').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
}
