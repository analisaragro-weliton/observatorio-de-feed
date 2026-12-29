#!/usr/bin/env node
// Gera a sua identidade de autor (para escrever notas e avaliações).
// Uso: node bin/chaves.mjs minha-chave.json
// GUARDE o arquivo: sem ele você não revisa as próprias notas. Não envie a ninguém.
import { writeFileSync, existsSync } from 'node:fs';
import { gerarChaves } from '../src/assinatura.mjs';

const arq = process.argv[2];
if (!arq) { console.error('uso: node bin/chaves.mjs <arquivo.json>'); process.exit(2); }
if (existsSync(arq)) { console.error(`${arq} já existe; não sobrescrevo uma identidade.`); process.exit(1); }
const c = gerarChaves();
writeFileSync(arq, JSON.stringify(c, null, 2), { mode: 0o600 });
console.log(`identidade criada: ${c.publica}`);
