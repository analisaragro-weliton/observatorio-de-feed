# Manifesto técnico

## O problema

As redes sociais ordenam o que cada pessoa vê. Essa ordem é escolhida por um
sistema fechado, ajustado para manter a pessoa na tela. Quem rola o feed sente que
está escolhendo, mas só escolhe dentro do que já foi filtrado.

Ninguém de fora consegue medir esse filtro. A plataforma tem os dados; o público
não tem.

## O que este projeto faz

Mede o filtro com dados que as próprias pessoas doam.

Uma extensão de navegador anota o que apareceu no feed: em que posição, a que
horas, se era anúncio, que tipo de mídia. Antes de sair do computador da pessoa,
tudo que a identifica é apagado ou embaralhado. O que chega ao observatório não
diz quem viu; diz só **o que foi mostrado, em que ordem**.

Com isso dá para responder perguntas que hoje só a plataforma responde:

- Dois perfis que pesquisam o mesmo assunto, na mesma hora, veem coisas
  diferentes? Quão diferentes?
- Que parte do feed é anúncio, e em que posições ele aparece?
- Um mesmo autor some do feed de um grupo de pessoas e continua no de outro?

## O espelho

A segunda ferramenta não audita a plataforma, audita o que ela sabe de você.
A pessoa baixa do Google o próprio histórico (vídeos assistidos, pesquisas) e a
linha do tempo do Maps. O espelho junta os dois do jeito que as plataformas
juntam e mostra o resultado: onde você dorme, onde trabalha, quanto tempo passa
se deslocando, de quantos canais vem o que você assiste, o que você pesquisa no
trabalho e não em casa.

**O espelho não doa nada.** Localização reidentifica qualquer pessoa: onde ela
dorme e onde ela trabalha bastam. Por isso ele roda inteiro no computador da
pessoa, não guarda e não gera arquivo. O objetivo é a educação crítica: ver com
os próprios dados o que a ligação revela.

## Os compromissos

1. **Só dado doado.** Nada é coletado sem o consentimento ativo de quem doa.
   Nenhum sistema da plataforma é invadido, nenhuma criptografia é quebrada.
2. **Nada pessoal sai do aparelho.** Mensagem privada, senha, nome de conta,
   texto digitado: a extensão não lê. O que identifica a pessoa é trocado por um
   código que não volta ao original antes do envio.
3. **Tudo reproduzível.** Cada relatório sai com os dados agregados e o programa
   que gerou os números, assinados. Qualquer pesquisador refaz a conta.
4. **Ninguém manda sozinho.** Nenhum financiador, servidor ou grupo de curadores
   pode vetar uma fonte ou um relatório. Ver [ESTATUTO.md](ESTATUTO.md).
5. **Código aberto.** Licença AGPL: quem usar o código num serviço tem de abrir o
   seu também. Ver [LICENCA.md](LICENCA.md).
6. **Espectro, não carimbo.** Uma nota de contexto não diz "verdadeiro" ou
   "falso". Diz quanto respaldo há, de que fonte, e onde existe divergência
   legítima.

## O que este projeto não é

- Não é uma rede social, nem vende anúncio.
- Não modera, não censura, não apaga conteúdo de ninguém.
- Não aceita patrocínio das plataformas que audita.
- Não dá consultoria jurídica individual.

## Fases

| Fase | O que entrega | Quando avança |
|---|---|---|
| 1. Fundação | Este manifesto, o esquema dos dados, o estatuto | Esquema validado e repositório publicado |
| 2. Auditoria | Extensão, anonimização, painel de feeds | Piloto com dados reais anonimizados |
| 3. Rede | Nós federados, notas versionadas, API aberta | Vários nós sem ponto único de falha |
| 4. Escala | Observatório público, formação, ciclos de auditoria | Comunidade operando sozinha |
