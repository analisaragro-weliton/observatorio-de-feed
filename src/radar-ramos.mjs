// RADAR — catálogo de ramos de negócio.
// Cada ramo liga três mundos:
//   cnaes: códigos da Receita Federal (conferidos no Cnaes.zip de 2026-11);
//   osm:   etiquetas do OpenStreetMap, para pôr os concorrentes no mapa;
//   busca: palavras que indicam interesse pelo ramo nas pesquisas, sites e
//          anúncios do Espelho (só a contagem sai do navegador, e só se a
//          pessoa doar).
// Este arquivo roda igual no servidor e no navegador.

export const RAMOS = [
  { id: 'farmacia', nome: 'Farmácia e drogaria', cnaes: ['4771701', '4771702', '4771703'], osm: ['amenity=pharmacy', 'shop=chemist'], busca: /\b(farm[aá]cia|drogaria|rem[eé]dio|medicamento|drogasil|droga raia|pague menos|panvel)\b/i },
  { id: 'academia', nome: 'Academia', cnaes: ['9313100'], osm: ['leisure=fitness_centre', 'leisure=sports_centre'], busca: /\b(academia|muscula[cç][aã]o|crossfit|personal trainer|smart ?fit|treino)\b/i },
  { id: 'pet', nome: 'Pet shop e veterinário', cnaes: ['4789004', '9609208', '7500100', '4771704'], osm: ['shop=pet', 'amenity=veterinary', 'shop=pet_grooming'], busca: /\b(pet ?shop|ra[cç][aã]o|veterin[aá]ri|banho e tosa|petz|cobasi|cachorro|gato)\b/i },
  { id: 'padaria', nome: 'Padaria e confeitaria', cnaes: ['4721102', '1091102'], osm: ['shop=bakery', 'shop=pastry', 'shop=confectionery'], busca: /\b(padaria|p[aã]o franc[eê]s|confeitaria|bolo|doceria)\b/i },
  { id: 'mercado', nome: 'Supermercado e mercearia', cnaes: ['4711301', '4711302', '4712100', '4729699', '4729602'], osm: ['shop=supermarket', 'shop=convenience', 'shop=greengrocer', 'shop=general'], busca: /\b(supermercado|mercado|mercearia|atacad[aã]o|assa[ií]|carrefour|promo[cç][aã]o de mercado)\b/i },
  { id: 'acougue', nome: 'Açougue, peixaria e hortifrúti', cnaes: ['4722901', '4722902', '4724500'], osm: ['shop=butcher', 'shop=seafood', 'shop=greengrocer'], busca: /\b(a[cç]ougue|carne|picanha|peixaria|hortifr[uú]ti|verdur|sacol[aã]o)\b/i },
  { id: 'restaurante', nome: 'Restaurante e lanchonete', cnaes: ['5611201', '5611203', '5620104'], osm: ['amenity=restaurant', 'amenity=fast_food', 'amenity=cafe', 'amenity=food_court'], busca: /\b(restaurante|lanchonete|hamb[uú]rguer|pizza|marmita|delivery|ifood|self.service|almo[cç]o)\b/i },
  { id: 'bar', nome: 'Bar e choperia', cnaes: ['5611204', '5611205', '4723700'], osm: ['amenity=bar', 'amenity=pub', 'amenity=biergarten', 'shop=alcohol'], busca: /\b(bar\b|boteco|choperia|cerveja|happy hour|show ao vivo)\b/i },
  { id: 'beleza', nome: 'Salão de beleza, barbearia e estética', cnaes: ['9602501', '9602502', '4772500'], osm: ['shop=hairdresser', 'shop=beauty', 'shop=cosmetics', 'shop=barber'], busca: /\b(sal[aã]o de beleza|cabeleireir|barbearia|manicure|unha|est[eé]tica|sobrancelha|depila[cç][aã]o|maquiagem)\b/i },
  { id: 'odonto', nome: 'Consultório odontológico', cnaes: ['8630504'], osm: ['amenity=dentist', 'healthcare=dentist'], busca: /\b(dentista|odonto|aparelho dental|implante dent|clareamento|canal dent)\b/i },
  { id: 'clinica', nome: 'Clínica médica e terapias', cnaes: ['8630501', '8630502', '8630503', '8650003', '8650004', '8650002'], osm: ['amenity=clinic', 'amenity=doctors', 'healthcare=clinic', 'healthcare=physiotherapist', 'healthcare=psychotherapist'], busca: /\b(cl[ií]nica|consulta m[eé]dica|m[eé]dico|fisioterap|psic[oó]log|nutricionist|dermatolog|ginecolog|pediatra|exame)\b/i },
  { id: 'idiomas', nome: 'Escola de idiomas e cursos', cnaes: ['8593700', '8591100'], osm: ['amenity=language_school', 'amenity=driving_school', 'amenity=music_school'], busca: /\b(curso de ingl[eê]s|ingl[eê]s|espanhol|escola de idiomas|aula de|curso)\b/i },
  { id: 'infantil', nome: 'Creche e educação infantil', cnaes: ['8511200', '8512100'], osm: ['amenity=kindergarten', 'amenity=childcare'], busca: /\b(creche|ber[cç][aá]rio|escola infantil|pr[eé].escola|educa[cç][aã]o infantil)\b/i },
  { id: 'oficina', nome: 'Oficina e serviços automotivos', cnaes: ['4520001', '4520004', '4520005', '4520007', '4530703', '4530705'], osm: ['shop=car_repair', 'shop=tyres', 'amenity=car_wash', 'shop=car_parts'], busca: /\b(oficina|mec[aâ]nic|alinhamento|pneu|lava.jato|troca de [oó]leo|auto pe[cç]as|funilaria)\b/i },
  { id: 'posto', nome: 'Posto de combustível', cnaes: ['4731800'], osm: ['amenity=fuel'], busca: /\b(posto de gasolina|gasolina|etanol|diesel|combust[ií]vel|pre[cç]o da gasolina)\b/i },
  { id: 'construcao', nome: 'Material de construção', cnaes: ['4744001', '4744005', '4744099', '4741500'], osm: ['shop=hardware', 'shop=doityourself', 'shop=paint', 'shop=trade'], busca: /\b(material de constru[cç][aã]o|cimento|tijolo|ferragem|tinta|reforma|piso|porcelanato|leroy)\b/i },
  { id: 'vestuario', nome: 'Roupas e calçados', cnaes: ['4781400', '4782201'], osm: ['shop=clothes', 'shop=shoes', 'shop=boutique'], busca: /\b(roupa|vestido|cal[cç]ado|t[eê]nis|sapato|moda|renner|riachuelo|shein|camiseta)\b/i },
  { id: 'otica', nome: 'Ótica', cnaes: ['4774100'], osm: ['shop=optician'], busca: /\b([oó]tica|[oó]culos|lente de contato|oftalmolog)\b/i },
  { id: 'eletronicos', nome: 'Celular, informática e conserto', cnaes: ['4751201', '4753900', '9511800', '9512600'], osm: ['shop=mobile_phone', 'shop=computer', 'shop=electronics'], busca: /\b(celular|iphone|samsung|notebook|computador|assist[eê]ncia t[eé]cnica|conserto de celular|tela quebrada)\b/i },
  { id: 'hospedagem', nome: 'Hotel e pousada', cnaes: ['5510801', '5510802', '5590601', '5590699'], osm: ['tourism=hotel', 'tourism=guest_house', 'tourism=hostel', 'tourism=motel'], busca: /\b(hotel|pousada|hospedagem|airbnb|booking|hostel)\b/i },
  { id: 'lavanderia', nome: 'Lavanderia', cnaes: ['9601701', '9601702'], osm: ['shop=laundry', 'shop=dry_cleaning'], busca: /\b(lavanderia|lavar roupa|lava e seca)\b/i },
  { id: 'contabilidade', nome: 'Contabilidade', cnaes: ['6920601'], osm: ['office=accountant'], busca: /\b(contador|contabilidade|abrir empresa|\bmei\b|imposto de renda|declara[cç][aã]o)\b/i },
  { id: 'agro', nome: 'Insumos agropecuários', cnaes: ['4683400', '4623109', '4771704'], osm: ['shop=agrarian', 'shop=farm'], busca: /\b(adubo|fertilizante|defensivo|semente|calc[aá]rio|agropecu[aá]ria|ra[cç][aã]o para gado|insumo agr)\b/i },
  { id: 'lazer', nome: 'Lazer noturno e recreação', cnaes: ['9329801', '9329803', '9329804', '9329899'], osm: ['amenity=nightclub', 'leisure=amusement_arcade', 'leisure=playground'], busca: /\b(balada|boate|festa|sinuca|boliche|parque de divers[oõ]es|o que fazer hoje)\b/i },
];

