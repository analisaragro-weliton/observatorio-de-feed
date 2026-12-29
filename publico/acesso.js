// Acesso limitado ao Radar: 5 cidades grátis, +5 com e-mail confirmado, depois pacote no Pix.
import { el, api, num } from './comum.js';

const reais = (v) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const postar = (caminho, corpo) => api(caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });

// Linha discreta com quanto ainda resta.
export async function textoDaCota() {
  try {
    const r = await fetch('/v1/acesso'); // fetch direto: com o nó fechado não há cota, e não deve mandar para "entrar"
    if (!r.ok) return '';
    const s = await r.json();
    const ip = s.gratisIp.limite - s.gratisIp.usadas, conta = s.conta ? s.conta.limite - s.conta.usadas : 0;
    if (s.conta) return `${num(ip + conta)} análises de cidade restantes (${s.conta.email}).`;
    if (!s.emailDisponivel && !s.pixDisponivel) return '';  // limite ainda não ligado: uso livre
    return ip ? `${num(ip)} de ${num(s.gratisIp.limite)} análises de cidade grátis restantes. Cidade já aberta não gasta de novo, em nenhum tipo de negócio.` : 'As análises grátis deste endereço acabaram.';
  } catch { return ''; } // nó fechado: sem cota
}

// Painel que aparece no lugar da análise quando os usos acabam. aoLiberar() refaz a análise.
export function painelAcesso(raiz, corpo, aoLiberar) {
  const s = corpo.acesso || {};
  const p = s.pacote || { valor: 10, cidades: 20 };
  const caixa = el('section', { class: 'painel painel-acesso' });
  raiz.replaceChildren(caixa);
  if (corpo.precisa === 'email') passoEmail(caixa, s, aoLiberar);
  else passoPix(caixa, s, p, aoLiberar);
}

function passoEmail(caixa, s, aoLiberar) {
  const email = el('input', { type: 'email', id: 'acesso-email', autocomplete: 'email', required: true, placeholder: 'voce@exemplo.com' });
  const msg = el('p', { class: 'miudo', 'aria-live': 'polite' });
  const enviar = el('button', { type: 'submit', class: 'botao', texto: 'Mandar o código' });
  const form = el('form', { class: 'acesso-form' }, el('label', {}, 'Seu e-mail ', email), enviar);
  caixa.replaceChildren(
    el('h2', { texto: 'Você usou as 5 análises grátis' }),
    el('p', { texto: 'Confirme um e-mail e ganhe mais 5 cidades. Mandamos um código de 6 dígitos, pela Brevo, e nada de propaganda. Já confirmou ou já pagou antes? Use o mesmo e-mail e as suas cidades voltam.' }),
    s.emailDisponivel === false ? el('p', { class: 'aviso aviso-info', texto: 'A confirmação por e-mail ainda está sendo ligada neste site. Volte em breve.' }) : form,
    msg);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    enviar.disabled = true; msg.textContent = 'Enviando…';
    try {
      await postar('/v1/acesso/email', { email: email.value });
      sessionStorage.setItem('acesso-email', email.value.trim().toLowerCase());
      passoCodigo(caixa, email.value.trim().toLowerCase(), aoLiberar);
    } catch (e) { msg.textContent = e.message; enviar.disabled = false; }
  });
}

function passoCodigo(caixa, email, aoLiberar) {
  const codigo = el('input', { type: 'text', id: 'acesso-codigo', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '\\d{6}', maxlength: '6', required: true });
  const msg = el('p', { class: 'miudo', 'aria-live': 'polite' });
  const ok = el('button', { type: 'submit', class: 'botao', texto: 'Confirmar' });
  const form = el('form', { class: 'acesso-form' }, el('label', {}, 'Código de 6 dígitos ', codigo), ok);
  caixa.replaceChildren(
    el('h2', { texto: 'Confira o seu e-mail' }),
    el('p', { texto: `Mandamos um código para ${email}. Ele vale por 15 minutos. Olhe também a caixa de spam.` }),
    form, msg);
  codigo.focus();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ok.disabled = true; msg.textContent = 'Conferindo…';
    try { await postar('/v1/acesso/codigo', { email, codigo: codigo.value }); aoLiberar(); } catch (e) { msg.textContent = e.message; ok.disabled = false; }
  });
}

function passoPix(caixa, s, p, aoLiberar) {
  const msg = el('p', { class: 'miudo', 'aria-live': 'polite' });
  const gerar = el('button', { type: 'button', class: 'botao', texto: `Pagar ${reais(p.valor)} no Pix` });
  caixa.replaceChildren(
    el('h2', { texto: 'Você usou as análises liberadas' }),
    el('p', { texto: `Para continuar: ${num(p.cidades)} cidades por ${reais(p.valor)}, pagas no Pix, cada uma com todos os tipos de negócio. Libera sozinho assim que o pagamento cai, em geral em segundos. O valor ajuda a manter o servidor e as bases de dados no ar.` }),
    s.pixDisponivel === false ? el('p', { class: 'aviso aviso-info', texto: 'O pagamento por Pix ainda está sendo ligado neste site. Volte em breve.' }) : gerar,
    msg);
  gerar.addEventListener('click', async () => {
    gerar.disabled = true; msg.textContent = 'Gerando o Pix…';
    let pix;
    try { pix = await postar('/v1/acesso/pix', { email: sessionStorage.getItem('acesso-email') || '' }); } catch (e) { msg.textContent = e.message; gerar.disabled = false; return; }
    const copiar = el('button', { type: 'button', class: 'botao-secundario', texto: 'Copiar o código Pix' });
    const campo = el('textarea', { readonly: true, rows: 3, class: 'pix-copia', 'aria-label': 'Pix copia e cola' });
    campo.value = pix.copiaECola || '';
    copiar.addEventListener('click', async () => { try { await navigator.clipboard.writeText(campo.value); copiar.textContent = 'Copiado'; } catch { campo.select(); } });
    const situacao = el('p', { class: 'pix-situacao', 'aria-live': 'polite', texto: 'Esperando o pagamento…' });
    caixa.replaceChildren(
      el('h2', { texto: `Pix de ${reais(pix.valor)} para ${num(pix.cidades)} análises` }),
      el('div', { class: 'pix' },
        pix.qrPng ? el('img', { src: `data:image/png;base64,${pix.qrPng}`, alt: 'QR Code do Pix', width: 220, height: 220, class: 'pix-qr' }) : null,
        el('div', {},
          el('ol', {}, el('li', { texto: 'Abra o aplicativo do seu banco, na área Pix.' }), el('li', { texto: 'Leia o QR Code ou use “Pix copia e cola” com o código abaixo.' }), el('li', { texto: 'Confirme. Esta página libera sozinha quando o pagamento cair. Se fechar a página, volte ao Radar neste mesmo navegador: as análises estarão lá.' })),
          campo, copiar)),
      situacao,
      el('p', { class: 'miudo', texto: 'O Pix vale por 30 minutos. Pagamento processado pelo Mercado Pago.' }));
    const fim = Date.now() + 30 * 60e3;
    const conferir = async () => {
      if (!caixa.isConnected || Date.now() > fim) { if (caixa.isConnected) situacao.textContent = 'O Pix venceu. Gere outro se ainda quiser.'; return; }
      try {
        const r = await api(`/v1/acesso/pix/${pix.id}`);
        if (r.pago) { situacao.textContent = 'Pagamento recebido. Obrigado! Abrindo a análise…'; setTimeout(aoLiberar, 1200); return; }
      } catch { /* tenta de novo */ }
      setTimeout(conferir, 5000);
    };
    setTimeout(conferir, 5000);
  });
}
