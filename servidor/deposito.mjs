// Depósito de um nó: objetos endereçados pelo próprio hash, e um log que só
// cresce, com cada entrada apontando para o hash da anterior. Reescrever o
// passado muda todos os hashes dali em diante, e qualquer um que tenha guardado
// uma cabeça antiga percebe.
//
// Disco:
//   objetos/ab/abcdef….json   o objeto, na forma canônica
//   log.jsonl                 uma entrada por linha
//   recusados.jsonl           o que o nó recusou e por quê (público)
//   cursores.json             até onde já leu o log de cada par
//   chave-do-no.json          identidade do nó (privada: não sai daqui)

import { mkdirSync, existsSync, readFileSync, writeFileSync, appendFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { canonico, enderecoDe } from '../src/canonico.mjs';
import { gerarChaves, assinar } from '../src/assinatura.mjs';
import { validarObjeto } from '../src/objetos.mjs';

const lerLinhas = (arq) => (existsSync(arq) ? readFileSync(arq, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

export class Deposito {
  constructor(dir, { agora = () => Date.now() } = {}) {
    this.dir = dir;
    this.agora = agora;
    mkdirSync(join(dir, 'objetos'), { recursive: true });

    const arqChave = join(dir, 'chave-do-no.json');
    if (!existsSync(arqChave)) {
      writeFileSync(arqChave, JSON.stringify(gerarChaves()));
      try { chmodSync(arqChave, 0o600); } catch { /* Windows */ }
    }
    this.chave = JSON.parse(readFileSync(arqChave, 'utf8'));
    this.id = this.chave.publica;

    this.log = lerLinhas(join(dir, 'log.jsonl'));
    this.recusados = lerLinhas(join(dir, 'recusados.jsonl'));
    this.cursores = existsSync(join(dir, 'cursores.json')) ? JSON.parse(readFileSync(join(dir, 'cursores.json'), 'utf8')) : {};
    this.cabeca = this.log.length ? enderecoDe(this.log.at(-1)) : null;

    // Índices em memória. Escala de piloto: tudo cabe; ver servidor/LEIA-ME.md.
    this.presentes = new Map();
    this.porTipo = { lote: [], nota: [], avaliacao: [], relatorio: [] };
    for (const e of this.log) {
      this.presentes.set(e.objeto, e.seq);
      this.porTipo[e.tipo].push(e.objeto);
    }
  }

  caminho(hash) { return join(this.dir, 'objetos', hash.slice(0, 2), hash + '.json'); }

  ler(hash) {
    if (!this.presentes.has(hash)) return null;
    return JSON.parse(readFileSync(this.caminho(hash), 'utf8'));
  }

  todos(tipo) { return this.porTipo[tipo].map((h) => [h, this.ler(h)]); }

  // → { hash, seq, novo } | { erros } | { falta }
  adicionar(obj, origem = 'local') {
    let hash;
    try { hash = enderecoDe(obj); } catch (e) { return { erros: [String(e.message)] }; }
    if (this.presentes.has(hash)) return { hash, seq: this.presentes.get(hash), novo: false };

    const r = validarObjeto(obj, (h) => this.ler(h), this.agora());
    if (r.falta) return { falta: r.falta };
    if (r.erros.length) return { erros: r.erros, hash };

    mkdirSync(join(this.dir, 'objetos', hash.slice(0, 2)), { recursive: true });
    writeFileSync(this.caminho(hash), canonico(obj));

    const entrada = {
      seq: this.log.length + 1,
      objeto: hash,
      tipo: obj.tipo,
      origem,
      recebido: new Date(this.agora()).toISOString(),
      anterior: this.cabeca,
    };
    appendFileSync(join(this.dir, 'log.jsonl'), JSON.stringify(entrada) + '\n');
    this.log.push(entrada);
    this.cabeca = enderecoDe(entrada);
    this.presentes.set(hash, entrada.seq);
    this.porTipo[obj.tipo].push(hash);
    return { hash, seq: entrada.seq, novo: true };
  }

  recusar(hash, origem, erros) {
    const r = { hash, origem, erros: erros.slice(0, 10), quando: new Date(this.agora()).toISOString() };
    appendFileSync(join(this.dir, 'recusados.jsonl'), JSON.stringify(r) + '\n');
    this.recusados.push(r);
  }

  salvarCursor(par, seq) {
    this.cursores[par] = seq;
    writeFileSync(join(this.dir, 'cursores.json'), JSON.stringify(this.cursores));
  }

  // O nó assina "meu log tem N entradas e termina em X". Quem guarda isso pode
  // provar depois que o nó reescreveu a história.
  cabecaAssinada() {
    return assinar({ no: this.id, seq: this.log.length, cabeca: this.cabeca, momento: new Date(this.agora()).toISOString() }, this.chave);
  }
}