export const RAMO = Object.fromEntries(RAMOS.map((r) => [r.id, r]));

// CNAE → ramo (um CNAE pertence a no máximo um ramo; o primeiro da lista vence).
export const RAMO_DO_CNAE = (() => {
  const m = {};
  for (const r of RAMOS) for (const c of r.cnaes) m[c] ??= r.id;
  return m;
})();

// Em quais ramos um texto (pesquisa, título, domínio, anunciante) mostra interesse.
export function ramosDoTexto(texto) {
  const t = String(texto || '');
  return RAMOS.filter((r) => r.busca.test(t)).map((r) => r.id);
}

// Vocabulário de letreiro: o que se escreve em fachada, sem acento e em maiúscula.
// Palavra de até 5 letras só vale inteira (BAR não pode casar com BARBEARIA, PET
// com PETROBRAS); as maiores valem dentro de outra, porque a leitura da foto
// costuma grudar palavras ("DIASMOTORS", "AUTOPECAS").
const LETREIRO = {
  farmacia: ['FARMACIA', 'DROGARIA', 'DROGASIL', 'DROGA', 'RAIA', 'PAGUE MENOS', 'MANIPULACAO'],
  academia: ['ACADEMIA', 'FITNESS', 'GYM', 'CROSSFIT', 'MUSCULACAO', 'PILATES'],
  pet: ['PET', 'PETSHOP', 'VETERINAR', 'AGROPET', 'BANHO E TOSA', 'RACOES'],
  padaria: ['PADARIA', 'PANIFICADORA', 'CONFEITARIA', 'PAES', 'BOLOS', 'DOCERIA'],
  mercado: ['SUPERMERCADO', 'MERCADO', 'MERCEARIA', 'ATACADAO', 'ATACADISTA', 'EMPORIO', 'MINIMERCADO'],
  acougue: ['ACOUGUE', 'CARNES', 'PEIXARIA', 'HORTIFRUTI', 'FRUTAS', 'SACOLAO', 'FRIGORIFICO'],
  restaurante: ['RESTAURANTE', 'LANCHONETE', 'LANCHES', 'PIZZARIA', 'PIZZA', 'BURGER', 'HAMBURGUER', 'ESPETINHO', 'CHURRASCARIA', 'SORVETERIA', 'ACAI', 'PASTEL', 'PASTELARIA', 'CAFE', 'CAFETERIA', 'MARMITARIA', 'SELF SERVICE', 'COZINHA'],
  bar: ['BAR', 'BOTECO', 'CHOPP', 'CHOPERIA', 'CERVEJARIA', 'BEBIDAS', 'ADEGA', 'TABACARIA'],
  beleza: ['SALAO', 'CABELEIREIRO', 'CABELEIREIRA', 'BARBEARIA', 'BARBER', 'ESTETICA', 'MANICURE', 'NAIL', 'COSMETICOS', 'PERFUMARIA', 'BELEZA', 'SOBRANCELHA'],
  odonto: ['ODONTO', 'ODONTOLOGIA', 'DENTISTA', 'ORTODONTIA', 'SORRISO', 'IMPLANTE'],
  clinica: ['CLINICA', 'MEDICO', 'MEDICA', 'FISIOTERAPIA', 'LABORATORIO', 'EXAMES', 'PSICOLOGIA', 'SAUDE', 'POLICLINICA', 'VACINA'],
  idiomas: ['INGLES', 'IDIOMAS', 'ENGLISH', 'WIZARD', 'FISK', 'CCAA', 'AUTOESCOLA', 'AUTO ESCOLA', 'CURSOS', 'CURSO'],
  infantil: ['CRECHE', 'BERCARIO', 'INFANTIL', 'KIDS', 'MATERNAL'],
  oficina: ['OFICINA', 'MECANICA', 'AUTO CENTER', 'AUTOCENTER', 'AUTOPECAS', 'AUTO PECAS', 'PNEUS', 'PNEU', 'ALINHAMENTO', 'FUNILARIA', 'REPINTURA', 'AUTOMOTIV', 'LAVA JATO', 'LAVAJATO', 'ESCAPAMENTO', 'BATERIAS', 'RETIFICA', 'MOTOPECAS', 'MOTO PECAS', 'MOTOS', 'MOTORS', 'CAMBIO', 'SUSPENSAO'],
  posto: ['POSTO', 'COMBUSTIVEIS', 'COMBUSTIVEL', 'GASOLINA', 'ETANOL', 'DIESEL', 'PETROBRAS', 'IPIRANGA', 'SHELL', 'ALE'],
  construcao: ['CONSTRUCAO', 'CONSTRUTOR', 'MATERIAIS', 'TINTAS', 'FERRAGENS', 'FERRAGISTA', 'MADEIREIRA', 'VIDRACARIA', 'PISOS', 'ACABAMENTOS', 'MARMORARIA', 'HIDRAULICA', 'ELETRICA', 'CIMENTO', 'SERRALHERIA'],
  vestuario: ['MODA', 'MODAS', 'CALCADOS', 'CONFECCOES', 'CONFECCAO', 'BOUTIQUE', 'ROUPAS', 'JEANS', 'UNIFORMES', 'LINGERIE', 'MODA INTIMA', 'SAPATARIA'],
  otica: ['OTICA', 'OCULOS', 'OPTICA'],
  eletronicos: ['CELULAR', 'CELULARES', 'INFORMATICA', 'ELETRONICOS', 'ELETRONICA', 'ASSISTENCIA TECNICA', 'CELL', 'IPHONE', 'ACESSORIOS'],
  hospedagem: ['HOTEL', 'POUSADA', 'MOTEL', 'HOSTEL', 'FLAT'],
  lavanderia: ['LAVANDERIA', 'LAVA E SECA', 'TINTURARIA'],
  contabilidade: ['CONTABILIDADE', 'CONTABIL', 'CONTADOR', 'ASSESSORIA CONTABIL'],
  agro: ['AGROPECUARIA', 'AGRO', 'SEMENTES', 'ADUBOS', 'FERTILIZANTES', 'PRODUTOS AGRO', 'CASA DA LAVOURA'],
  lazer: ['BOATE', 'BOLICHE', 'SINUCA', 'BUFFET', 'FESTAS', 'EVENTOS', 'CLUBE'],
};
const regLetreiro = Object.fromEntries(Object.entries(LETREIRO).map(([id, termos]) => {
  const curtas = termos.filter((t) => t.replace(/ /g, '').length <= 5).map((t) => t.replace(/ /g, '\\s?'));
  const longas = termos.filter((t) => t.replace(/ /g, '').length > 5).map((t) => t.replace(/ /g, '\\s?'));
  const partes = [];
  if (curtas.length) partes.push(`(?<![A-Z])(?:${curtas.join('|')})(?![A-Z])`);
  if (longas.length) partes.push(`(?:${longas.join('|')})`);
  return [id, new RegExp(partes.join('|'))];
}));
export const textoDeLetreiro = (texto) => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9\n]+/g, ' ');

// Em quais ramos o texto lido nas placas de uma foto cai.
export function ramosDaPlaca(texto) {
  const t = textoDeLetreiro(texto);
  return RAMOS.filter((r) => regLetreiro[r.id]?.test(t) || r.busca.test(t)).map((r) => r.id);
}

// Nome para comparar municípios entre IBGE e Receita: sem acento, sem pontuação, maiúsculo.
export const normalizarNome = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Conta, por ramo, os sinais de interesse. Roda no navegador (o Espelho).
export function resumirInteresse(eventos, dias) {
  const ramos = {};
  const somar = (texto, campo) => { for (const r of ramosDoTexto(texto)) { ramos[r] ??= { pesquisas: 0, visitas: 0, anuncios: 0 }; ramos[r][campo]++; } };
  for (const e of eventos) {
    if (e.tipo === 'pesquisa' || e.tipo === 'pesquisa_youtube') somar(e.termo, 'pesquisas');
    else if (e.tipo === 'navegacao') somar(`${e.dominio} ${e.titulo || ''}`, 'visitas');
    else if (e.tipo === 'anuncio_visto') somar(e.canal, 'anuncios');
  }
  return { ramos, dias: Math.max(1, Math.round(dias || 30)) };
}
