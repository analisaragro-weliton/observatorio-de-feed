// O aceite de participação, igual no popup e na página da rodada.
import { novoContribuidor } from './lib/codigos.mjs';

const VERSAO_CONSENTIMENTO = '0.3.0';

export async function aceitar() {
  const { consentimento } = await chrome.storage.local.get('consentimento');
  await chrome.storage.local.set({
    consentimento: {
      aceito: true,
      versao: VERSAO_CONSENTIMENTO,
      data: new Date().toISOString().slice(0, 10),
      plataformas: ['youtube'],
      // Mantém o pseudônimo se a pessoa só pausou; sorteia se é a primeira vez.
      contribuidor: consentimento?.contribuidor || novoContribuidor(),
    },
  });
}
