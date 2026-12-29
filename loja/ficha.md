# Ficha da extensão para a loja

Textos para copiar no cadastro da loja do Edge (Partner Center). Servem também para a do
Chrome. O arquivo a enviar sai de `node bin/montar-loja.mjs <pasta>`.

Medidas conferidas em 29/12/2026 nas páginas da Microsoft e do Google: logotipo de
300×300, bloco promocional de 440×280 e telas de 1280×800.

## Nome

Observatório de feed

## Categoria

A mais próxima de pesquisa ou educação que a tela oferecer; na falta, Produtividade.

## Idioma

Português (Brasil)

## Descrição

Duas pessoas fazem a mesma busca no YouTube, na mesma hora. Elas veem a mesma lista? O Observatório de feed mede isso, com a ajuda de quem quiser participar.

A extensão anota a ordem do que o YouTube mostra na página inicial, na busca e nos vídeos curtos, e se cada item era anúncio. Em rodadas combinadas, várias pessoas fazem a mesma busca e enviam as suas listas. O relatório mostra o quanto elas mudam de uma pessoa para outra, e qualquer um pode refazer a conta.

Como funciona:
1. Você recebe o link de uma rodada, lê o aviso e aceita participar.
2. Faz a busca combinada duas vezes, com um minuto de intervalo.
3. Clica em enviar. Antes desse clique, nada sai do seu computador.

O que ela não faz:
- Não anota título, comentário, mensagem, nome da conta, e-mail nem senha.
- Não guarda o texto das suas outras buscas.
- Não funciona fora do YouTube e não muda nada na página.
- Não mostra anúncio e não vende dados.

Cada vídeo e canal vira um código antes de ser guardado. Quem participa é identificado só por um pseudônimo sorteado no próprio computador. O que você envia fica público e não pode ser apagado depois; a extensão avisa isso antes de enviar.

O código é aberto, com licença AGPL-3.0. O projeto não tem ligação com o YouTube nem com o Google e não aceita dinheiro das plataformas que mede.

## Termos de pesquisa

algoritmo; YouTube; auditoria; transparência; feed; pesquisa

## Endereços

- Site: https://observatorio.analisaragro.com.br/
- Política de privacidade: https://observatorio.analisaragro.com.br/privacidade
- Código: https://github.com/analisaragro-weliton/observatorio-de-feed

## Privacidade: finalidade única

Medir quanto a lista que o YouTube mostra muda de uma pessoa para outra. Para isso, a extensão anota a ordem dos itens e, quando a pessoa manda, envia essas listas a um servidor do projeto.

## Privacidade: por que cada permissão

- `storage`: guardar no computador da pessoa o aceite, a rodada em que ela entrou e as listas anotadas até ela decidir enviar ou apagar.
- Acesso a www.youtube.com: ler a ordem dos itens na página inicial, na busca e nos vídeos curtos. É a única página em que a extensão roda.
- Acesso opcional a endereços https (`optional_host_permissions`): nada é pedido na instalação. O projeto tem servidores independentes, e a pessoa escolhe para qual enviar. Só no clique de enviar, o navegador pede acesso a esse único endereço.

## Privacidade: código remoto

Não. Todo o código vai dentro do pacote.

## Privacidade: dados

Marcar: atividade do usuário e conteúdo do site (a ordem dos itens mostrados, em códigos, só depois do aceite e enviada só por clique).

Não marcar: informação de identificação, saúde, financeira, autenticação, comunicações pessoais, localização. Histórico de navegação: a extensão anota só o tipo de página do YouTube e a hora arredondada, sem endereços; leia o texto da opção na tela antes de decidir.

Confirmar as declarações de que os dados não são vendidos nem usados fora dessa finalidade.

## Notas para quem revisa

Para testar sem entrar em rodada nenhuma: instale, clique no ícone, marque "Li e quero participar" e em "Começar a anotar". Abra o YouTube, faça uma busca, espere a lista carregar e clique em "Abrir painel" no ícone da extensão. As listas anotadas aparecem ali. Não é preciso conta nem senha. Por favor, não clique em enviar: o que entra no servidor é público e não se apaga.
