// Tela de entrar. A senha vai só para o próprio nó, por HTTPS, e não é guardada
// no navegador (o gerenciador de senhas pode guardar, se a pessoa quiser).
const form = document.getElementById('entrar');
const msg = document.getElementById('mensagem');
const botao = form.querySelector('button');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const usuario = form.usuario.value.trim(), senha = form.senha.value, codigo = form.codigo.value.replace(/\s/g, '');
  if (!usuario || !senha || !/^\d{6}$/.test(codigo)) { msg.className = 'aviso aviso-erro'; msg.textContent = 'Preencha usuário, senha e o código de 6 dígitos do celular.'; return; }
  botao.disabled = true;
  msg.className = 'miudo'; msg.textContent = 'Conferindo…';
  try {
    const r = await fetch('/v1/sessao', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, senha, codigo }), credentials: 'same-origin' });
    const corpo = await r.json().catch(() => ({}));
    if (r.ok) { location.replace('/'); return; }
    msg.className = 'aviso aviso-erro';
    msg.textContent = corpo.erro || 'Não foi possível entrar.';
    form.codigo.value = '';
    form.codigo.focus();
  } catch {
    msg.className = 'aviso aviso-erro';
    msg.textContent = 'O servidor não respondeu. Confira a internet e tente de novo.';
  }
  botao.disabled = false;
});
form.usuario.focus();
