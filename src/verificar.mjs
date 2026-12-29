// Auditoria de um nó por quem está de fora: não confia em nada que o nó diz,
// recalcula tudo.
import { enderecoDe } from './canonico.mjs';
import { conferirAssinatura } from './assinatura.mjs';
import { validarObjeto } from './objetos.mjs';

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); };

export async function baixarLog(base) {
  const entradas = [];
  for (;;) {
    const { entradas: pagina } = await json(new URL(`/v1/log?desde=${entradas.length + 1}`, base));
    if (!pagina.length) break;
    entradas.push(...pagina);
    if (pagina.length < 500) break;
  }
  return entradas;
}

// cabecaGuardada: uma cabeça assinada que você salvou antes (de /v1/no). Se o
// nó reescreveu qualquer coisa até aquela posição, aparece aqui.
export async function verificarNo(base, { cabecaGuardada = null, baixarObjetos = true } = {}) {
  const problemas = [];
  const info = await json(new URL('/v1/no', base));
  const entradas = await baixarLog(base);

  const hashDaEntrada = [];
  entradas.forEach((e, i) => {
    if (e.seq !== i + 1) problemas.push(`entrada ${i + 1}: seq ${e.seq} fora de ordem`);
    const anteriorEsperado = i ? hashDaEntrada[i - 1] : null;
    if (e.anterior !== anteriorEsperado) problemas.push(`entrada ${e.seq}: não aponta para a anterior — o log foi alterado`);
    hashDaEntrada.push(enderecoDe(e));
  });

  const cab = info.cabeca;
  if (!conferirAssinatura(cab, info.id) || cab.no !== info.id) problemas.push('cabeça: assinatura não confere com a identidade do nó');
  else if (cab.seq > 0 && hashDaEntrada[cab.seq - 1] !== cab.cabeca) problemas.push('cabeça assinada não bate com o log servido');

  if (cabecaGuardada) {
    if (!conferirAssinatura(cabecaGuardada, cabecaGuardada.no)) problemas.push('cabeça guardada: assinatura inválida');
    else if (cabecaGuardada.no !== info.id) problemas.push('cabeça guardada é de outro nó');
    else if (cabecaGuardada.seq > 0 && hashDaEntrada[cabecaGuardada.seq - 1] !== cabecaGuardada.cabeca) {
      problemas.push(`o nó reescreveu o passado: a posição ${cabecaGuardada.seq} não é mais a que ele assinou em ${cabecaGuardada.momento}`);
    }
  }

  let objetosConferidos = 0;
  if (baixarObjetos) {
    const vistos = new Map();
    for (const e of entradas) {
      let obj;
      try { obj = await json(new URL(`/v1/objetos/${e.objeto}`, base)); } catch { problemas.push(`objeto ${e.objeto.slice(0, 12)}…: listado mas não servido`); continue; }
      if (enderecoDe(obj) !== e.objeto) { problemas.push(`objeto ${e.objeto.slice(0, 12)}…: conteúdo não bate com o hash`); continue; }
      const r = validarObjeto(obj, (h) => vistos.get(h) || null);
      if (r.falta) problemas.push(`objeto ${e.objeto.slice(0, 12)}…: depende de ${r.falta.slice(0, 12)}…, que não veio antes no log`);
      else if (r.erros.length) problemas.push(`objeto ${e.objeto.slice(0, 12)}…: ${r.erros[0]}`);
      vistos.set(e.objeto, obj);
      objetosConferidos++;
    }
  }
  return { no: info.id, entradas: entradas.length, objetosConferidos, problemas, cabeca: info.cabeca };
}

// Compara o que cada nó tem. Um nó que deixa de ter o que os outros têm está
// filtrando — ou ainda não sincronizou. Os recusados dele dizem qual.
export async function compararNos(bases) {
  const conjuntos = [];
  for (const b of bases) {
    try {
      const entradas = await baixarLog(b);
      const { recusados } = await json(new URL('/v1/recusados', b));
      conjuntos.push({ base: b, tem: new Set(entradas.map((e) => e.objeto)), recusados });
    } catch (e) {
      conjuntos.push({ base: b, erro: String(e.cause?.code || e.message) });
    }
  }
  const uniao = new Set();
  for (const c of conjuntos) if (c.tem) for (const h of c.tem) uniao.add(h);
  return {
    totalNaRede: uniao.size,
    nos: conjuntos.map((c) => c.erro ? { base: c.base, erro: c.erro } : {
      base: c.base,
      tem: c.tem.size,
      faltam: [...uniao].filter((h) => !c.tem.has(h)).map((h) => ({ hash: h, recusadoPorque: c.recusados.find((r) => r.hash === h)?.erros || null })),
    }),
  };
}
