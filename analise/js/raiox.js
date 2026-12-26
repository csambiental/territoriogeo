// ---------- Raio-X do imóvel: cruzamentos automáticos e relatório em PDF ----------
// Usa só os dados já publicados no mapa (CAR, SIGEF, embargos IBAMA, alertas MapBiomas, outorgas, licenças, barragens SNISB/IAT, açudes e represas (ANA),
// microbacias e declividade). Tudo é calculado no navegador; nada é enviado para fora.
const RX = { cache: {}, ultimo: null };
const rxJSON = (arq) => (RX.cache[arq] = RX.cache[arq] || fetch(arq, { cache: 'no-cache' }).then(r => r.json()));
const rxHa = (g) => turf.area(g) / 1e4;
const rxNum = (t) => parseFloat(String(t ?? '').replace(/\./g, '').replace(',', '.')) || 0;
function rxInter(a, b) {
    try { const r = turf.intersect(a, b); if (r !== undefined) return r; } catch (e) { }
    try { return turf.intersect(turf.featureCollection([a, b])); } catch (e) {
        try { return turf.intersect(turf.buffer(a, 0), turf.buffer(b, 0)); } catch (e2) { return null; }
    }
}
const rxCaixasCruzam = (a, b) => !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
function rxSobreposicoes(alvo, feats, minHa = 0.01) {
    const bb = turf.bbox(alvo), out = [];
    for (const f of feats) {
        if (!f.geometry || f.geometry.type === 'Point') continue;
        if (f === alvo) continue;
        if (!rxCaixasCruzam(bb, turf.bbox(f))) continue;
        const i = rxInter(alvo, f);
        if (!i) continue;
        const ha = rxHa(i);
        if (ha >= minHa) out.push({ f, ha });
    }
    return out.sort((a, b) => b.ha - a.ha);
}
// ---------- titulares do grupo, licenças de terceiros e licença substituta (backlog RX-01, RX-02, RX-05) ----------
const rxNomeNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const RX_PUBLICO = /\b(PREFEITURA|MUNICIPIO|ESTADO DO PARANA|GOVERNO|SECRETARIA|DEPARTAMENTO|CAMARA MUNICIPAL|COPEL|SANEPAR|DER|DNIT|INSTITUTO AGUA E TERRA|EMATER|IDR|UNIVERSIDADE|AUTARQUIA|CONSORCIO INTERMUNICIPAL)\b/;
// palavras que não identificam um grupo (formas societárias, ramos e sobrenomes muito comuns)
const RX_STOP = new Set(('LTDA EIRELI EPP MEI SOCIEDADE ANONIMA COMERCIO INDUSTRIA AGRO AGROPECUARIA AGRICOLA AGROINDUSTRIAL SEMENTES FAZENDA FAZENDAS SITIO TRANSPORTES TRANSPORTADORA SERVICOS CEREAIS ARMAZENS ' +
    'IMPORTACAO EXPORTACAO FILHO FILHOS JUNIOR NETO SOBRINHO COOPERATIVA GRAOS POSTO POSTOS COMBUSTIVEIS GRUPO HOLDING PARTICIPACOES EMPREENDIMENTOS ADMINISTRACAO ' +
    'SILVA SANTOS OLIVEIRA SOUZA SOUSA PEREIRA LIMA FERREIRA COSTA RODRIGUES ALVES GOMES RIBEIRO MARTINS CARVALHO ALMEIDA LOPES SOARES FERNANDES VIEIRA BARBOSA ROCHA DIAS NASCIMENTO ' +
    'ANDRADE MOREIRA NUNES MARQUES MACHADO MENDES FREITAS CARDOSO RAMOS GONCALVES SANTANA TEIXEIRA CORREA BATISTA CAMPOS MIRANDA ARAUJO MORAES BORGES PINTO CAVALCANTI ' +
    'BRASIL BRASILEIRA PARANA NORTE CONSTRUTORA CONSTRUCOES CONSTRUCAO INCORPORADORA INCORPORACOES LOTEADORA IMOVEIS IMOBILIARIA DISTRIBUIDORA DISTRIBUICAO DERIVADOS PRODUTOS PETROLEO ' +
    'INFRAESTRUTURA TELECOM TELECOMUNICACOES MERCADOS MERCADO ATACADISTA VAREJISTA ALIMENTOS ALIMENTICIOS QUIMICA MATERIAIS EQUIPAMENTOS SOLUCOES ENGENHARIA CONSULTORIA GESTAO RESIDUOS LONDRINA').split(' '));
const rxTokens = s => rxNomeNorm(s).split(' ').filter(t => t.length >= 4 && !RX_STOP.has(t));
// grupo de titulares: os informados pelo analista ou, sem isso, os titulares (não públicos) das licenças dentro do imóvel + nomes da base com o mesmo sobrenome/razão
function rxTitulares(r, lista) {
    const inf = (Array.isArray(window.RX_TITULARES) ? window.RX_TITULARES : []).map(x => String(x).trim()).filter(Boolean);
    const dentro = (r.lic?.dentro || []).map(x => x.f.properties.nome).filter(Boolean);
    const base = inf.length ? inf : dentro.filter(n => !RX_PUBLICO.test(rxNomeNorm(n)));
    // palavra só identifica o grupo se for rara na base (ex.: TRIUNFO sim; BRASIL, CONSTRUTORA, DISTRIBUIDORA não)
    const df = new Map(); for (const n of new Set(lista.map(l => rxNomeNorm(l.nome)))) for (const t of new Set(rxTokens(n))) df.set(t, (df.get(t) || 0) + 1);
    const lim = Math.max(3, Math.round(df.size ? new Set(lista.map(l => rxNomeNorm(l.nome))).size * 0.002 : 3));
    const tk = new Set(base.flatMap(rxTokens).filter(t => inf.length || (df.get(t) || 0) <= lim)), exatos = new Set(base.map(rxNomeNorm));
    const doGrupo = n => { const N = rxNomeNorm(n); if (!N) return false; if (exatos.has(N)) return true; if (RX_PUBLICO.test(N)) return false; return rxTokens(n).some(t => tk.has(t)); };
    const porNorm = new Map(); for (const n of [...dentro, ...lista.map(l => l.nome)].filter(doGrupo).map(n => n.trim())) if (!porNorm.has(rxNomeNorm(n))) porNorm.set(rxNomeNorm(n), n);   // grafias da mesma razão social (S.A / S/A) viram uma linha
    const nomes = [...porNorm.values()].sort();
    return { informados: inf.length > 0, nomes, doGrupo };
}
// atividades equivalentes para reconhecer a licença que substituiu outra (lista a validar pela equipe técnica)
const RX_EQUIV = [/sement|beneficiamento de gr|armazen|secagem|silo|cereal/, /combustive|abastecimento/, /avicult|aviario|frango|\baves\b/, /suinocult|suino/, /bovinocult|confinamento|bovino|leite|ordenha/,
    /piscicult|aquicult|peixe/, /lavador|lavagem/, /irriga/, /latic/, /abate|frigor/];
const rxAtivN = s => rxNomeNorm(s).toLowerCase();
const rxClasse = a => RX_EQUIV.findIndex(re => re.test(rxAtivN(a)));
function rxSubstituta(q, lista, G) {
    const hoje = new Date(), em = rxData(q['Emissão']), a = rxAtivN(q.Atividade), cl = rxClasse(q.Atividade), doc = String(q['Nº do documento'] || '');
    const cand = lista.filter(l => G.doGrupo(l.nome) && String(l.documento || '') !== doc && (rxData(l.validade) || 0) >= hoje && (!em || (rxData(l.emissao) || 0) > em))
        .sort((x, y) => (rxData(y.emissao) || 0) - (rxData(x.emissao) || 0));
    const ex = cand.find(l => rxAtivN(l.atividade) === a);
    if (ex) return { l: ex, tipo: 'mesma' };
    const eq = cl >= 0 ? cand.find(l => rxClasse(l.atividade) === cl) : null;
    return eq ? { l: eq, tipo: 'equivalente' } : null;
}
function rxAplicarTitulares(r, lista) {
    if (!r.lic) return;
    r.titulares = rxTitulares(r, lista || []);
    const hoje = new Date();
    r.titulares.hist = (lista || []).filter(l => r.titulares.doGrupo(l.nome)).sort((a, b) => (rxData(a.emissao) || 0) - (rxData(b.emissao) || 0));
    for (const x of [...r.lic.dentro, ...r.lic.perto]) {
        const q = x.f.properties; x.terceiro = !r.titulares.doGrupo(q.nome);
        const v = rxData(q.Validade);
        if (!x.terceiro && v && v < hoje) { const sb = rxSubstituta(q, lista || [], r.titulares); if (sb) x.subst = sb; }
    }
}
const RX_PJ = /\b(LTDA|EIRELI|EPP|ME|MEI|S\s?A|CIA|COMPANHIA|COOPERATIVA|ASSOCIACAO|SINDICATO|INSTITUTO|FUNDACAO|PREFEITURA|MUNICIPIO|ESTADO|SECRETARIA|INDUSTRIA|COMERCIO|AGROPECUARIA|SEMENTES|TRANSPORTES|SERVICOS|EMPREENDIMENTOS|PARTICIPACOES|HOLDING)\b/;
const rxTipoTit = n => RX_PJ.test(rxNomeNorm(n)) ? 'pessoa jurídica (CNPJ)' : 'pessoa física (CPF)';
// quadro por titular (cada CPF/CNPJ responde pelas suas licenças): no imóvel, sem coordenada, vigentes, vencidas e pendentes
function rxPorTitular(r) {
    const T = r.titulares; if (!T || !T.hist) return [];
    const hoje = new Date(), dentro = r.lic?.dentro || [];
    return T.nomes.map(n => { const N = rxNomeNorm(n), h = T.hist.filter(l => rxNomeNorm(l.nome) === N), din = dentro.filter(x => rxNomeNorm(x.f.properties.nome) === N);
        const vig = h.filter(l => (rxData(l.validade) || 0) >= hoje), venc = din.filter(x => { const v = rxData(x.f.properties.Validade); return v && v < hoje; });
        return { nome: n, tipo: rxTipoTit(n), total: h.length, noImovel: din.length, semXY: h.filter(l => !l.no_mapa && (rxData(l.validade) || 0) >= hoje).length, vig,
            vencSem: venc.filter(x => !x.subst), vencSuc: venc.filter(x => x.subst) }; }).filter(t => t.total || t.noImovel);
}
const rxLicDoGrupo = r => (r.lic?.dentro || []).filter(x => !x.terceiro && !/substituída/.test(x.f.properties.situacao || ''));
const rxSubstTxt = (sb, x) => `${sb.l.modalidade} nº ${sb.l.documento} (${sb.l.atividade}), em nome de ${sb.l.nome}, válida até ${sb.l.validade}${sb.tipo === 'mesma' ? ' – mesma atividade' : ' – atividade equivalente'}${x && rxNomeNorm(x.f.properties.nome) !== rxNomeNorm(sb.l.nome) ? ' – OUTRO TITULAR: conferir se houve alteração de titularidade no IAT' : ''}`;
// distância (km) entre as divisas de dois polígonos – a mesma medida em todas as seções (RX-03)
function rxDistBordas(alvo, f) {
    if (turf.booleanIntersects(alvo, f)) return 0;
    const la = turf.flatten(turf.polygonToLine(alvo)).features, lf = turf.flatten(turf.polygonToLine(f)).features;
    const va = turf.explode(turf.simplify(alvo, { tolerance: 0.0001 })).features, vf = turf.explode(turf.simplify(f, { tolerance: 0.0003 })).features;
    let m = Infinity;
    for (const v of va) for (const l of lf) m = Math.min(m, turf.pointToLineDistance(v, l));
    for (const v of vf) for (const l of la) m = Math.min(m, turf.pointToLineDistance(v, l));
    return m;
}
function rxProximas(alvo, feats, raio = 10) {
    const c = turf.centroid(alvo);
    return feats.map(f => { let km; try { km = turf.booleanIntersects(alvo, f) ? 0 : Math.min(...turf.flatten(turf.polygonToLine(f)).features.map(l => turf.pointToLineDistance(c, l))); } catch (e) { km = 99; } return { f, km }; })
        .filter(x => x.km <= raio + 5).map(x => { if (x.km) { try { x.km = rxDistBordas(alvo, x.f); } catch (e) { } } return x; }).filter(x => x.km <= raio).sort((a, b) => a.km - b.km);
}
// áreas em recuperação ambiental (PRAD, Termo de Compromisso e TAC do IAT; Recooperar do Ibama), em blocos de 0,5°
async function rxRecuperacao(alvo, car) {
    const idx = await rxJSON('data/recuperacao/indice.json').catch(() => null);
    if (!idx) return null;
    const [x0, y0, x1, y1] = turf.bbox(alvo), m = 0.006, vistos = new Set(), feats = [];
    const ks = [];
    for (let i = Math.floor((x0 - m + 60) * 2); i <= Math.floor((x1 + m + 60) * 2); i++) for (let j = Math.floor((y0 - m + 30) * 2); j <= Math.floor((y1 + m + 30) * 2); j++) if (idx.blocos.includes(`${i}_${j}`)) ks.push(`${i}_${j}`);
    for (const fc of await Promise.all(ks.map(k => rxJSON(`data/recuperacao/${k}.geojson`).catch(() => ({ features: [] })))))
        for (const f of fc.features) if (!vistos.has(f.properties.id)) { vistos.add(f.properties.id); feats.push(f); }
    const sob = rxSobreposicoes(alvo, feats, 0.0001), pts = rxPontos(alvo, feats, 0.5);
    const porCar = car ? feats.filter(f => f.properties.car && f.properties.car.replace(/\W/g, '').toUpperCase() === String(car).replace(/\W/g, '').toUpperCase() && !sob.some(x => x.f === f)).map(f => ({ f, ha: 0, car: true })) : [];
    const vistosP = new Set(), unico = x => { const q = x.f.properties, k = q.protocolo ? `${q.fonte.replace(/ –.*/, '')}|${q.protocolo}` : `id${q.id}`; if (vistosP.has(k)) return false; vistosP.add(k); return true; };   // mesmo processo em mais de uma base do IAT: fica o registro com perímetro
    const dentro = [...sob, ...porCar, ...pts.dentro].filter(unico);
    return { dentro, perto: pts.perto.filter(unico), atualizado: idx.atualizado_em };
}
// autos de infração ambiental do IAT (camada pública, sem nome do autuado), em blocos de 0,25°; pontos de localização genérica já saem na origem
async function rxInfracoes(alvo) {
    const idx = await rxJSON('data/infracoes/indice.json').catch(() => null);
    if (!idx) return null;
    const [x0, y0, x1, y1] = turf.bbox(alvo), m = 0.004, ks = [];
    for (let i = Math.floor((x0 - m + 60) * 4); i <= Math.floor((x1 + m + 60) * 4); i++) for (let j = Math.floor((y0 - m + 30) * 4); j <= Math.floor((y1 + m + 30) * 4); j++) if (idx.blocos.includes(`${i}_${j}`)) ks.push(`${i}_${j}`);
    const feats = [];
    for (const fc of await Promise.all(ks.map(k => rxJSON(`data/infracoes/${k}.geojson`).catch(() => ({ features: [] }))))) feats.push(...fc.features);
    const pts = rxPontos(alvo, feats, 0.3), ord = a => a.sort((p, q) => (+(q.f.properties.ano) || 0) - (+(p.f.properties.ano) || 0));
    return { dentro: ord(pts.dentro), perto: pts.perto, atualizado: idx.atualizado_em };
}
// autos ligados ao uso da área (flora, poluição, licenciamento etc.) × autos pessoais (fauna em cativeiro, pesca, desacato), que não acompanham o imóvel
const rxInfArea = q => /flora|empreend|minera|polui|parcelamento|loteam|queima|agrot|unidades? de conserva|outorga|lixo|aterro|subst[aâ]ncia|h[ií]dric|res[ií]duo|desmat|app\b/i.test(`${q.enquadramento || ''} ${q.motivo || ''}`);
// Lei da Mata Atlântica (Lei 11.428/2006): área de aplicação e vegetação original (fitofisionomia) – IBGE/MMA 2026, 1:250.000, blocos de 0,25°
async function rxLMA(alvo) {
    const idx = await rxJSON('data/lma/indice.json').catch(() => null);
    if (!idx) return null;
    const [x0, y0, x1, y1] = turf.bbox(alvo);
    const ufs = Object.entries(idx.ufs).filter(([, b]) => !(x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3]));
    if (!ufs.length) return null;   // fora dos estados processados: não verificado
    const ks = [];
    for (let i = Math.floor((x0 + 60) * 4); i <= Math.floor((x1 + 60) * 4); i++) for (let j = Math.floor((y0 + 30) * 4); j <= Math.floor((y1 + 30) * 4); j++) if (idx.blocos.includes(`${i}_${j}`)) ks.push(`${i}_${j}`);
    // amostragem por pontos (escala do mapa 1:250.000): rápida e suficiente para enquadrar o imóvel
    const feats = [];
    for (const fc of await Promise.all(ks.map(k => rxJSON(`data/lma/${k}.geojson`).catch(() => ({ features: [] }))))) for (const f of fc.features) if (rxCaixasCruzam([x0, y0, x1, y1], f.bbox || (f.bbox = turf.bbox(f)))) feats.push(f);
    const totalHa = rxHa(alvo), lado = Math.max(0.03, Math.sqrt(totalHa / 400) / 10);   // km entre pontos (~400 pontos no imóvel)
    let pts = turf.pointGrid([x0, y0, x1, y1], lado, { units: 'kilometers', mask: alvo }).features;
    if (!pts.length) pts = [turf.pointOnFeature(alvo)];
    const cont = {};
    for (const pt of pts) { const c = pt.geometry.coordinates; const f = feats.find(f => c[0] >= f.bbox[0] && c[0] <= f.bbox[2] && c[1] >= f.bbox[1] && c[1] <= f.bbox[3] && turf.booleanPointInPolygon(pt, f)); if (f) cont[f.properties.classe] = (cont[f.properties.classe] || 0) + 1; }
    const soma = {}; for (const [k, n] of Object.entries(cont)) soma[k] = n / pts.length * totalHa;
    const total = rxHa(alvo), classes = Object.entries(soma).map(([nome, ha]) => ({ nome, ha })).sort((a, b) => b.ha - a.ha), dentro = classes.reduce((a, c) => a + c.ha, 0);
    return { classes, dentroHa: Math.min(dentro, total), foraHa: Math.max(0, total - dentro), fonte: idx.fonte };
}
const rxInfAberta = q => /lavrado|subsistente|d[ií]vida|parcelad|tramita/i.test(q.situacao || '') && !/insubsistente/i.test(q.situacao || '');
function rxInfTexto(x) { const q = x.f.properties; return `AIA ${q.auto || ''}${q.ano ? ` (${q.ano})` : ''} – ${(q.enquadramento || q.motivo || 'infração ambiental').toLowerCase()}${q.situacao ? `, ${q.situacao.toLowerCase()}` : ''}`; }
function rxRecTexto(x) { const q = x.f.properties; return `${q.tipo || q.fonte}${q.motivo ? ` (${q.motivo.toLowerCase()})` : ''}${q.situacao ? ` – ${q.situacao.toLowerCase()}` : ''}${q.data ? `, ${q.data}` : ''}`; }
// sítios arqueológicos com perímetro (IPHAN/SICG): dentro (com área sobre o imóvel) ou a até raioKm
function rxSitiosPoligono(alvo, feats, raioKm = 1) {
    const bb = turf.bbox(alvo), m = raioKm / 100, out = [];
    const ls = turf.flatten(turf.polygonToLine(alvo)).features;
    for (const f of feats) {
        if (!f.geometry || f.geometry.type === 'Point') continue;
        const b = turf.bbox(f);
        if (!rxCaixasCruzam([bb[0] - m, bb[1] - m, bb[2] + m, bb[3] + m], b)) continue;
        const c = turf.pointOnFeature(f), i = rxCaixasCruzam(bb, b) ? rxInter(alvo, f) : null;
        if (i || turf.booleanPointInPolygon(c, alvo)) { out.push({ f, km: 0, ha: i ? rxHa(i) : 0, haSitio: rxHa(f), pol: true }); continue; }
        const km = Math.min(...ls.map(l => turf.pointToLineDistance(c, l)));
        if (km <= raioKm) out.push({ f, km, ha: 0, haSitio: rxHa(f), pol: true });
    }
    return out.sort((a, b) => a.km - b.km);
}
// une os sítios em ponto (CNSA) com os perímetros (SICG): o perímetro substitui o ponto do mesmo código
function rxJuntarSitios(r) {
    if (!r.sitios || !r.sitPol) return;
    const cod = x => x.f.properties['Código IPHAN (CNSA)'] || x.f.properties.nome;
    const pol = new Map(r.sitPol.map(x => [cod(x), x]));
    const todos = [...r.sitios.dentro, ...r.sitios.perto].filter(x => !pol.has(cod(x))).concat(r.sitPol);
    r.sitios = { dentro: todos.filter(x => !x.km), perto: todos.filter(x => x.km).sort((a, b) => a.km - b.km) };
}
const rxM2 = ha => ha >= 1 ? `${rxF(ha, 2)} ha` : `${rxF(ha * 1e4, 0)} m²`;
// barragem cadastrada (ponto) a até 200 m do espelho d'água
function rxBarragemDaMassa(m, barrs) {
    const bb = turf.bbox(m), d = 0.002;
    for (const b of barrs) { const [x, y] = b.geometry.coordinates; if (x < bb[0] - d || x > bb[2] + d || y < bb[1] - d || y > bb[3] + d) continue;
        if (turf.booleanPointInPolygon(b, m)) return b;
        const arr = turf.flatten(turf.polygonToLine(m)).features;
        if (Math.min(...arr.map(l => turf.pointToLineDistance(b, l))) <= 0.2) return b; }
    return null;
}
function rxPontos(alvo, feats, raioKm = 0.5) {
    const bb = turf.bbox(alvo), m = raioKm / 100, dentro = [], perto = [];
    const ls = turf.flatten(turf.polygonToLine(alvo)).features;
    for (const f of feats) {
        if (f.geometry?.type !== 'Point') continue;
        const [x, y] = f.geometry.coordinates;
        if (x < bb[0] - m || x > bb[2] + m || y < bb[1] - m || y > bb[3] + m) continue;
        if (turf.booleanPointInPolygon(f, alvo)) { dentro.push({ f, km: 0 }); continue; }
        const km = Math.min(...ls.map(l => turf.pointToLineDistance(f, l)));
        if (km <= raioKm) perto.push({ f, km });
    }
    return { dentro, perto: perto.sort((a, b) => a.km - b.km) };
}
// declividade: lê a imagem do mapa (classes Embrapa por cor) e conta os pixels dentro do imóvel
async function rxRasterDecliv() {
    if (RX.decl) return RX.decl;
    const cfg = await rxJSON((dadosGerais.raiox || {}).declividade);
    const img = new Image(); img.src = cfg.imagem; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const [[w, n], , [e, s]] = cfg.cantos;
    RX.decl = { px: ctx.getImageData(0, 0, img.width, img.height).data, W: img.width, H: img.height, w, n, e, s };
    return RX.decl;
}
const RX_CLASSES = [['Plano (0–3%)', null], ['Suave ondulado (3–8%)', [217, 240, 163]], ['Ondulado (8–20%)', [254, 217, 118]],
    ['Forte ondulado (20–45%)', [240, 59, 32]], ['Montanhoso (> 45%)', [128, 0, 38]]];
async function rxDeclividade(alvo) {
    const r = await rxRasterDecliv(), bb = turf.bbox(alvo);
    const c0 = Math.max(0, Math.floor((bb[0] - r.w) / (r.e - r.w) * r.W)), c1 = Math.min(r.W - 1, Math.ceil((bb[2] - r.w) / (r.e - r.w) * r.W));
    const l0 = Math.max(0, Math.floor((r.n - bb[3]) / (r.n - r.s) * r.H)), l1 = Math.min(r.H - 1, Math.ceil((r.n - bb[1]) / (r.n - r.s) * r.H));
    const passo = Math.max(1, Math.round(Math.sqrt((c1 - c0 + 1) * (l1 - l0 + 1) / 40000)));
    const cont = new Array(RX_CLASSES.length).fill(0); let tot = 0;
    for (let l = l0; l <= l1; l += passo) for (let c = c0; c <= c1; c += passo) {
        const lon = r.w + (c + 0.5) / r.W * (r.e - r.w), lat = r.n - (l + 0.5) / r.H * (r.n - r.s);
        if (!turf.booleanPointInPolygon([lon, lat], alvo)) continue;
        const i = (l * r.W + c) * 4, a = r.px[i + 3];
        let k = 0;
        if (a > 0) { let melhor = 1e9; RX_CLASSES.forEach(([, cor], j) => { if (!cor) return; const d = (r.px[i] - cor[0]) ** 2 + (r.px[i + 1] - cor[1]) ** 2 + (r.px[i + 2] - cor[2]) ** 2; if (d < melhor) { melhor = d; k = j; } }); }
        cont[k]++; tot++;
    }
    return tot ? RX_CLASSES.map(([nome], j) => ({ nome, pct: cont[j] / tot * 100 })) : [];
}
// mesmo cálculo em verificar.html: SHA-256 do resumo em JSON, 16 primeiros caracteres em grupos de 4
async function rxCodigoVerif(v) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)));
    const h = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return h.slice(0, 16).match(/.{4}/g).join('-');
}
async function rxCodigo(obj) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(obj)));
    const h = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}`;
}
const RX_SIGEF = { 'Registrada': ['#2e7d32', 'Registrada em cartório'], 'Titulada, não registrada': ['#29b6f6', 'Titulada, aguardando registro'], 'Não titulada': ['#ff9800', 'Certificada no INCRA, sem registro (em processo)'] };
const rxSigefCor = (p) => (RX_SIGEF[p['Situação']] || ['#9e9e9e', p['Situação'] || 'Outra'])[0];
const rxSigefRot = (p) => (RX_SIGEF[p['Situação']] || ['#9e9e9e', p['Situação'] || 'Outra'])[1];
const rxF = (n, c = 2) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });


// ---------- resumo de pendências e adequações (base para orçamento) ----------
const rxData = (t) => { const m = String(t || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
function rxNecessidades(p, r, area, uso) {
    const N = [], add = (prior, tema, achado, adequacao) => N.push({ prior, tema, achado, adequacao });
    const sit = p.situacao || '', mf = rxNum(p['Módulos fiscais']), hoje = new Date(), em12m = new Date(hoje.getTime() + 365 * 864e5);
    // CAR
    if (sit === 'Analisado – regularização ambiental pendente') add(1, 'CAR / PRA', 'CAR analisado com regularização ambiental pendente', 'Adesão ao Programa de Regularização Ambiental (PRA) e termo de compromisso com o órgão ambiental');
    else if (sit === 'Aguardando análise' && /após revisão|atendimento da notifica/i.test(p['Condição'] || '')) add(3, 'CAR', 'Notificação do SICAR já respondida; o CAR aguarda nova análise do órgão', 'Acompanhar a nova análise no SICAR e guardar o protocolo da resposta');
    else if (sit === 'Analisado – notificação pendente') add(1, 'CAR', 'Notificação do órgão no SICAR sem resposta', 'Responder a notificação do SICAR (ajustes de perímetro, APP, Reserva Legal ou documentos)');
    else if (sit === 'Aguardando análise' || sit === 'Em análise') add(3, 'CAR', `CAR ${sit.toLowerCase()}`, 'Revisar o CAR antes da análise do órgão (perímetro, APP, Reserva Legal, uso consolidado) e retificar se necessário');
    // embargos e alertas
    r.emb.filter(x => x.f.properties['Situação'] !== 'Desembargado').forEach(x => add(1, 'Embargo IBAMA', `${x.f.properties.nome} (${rxF(x.ha, 2)} ha no imóvel)`, 'Defesa administrativa e/ou regularização do embargo, com Projeto de Recuperação de Área Degradada (PRAD) se aplicável'));
    if (r.alertas.length) add(1, 'Desmatamento', `${r.alertas.length} alerta(s) MapBiomas (${rxF(r.alertas.reduce((a, x) => a + x.ha, 0), 2)} ha)`, 'Laudo técnico do alerta (supressão autorizada, falso positivo ou infração) e, se for o caso, PRAD ou regularização da supressão');
    (r.recup?.dentro || []).forEach(x => { const q = x.f.properties; add(/pendente/i.test(q.situacao || '') ? 1 : 2, 'Recuperação ambiental', `${q.fonte}: ${rxRecTexto(x)}${x.ha ? ` – ${rxF(x.ha, 2)} ha no imóvel` : ''}${q.protocolo ? ` (protocolo ${q.protocolo})` : ''}`,
        /termo|tac/i.test(q.tipo || '') ? `Conferir o cumprimento do ${q.tipo} no prazo (${q.prazo || 'ver termo'}) e protocolar os relatórios de execução no IAT` : 'Executar o PRAD e entregar os relatórios de monitoramento ao órgão até a quitação; guardar fotos e laudos de cada etapa'); });
    (r.inf?.dentro || []).filter(x => rxInfAberta(x.f.properties)).forEach(x => { const q = x.f.properties; add(rxInfArea(q) ? 1 : 3, rxInfArea(q) ? 'Auto de infração (IAT)' : 'Auto de infração (IAT) – natureza pessoal', `${rxInfTexto(x)}${q.multa ? ` – multa de ${rxReais(q.multa)}` : ''}`,
        !rxInfArea(q) ? 'Infração de natureza pessoal (fauna, pesca ou desacato), que não grava o imóvel: confirmar com o proprietário se o auto é dele e se a multa foi quitada' : /d[ií]vida/i.test(q.situacao || '') ? 'Multa inscrita em dívida ativa: avaliar parcelamento ou conversão em serviços ambientais e regularizar a área (PRAD ou licença) para encerrar o passivo' : 'Acompanhar o processo no IAT (prazo de defesa ou recurso), avaliar conversão da multa e regularizar a causa da autuação (PRAD, licença ou autorização)'); });
    const nlma = uso.find(([k]) => /Vegetação (nativa|arbórea)/.test(k));
    if (r.lma && r.lma.dentroHa > 0.01 * (r.lma.dentroHa + r.lma.foraHa) && nlma && nlma[1] >= 1) { const fito = (r.lma.classes.find(c => !/corpo d/i.test(c.nome)) || {}).nome;
        add(3, 'Lei da Mata Atlântica', `Imóvel na área de aplicação da Lei 11.428/2006${fito ? ` (vegetação original: ${fito})` : ''}`, 'Antes de qualquer abertura de área, corte seletivo ou obra sobre vegetação nativa: laudo de caracterização do estágio sucessional e pedido de autorização no órgão ambiental; prever compensação quando exigida (art. 17)'); }
    // mineração e risco geológico
    (r.min || []).forEach(x => add(x.f.properties.grupo === 'Lavra / extração' ? 2 : 3, 'Mineração (ANM)', `${x.f.properties.Fase || 'Processo'} ${x.f.properties.Processo || ''} – ${x.f.properties.Substância || ''} (${rxF(x.ha, 2)} ha no imóvel)`,
        'Verificar o direito minerário na ANM: fase, titular, servidão e renda/indenização ao superficiário (Código de Mineração, art. 11 e 27) e licenciamento ambiental da atividade'));
    (r.risco || []).forEach(x => add(/alto/i.test(x.f.properties['Grau de risco'] || '') ? 1 : 2, 'Risco geológico (SGB)', `${x.f.properties.nome} – risco ${(x.f.properties['Grau de risco'] || '').toLowerCase()} (${x.f.properties.Processo || ''})`,
        'Avaliação geotécnica local e articulação com a Defesa Civil; seguir a intervenção sugerida pelo SGB antes de novas edificações'));
    if (r.sitios && (r.sitios.dentro.length || r.sitios.perto.length)) add(r.sitios.dentro.length ? 1 : 2, 'Patrimônio arqueológico (IPHAN)', `${r.sitios.dentro.length ? `${r.sitios.dentro.length} sítio(s) no imóvel (${r.sitios.dentro.map(x => `${x.f.properties.nome.replace('Sítio arqueológico ', '')}${x.pol ? ` – perímetro de ${rxM2(x.haSitio)}` : ' – só ponto'}`).join('; ')})` : 'Nenhum sítio no imóvel'} e ${r.sitios.perto.length} a até 1 km – ver mapa de áreas protegidas e patrimônio`,
        'Antes de obras ou do licenciamento: preencher a FCA no IPHAN e, se exigido, contratar estudo arqueológico (IN IPHAN 01/2015); não intervir no local do sítio');
    (r.ucs || []).filter(x => x.km <= 3).slice(0, 2).forEach(x => { const sb = (r.ucSob || []).find(y => y.f === x.f), pi = /prote[çc][ãa]o integral/i.test(`${x.f.properties.Grupo || ''} ${x.f.properties.Categoria || ''}`);
        add(x.km ? 2 : pi ? 1 : 2, 'Unidade de conservação', `${x.f.properties.nome} (${x.f.properties.Categoria || ''}) ${x.km ? `a ${rxF(x.km, 1)} km` : sb ? `– sobreposição de ${rxF(sb.ha, 2)} ha (${rxF(sb.ha / r.areaHa * 100, 1)}% do imóvel), ver mapa` : '– o imóvel está dentro da UC'}`,
        x.km ? 'Verificar o plano de manejo e a zona de amortecimento da UC; atividades licenciáveis podem exigir autorização do órgão gestor (Res. CONAMA 428/2010)' : pi ? 'UC de proteção integral: posse e domínio públicos (Lei 9.985/2000) – consultar o órgão gestor sobre regularização fundiária/indenização e não intervir na área sobreposta' : 'Consultar o plano de manejo e o zoneamento da UC e o órgão gestor antes de qualquer intervenção ou licenciamento na área sobreposta'); });
    (r.comun || []).slice(0, 2).forEach(x => add(x.km <= 3 ? 1 : 2, 'Comunidades tradicionais', `${x.f.properties.nome} ${x.km ? `a ${rxF(x.km, 1)} km` : (() => { const sb = (r.comSob || []).find(y => y.f === x.f); return sb ? `(sobreposição de ${rxF(sb.ha, 2)} ha – ${rxF(sb.ha / r.areaHa * 100, 1)}% do imóvel, ver mapa)` : '(sobreposição)'; })()}`,
        'Verificar no licenciamento a necessidade de manifestação da Funai (terra indígena) ou do Incra/Fundação Palmares (quilombola) – Portaria Interministerial 60/2015'));
    // Reserva Legal
    const nat = uso.find(([k]) => /Vegetação (nativa|arbórea)/.test(k));
    const pv = nat ? nat[1] : (p.veg_nativa_pct ?? null);
    if (pv !== null && pv < 20) add(mf > 4 ? 1 : 2, 'Reserva Legal', `Vegetação ${nat && /arbórea/.test(nat[0]) ? 'arbórea' : 'nativa'} de ${rxF(pv, 1)}% do imóvel (mínimo legal de 20% no PR)`,
        mf > 4 ? 'Diagnóstico de Reserva Legal: recomposição, regeneração ou compensação (CRA/doação em UC), via PRA' : 'Verificar Reserva Legal: imóveis até 4 módulos podem usar a vegetação existente em 22/07/2008 (art. 67 do Código Florestal)');
    // sobreposições
    const maior = r.car[0];
    if (maior && maior.ha >= Math.max(1, area * 0.02)) add(2, 'Sobreposição de CAR', `${rxF(maior.ha)} ha (${rxF(maior.ha / area * 100, 1)}%) sobre o CAR ${maior.f.properties.nome}`, 'Conferir divisas com o vizinho e retificar o perímetro no CAR (o próprio e/ou o do vizinho)');
    // SIGEF / INCRA
    const cobS = Math.min(area, r.sigef.reduce((a, x) => a + x.ha, 0)) / area;
    if (cobS < 0.5) add(2, 'Georreferenciamento', r.sigef.length ? `Ponto de atenção: SIGEF cobre só ${rxF(cobS * 100, 0)}% do imóvel` : 'Ponto de atenção: imóvel sem georreferenciamento certificado no SIGEF/INCRA',
        'Georreferenciamento e certificação no SIGEF/INCRA, com averbação na matrícula. Obrigatório para desmembramento, remembramento, transferência e outros atos de registro; os prazos do Decreto nº 4.449/2002 (alterado pelo Decreto nº 9.311/2018) já se encerraram para todos os tamanhos de imóvel, inclusive abaixo de 25 ha (20/11/2025)');
    const semReg = r.sigef.filter(x => x.f.properties['Situação'] && x.f.properties['Situação'] !== 'Registrada');
    if (semReg.length) add(2, 'Registro', `${semReg.length} parcela(s) SIGEF ainda sem registro em cartório`, 'Averbação/registro da certificação SIGEF na matrícula do imóvel');
    // relevo
    const mont = (r.decl[4] || {}).pct || 0;
    if (mont >= 0.5) add(2, 'Relevo / uso restrito', `${rxF(mont, 1)}% do imóvel com declividade acima de 45% (≈ 25°)`, 'Verificar uso restrito em áreas de 25° a 45° (art. 11 do Código Florestal) e APP de encostas acima de 45°; manejo conservacionista');
    else if (r.decl.slice(3).reduce((a, d) => a + d.pct, 0) >= 15) add(3, 'Conservação do solo', 'Parte relevante do imóvel em relevo forte ondulado (≥ 20%)', 'Plano de conservação do solo e da água (terraceamento, plantio em nível, cobertura)');
    // água
    const ag = [...r.agua.dentro];
    ag.forEach(x => { const v = rxData(x.f.properties.Vencimento); if (v && v < em12m) add(v < hoje ? 1 : 2, 'Outorga de água', `${x.f.properties.Interferência || 'Outorga'} nº ${x.f.properties['Portaria / declaração'] || 's/ nº'} – vence${v < hoje ? 'u' : ''} em ${x.f.properties.Vencimento}`, 'Renovação da outorga no SIGARH (IAT)'); });
    if (ag.length) {
        const tipo = x => x.f.properties.Interferência || x.f.properties.grupo || '';
        const capta = ag.filter(x => /capta|subterr|poço/i.test(tipo(x))), lanca = ag.filter(x => /lançamento/i.test(tipo(x)));
        const lst = l => l.slice(0, 6).map(x => `nº ${x.f.properties['Portaria / declaração'] || 's/ nº'} (${(x.f.properties.Interferência || 'outorga').toLowerCase()}, vence ${x.f.properties.Vencimento || '–'})`).join('; ') + (l.length > 6 ? `; e mais ${l.length - 6}` : '');
        if (capta.length) add(2, 'Outorga – monitoramento', `${capta.length} outorga(s) de uso de água no imóvel: ${lst(capta)}`,
            'Verificação in loco: hidrômetro/medidor de vazão instalado e funcionando, leituras registradas e volumes dentro do outorgado; análise da qualidade da água captada; conferir as demais condicionantes da portaria (IAT/SIGARH)');
        if (lanca.length) add(2, 'Outorga – efluentes', `${lanca.length} outorga(s) de lançamento de efluentes no imóvel: ${lst(lanca)}`,
            'Monitoramento do efluente lançado (vazão e análises laboratoriais conforme a portaria) e do corpo receptor; relatórios ao IAT');
    }
    // atividade licenciada que consome água × outorga de captação no imóvel
    const RX_AGUA = /avicult|suinocult|bovinocult|bubalinocult|ovinocult|caprinocult|equinocult|cunicult|piscicult|aquicult|carcinicult|ranicult|cria[çc][ãa]o de (animais|aves|su[íi]nos|bovinos|frangos|peixes)|confinamento|leite|latic|abate|frigor|alimentos|bebida|f[ée]cula|amido|aguardente|cacha[çc]a|destilaria|usina|curtume|irriga|viveiro|hortali|cogumel|lavagem|lavador|beneficiamento/i, RX_CAPTA = /capta|subterr|po[çc]o|insignific|uso independente/i;
    const licAgua = (r.lic?.dentro || []).filter(x => !x.terceiro && !/substituída|^Vencida$/.test(x.f.properties.situacao || '') && RX_AGUA.test(`${x.f.properties.Atividade || ''} ${x.f.properties['Atividade específica'] || ''}`));
    const captaImovel = ag.filter(x => RX_CAPTA.test(`${x.f.properties.Interferência || ''} ${x.f.properties.Documento || ''} ${x.f.properties.grupo || ''}`));
    if (licAgua.length && !captaImovel.length) add(1, 'Uso da água × licença', `Atividade licenciada com consumo de água (${[...new Set(licAgua.map(x => x.f.properties.Atividade))].slice(0, 3).join(', ')}) e nenhuma outorga de captação localizada no imóvel`,
        'Verificar a fonte de água da atividade (poço, nascente, rio, açude, rede) e regularizar no IAT/SIGARH: outorga de captação ou declaração de uso independente de outorga; instalar hidrômetro');
    else if (!ag.length) add(3, 'Uso da água', 'Nenhuma outorga do SIGARH localizada dentro do imóvel', 'Verificar em campo os usos de água (poço, captação, barragem, irrigação, dessedentação) e regularizar por outorga ou declaração de uso independente');
    r.barr.dentro.forEach(x => { const q = x.f.properties, pnsb = /^sim/i.test(q['Regulada pela PNSB'] || '');
        if (pnsb && /^n[ãa]o/i.test(q['Plano de segurança'] || '')) add(1, 'Segurança de barragem', `${q.nome}: enquadrada na PNSB e sem Plano de Segurança declarado (risco ${q.risco || 'não informado'}, DPA ${q.dpa || 'não informado'})`, 'Elaborar Plano de Segurança da Barragem, inspeções e revisão periódica (Lei 12.334/2010 e normas do IAT)');
    });
    const barrComuns = r.barr.dentro.filter(x => !(/^sim/i.test(x.f.properties['Regulada pela PNSB'] || '') && /^n[ãa]o/i.test(x.f.properties['Plano de segurança'] || '')));
    if (barrComuns.length) add(2, 'Barragem', barrComuns.length === 1 ? `${barrComuns[0].f.properties.nome} (${barrComuns[0].f.properties.Fonte || 'cadastro'}; risco ${barrComuns[0].f.properties.risco || 'não informado'}, DPA ${barrComuns[0].f.properties.dpa || 'não informado'})`
        : `${barrComuns.length} barragens cadastradas no imóvel (${barrComuns.filter(x => x.f.properties.risco === 'Alto').length} de risco alto) – ver tabela de barragens`,
        'Conferir cadastro no SNISB/IAT, outorga do barramento e obrigações de segurança de barragem (Lei 12.334/2010)');
    r.massas.filter(x => /artificial/.test(x.f.properties.grupo) && !x.barr).slice(0, 8).forEach(x => add(2, 'Açude / represa', `Espelho d'água artificial de ${x.f.properties['Área (ha)']} ha sem barragem localizada no SNISB/IAT`,
        'Verificar a regularização do barramento (outorga ou dispensa no IAT/SIGARH e cadastro no SNISB) e a APP do entorno (art. 4º, III, da Lei 12.651/2012; dispensada abaixo de 1 ha, § 4º)'));
    rxLicDoGrupo(r).filter(x => x.subst).forEach(x => add(3, 'Licença ambiental – a conferir', `[${x.f.properties.nome}] ${x.f.properties.Modalidade || 'Licença'} nº ${x.f.properties['Nº do documento'] || 's/ nº'} (${x.f.properties.Atividade || ''}) vencida em ${x.f.properties.Validade} – possível sucessora no histórico do grupo: ${rxSubstTxt(x.subst, x)}`,
        'Conferir no SGA (e com o cliente) se a licença mais recente abrange esta atividade e este local; se não, regularizar no IAT – ver histórico de licenciamento'));
    rxLicDoGrupo(r).filter(x => !x.subst).forEach(x => { const v = rxData(x.f.properties.Validade); if (v && v < em12m) add(v < hoje ? (hoje - v > 5 * 365 * 864e5 ? 3 : 1) : 2, 'Licença ambiental', `[${x.f.properties.nome}] ${x.f.properties.Modalidade || 'Licença'} nº ${x.f.properties['Nº do documento'] || 's/ nº'} (${x.f.properties.Atividade || ''}) – ${rxData(x.f.properties.Validade) < hoje ? 'vencida em' : 'vence em'} ${x.f.properties.Validade}`, (v < hoje && hoje - v > 5 * 365 * 864e5) ? 'Verificar se a atividade continua; se sim, regularizar o licenciamento no IAT (SGA)' : 'Renovação da licença ambiental no IAT (SGA)'); });
    add(3, 'Vistoria', 'Análise feita só com bases públicas', 'Vistoria de campo e conferência documental (matrícula, CCIR, ITR, CAR) para confirmar os itens acima');
    return N.sort((a, b) => a.prior - b.prior);
}
function rxResumoHtml(N) {
    const ROT = { 1: ['Alta', '#c62828'], 2: ['Média', '#ef6c00'], 3: ['Baixa / verificar', '#558b2f'] };
    const cont = [1, 2, 3].map(k => N.filter(n => n.prior === k).length);
    return `<h3>Resumo: pendências e adequações sugeridas</h3>
        <div class="rx-cob">${[1, 2, 3].map((k, i) => `<span><i style="background:${ROT[k][1]}"></i>Prioridade ${ROT[k][0].toLowerCase()}: <b>${cont[i]}</b></span>`).join('')}</div>
        <table class="rx-tab"><tr><th>Nº</th><th>Prioridade</th><th>Tema</th><th>Situação encontrada</th><th>Adequação / serviço sugerido</th></tr>
        ${N.map((n, i) => `<tr><td><b>${i + 1}</b></td><td><span class="rx-sw" style="background:${ROT[n.prior][1]}"></span>${ROT[n.prior][0]}</td><td>${esc(n.tema)}</td><td>${esc(n.achado)}</td><td>${esc(n.adequacao)}</td></tr>`).join('')}</table>
        <p class="hint">Lista indicativa para orientar o orçamento de adequação ambiental e fundiária. Itens e quantidades devem ser confirmados em vistoria.</p>`;
}

// ---------- CAR conferido ao vivo no SICAR no momento do Raio-X (situação, condição, área e perímetro) ----------
function rxSituacaoCar(cond, status) {
    const c = String(cond || '').toLowerCase();
    if (status === 'CA' || c.startsWith('cancel')) return 'Cancelado';
    if (c.startsWith('analisado, em conformidade')) return 'Analisado – em conformidade';
    if (c.includes('aguardando regulariza') || c.includes('regularização ambiental pendente')) return 'Analisado – regularização ambiental pendente';
    if (c.startsWith('analisado') && c.includes('notifica')) return 'Analisado – notificação pendente';
    if (c.startsWith('em an')) return 'Em análise';
    return 'Aguardando análise';
}
async function rxCarAoVivo(cod) {
    const q = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: `sicar:sicar_imoveis_${(String(cod).slice(0, 2) || 'pr').toLowerCase()}`, outputFormat: 'application/json', srsName: 'EPSG:4326', CQL_FILTER: `cod_imovel='${String(cod).replace(/'/g, '')}'` });
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch('https://geoserver.car.gov.br/geoserver/sicar/wfs?' + q, { signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return ((await r.json()).features || [])[0] || false; }
    finally { clearTimeout(t); }
}
const RX_CARST = { AT: 'Ativo', PE: 'Pendente', SU: 'Suspenso', CA: 'Cancelado' };
async function rxConferirCar(alvo, baseData) {
    const info = { em: new Date(), base: baseData || '', ok: false, mudou: [] };
    let v; try { v = await rxCarAoVivo(alvo.properties.nome); } catch (e) { info.erro = 'SICAR fora do ar ou sem resposta'; return { alvo, info }; }
    if (v === false) { info.erro = 'imóvel não encontrado no SICAR (pode ter sido cancelado, retificado com novo código ou excluído)'; return { alvo, info }; }
    info.ok = true;
    const vp = v.properties, p = alvo.properties, novo = { ...p };
    const sit = rxSituacaoCar(vp.condicao, vp.status_imovel), st = RX_CARST[vp.status_imovel] || vp.status_imovel || '', haN = Number(vp.area || 0);
    if (sit !== p.situacao) info.mudou.push(`situação: ${p.situacao || '–'} → ${sit}`);
    if ((vp.condicao || '') !== (p['Condição'] || '')) info.mudou.push(`condição: “${vp.condicao || '–'}”`);
    if (st && st !== p['Status do CAR']) info.mudou.push(`status: ${p['Status do CAR'] || '–'} → ${st}`);
    Object.assign(novo, { situacao: sit, 'Condição': vp.condicao || '', 'Status do CAR': st, 'Área (ha)': rxF(haN, 2), 'Módulos fiscais': rxF(Number(vp.m_fiscal || 0), 2) });
    const dt = (vp.dat_criacao || '').slice(0, 10).split('-').reverse().join('/'); if (dt) novo['Data de cadastro/atualização'] = dt;
    let geo = alvo.geometry;
    if (v.geometry) {
        const nf = { type: 'Feature', geometry: v.geometry, properties: {} }, a1 = rxHa(alvo), a2 = rxHa(nf), i = rxInter(alvo, nf), hi = i ? rxHa(i) : 0;
        const dif = a1 + a2 - 2 * hi;
        if (dif > Math.max(0.05, 0.01 * a1)) { info.mudou.push(`perímetro: ${rxF(dif, 2)} ha de diferença em relação à base (área ${rxF(a1, 2)} → ${rxF(a2, 2)} ha) – usado o perímetro atual`); info.perimetro = true; }
        geo = v.geometry;
    }
    return { alvo: { type: 'Feature', geometry: geo, properties: novo }, info };
}
// fora do PR: as bases de outorgas, licenças e PRAD do IAT não se aplicam; o órgão estadual é outro
const RX_ORGAO = { MS: 'IMASUL', MT: 'SEMA-MT', SP: 'CETESB/SP Águas', SC: 'IMA-SC', RS: 'FEPAM', GO: 'SEMAD-GO' };
function rxUF(html) {
    const uf = ((typeof dadosGerais !== 'undefined' && dadosGerais.raiox) || {}).uf;
    if (!uf || uf === 'PR') return html;
    const o = RX_ORGAO[uf] || 'órgão ambiental estadual';
    return String(html)
        .replace(/Nenhuma outorga do SIGARH localizada dentro do imóvel/g, `Outorgas estaduais de ${uf} não estão em base pública georreferenciada – consultar o ${o}`)
        .replace(/Outorgas de uso da água no imóvel \(SIGARH\)/g, `Outorgas de uso da água (${o} – consultar o órgão)`)
        .replace(/Outorgas de uso da água \(SIGARH\/IAT\)/g, `Outorgas de uso da água (${o})`)
        .replace(/SIGARH \(IAT\)|IAT\/SIGARH\/SGA|IAT\/SIGARH|SIGARH\/IAT|SIGARH/g, o)
        .replace(/SNISB\/ANA e IAT/g, 'SNISB/ANA').replace(/SNISB\/IAT/g, 'SNISB')
        .replace(/PRAD, Termo de Compromisso e TAC do IAT; Recooperar do Ibama/g, 'Recooperar do Ibama; PRA e termos estaduais: consultar o ' + o)
        .replace(/PRAD, termos de compromisso e TAC \(IAT\) e Ibama/g, 'Ibama (termos estaduais: consultar o ' + o + ')')
        .replace(/no IAT \(SGA\)/g, 'no ' + o).replace(/no IAT/g, 'no ' + o).replace(/\(IAT\)/g, '(' + o + ')');
}
async function analisarImovel(nome, alvoCustom) {
    const dlg = document.getElementById('raioxDialog'), corpo = document.getElementById('raioxCorpo');
    corpo.innerHTML = '<p class="hint">Cruzando o imóvel com as camadas do mapa…</p>'; dlg.showModal();
    try {
        const C = dadosGerais.raiox || {};
        const cars = (camadasData.imoveis || (await rxJSON(C.car))).features;
        let alvo = alvoCustom || cars.find(f => f.properties.nome === nome);
        if (!alvo) { corpo.innerHTML = '<p>Imóvel não encontrado.</p>'; return; }
        let carVivo = null;
        if (!alvoCustom && !alvo.properties.ficticio) {
            corpo.innerHTML = '<p class="hint">Conferindo a situação e o perímetro atuais do CAR no SICAR…</p>';
            const cv = await rxConferirCar(alvo, dadosGerais.atualizado_em || ''); alvo = cv.alvo; carVivo = cv.info;
            corpo.innerHTML = '<p class="hint">Cruzando o imóvel com as camadas do mapa…</p>';
        }
        // área desenhada ou importada: sem dados do CAR; o uso do solo é calculado na hora
        const p = alvoCustom ? { nome: alvo.properties.nome || 'Área informada', situacao: '', 'Status do CAR': 'Área sem CAR (desenhada ou importada)', Tipo: '' } : alvo.properties, area = rxHa(alvo);
        if (alvoCustom) nome = p.nome;
        const usoArea = alvoCustom ? await areaUsoSolo(alvo).catch(e => { console.error(e); return { uso: [], ano: '' }; }) : null;
        let [sigef, emb, alertas, outR, outU, lic, barr, mbac, mass] = await Promise.all([C.sigef, C.embargos, C.alertas, (C.outorgas || [])[0], (C.outorgas || [])[1], C.licencas, C.barragens, C.microbacias, C.massas].map(a => a ? rxJSON(a).catch(() => ({ features: [] })) : Promise.resolve({ features: [] })));
        const [minA, rskA, sitA, comA] = await Promise.all([C.mineracao, C.risco, C.sitios, C.comunidades].map(a => a ? rxJSON(a).catch(() => ({ features: [] })) : Promise.resolve({ features: [] })));
        const sitPolA = await rxJSON('data/sitios_pol_pr.geojson').catch(() => ({ features: [] }));
        const licLista = C.licencas && /licencas\.geojson$/.test(C.licencas) ? ((await rxJSON(C.licencas.replace(/licencas\.geojson$/, 'licencas.json')).catch(() => null)) || {}).licencas || [] : [];
        const [aptJ, solA, calA, ucA, logA] = await Promise.all([C.aptidao, C.solos, C.calcario, C.ucs, C.logistica].map(a => a ? rxJSON(a).catch(() => null) : Promise.resolve(null)));
        RX_DERAL = RX_DERAL || await rxJSON('data/itr/precos_deral_2026.json').catch(() => null);
        let licV = (C.licencas ? C.licencas.replace('.geojson', '_vencidas.geojson') : null) ? await rxJSON(C.licencas ? C.licencas.replace('.geojson', '_vencidas.geojson') : null).catch(() => ({ features: [] })) : { features: [] };
        let vizinhos = cars.filter(f => f.properties.situacao !== 'Cancelado' && !f.properties.ficticio && f !== alvo && (alvoCustom || f.properties.nome !== p.nome));   // o próprio imóvel não conta como vizinho (o perímetro do SICAR pode vir como cópia)
        if (p.ficticio && C.demo) {  // imóvel de exemplo: só as camadas fictícias, nada de dados reais de terceiros
            const dm = await rxJSON(C.demo), so = k => ({ features: dm.features.filter(f => f.properties.camada === k) }), vazio = { features: [] };
            vizinhos = so('car').features; sigef = so('sigef'); emb = vazio; alertas = vazio; outR = so('outorga'); outU = vazio;
            lic = so('licenca'); licV = vazio; barr = so('barragem'); mass = so('massa'); minA.features = []; rskA.features = []; sitA.features = []; comA.features = []; sitPolA.features = [];
        }
        // TerraClass (INPE/Embrapa): só existe em municípios do Cerrado e da Amazônia
        const tcF = C.terraclass ? await rxJSON(C.terraclass).catch(() => null) : null;
        const r = {
            tc: (() => {   // áreas já calculadas por imóvel no processamento; área desenhada: cruza com a camada
                const ks = Object.keys(p).filter(k => /^TerraClass \d{4} – .* \(ha\)$/.test(k));
                if (ks.length) return ks.map(k => ({ classe: k.replace(/^TerraClass \d{4} – /, '').replace(/ \(ha\)$/, ''), ha: Number(p[k]) || 0, fonte: (tcF && tcF.features[0] && tcF.features[0].properties.Fonte) || 'TerraClass ' + k.match(/\d{4}/)[0] })).sort((a, b) => b.ha - a.ha);
                return tcF ? rxSobreposicoes(alvo, tcF.features, 0.01).map(x => ({ classe: x.f.properties.classe, ha: x.ha, fonte: x.f.properties.Fonte })) : null;
            })(),
            car: rxSobreposicoes(alvo, vizinhos, 0.05),
            // parcela vizinha que só encosta na divisa (faixa de poucos centímetros) não conta como sobreposição
            sigef: rxSobreposicoes(alvo, sigef.features, 0.05).filter(x => x.ha >= 0.5 || x.ha >= 0.5 * rxHa(x.f)),
            emb: rxSobreposicoes(alvo, emb.features, 0.0001),
            alertas: Object.values(rxSobreposicoes(alvo, alertas.features, 0.0001).reduce((m, x) => { const k = x.f.properties.nome; if (!m[k] || m[k].ha < x.ha) m[k] = x; return m; }, {})),
            agua: rxPontos(alvo, [...outR.features, ...outU.features]),
            lic: rxPontos(alvo, lic.features.concat(licV.features)),
            barr: rxPontos(alvo, barr.features),
            massas: rxSobreposicoes(alvo, mass.features, 0.01).map(x => ({ ...x, barr: rxBarragemDaMassa(x.f, barr.features) })),
            min: rxSobreposicoes(alvo, minA.features, 0.0001),
            risco: rxSobreposicoes(alvo, rskA.features, 0.0001),
            riscoMapeado: !!(rskA.mapeado || rskA.features.length),
            sitios: rxPontos(alvo, sitA.features, 1),
            sitPol: rxSitiosPoligono(alvo, sitPolA.features, 1),
            comSob: rxSobreposicoes(alvo, comA.features, 0.0001),
            comun: rxProximas(alvo, comA.features),
            recup: p.ficticio ? { dentro: [], perto: [] } : await rxRecuperacao(alvo, alvoCustom ? '' : p.nome).catch(e => { console.error(e); return null; }),
            lma: p.ficticio ? null : await rxLMA(alvo).catch(e => { console.error(e); return null; }),
            inf: p.ficticio || (C.uf && C.uf !== 'PR') ? { dentro: [], perto: [] } : await rxInfracoes(alvo).catch(e => { console.error(e); return null; }),
            decl: await rxDeclividade(alvo).catch(() => []),
            clima: aptJ && aptJ.clima || null, fontesApt: aptJ && aptJ.fontes || {},
            solos: solA ? Object.values(rxSobreposicoes(alvo, solA.features, 0.0001).reduce((m, x) => { const k = x.f.properties.legenda || x.f.properties.nom_unidad || 'Solo'; (m[k] = m[k] || { f: x.f, ha: 0 }).ha += x.ha; return m; }, {})).sort((a, b) => b.ha - a.ha) : null,
            calc: calA ? (() => { const c = turf.centroid(alvo); return calA.features.filter(f => /calc[áa]rio|dolom|calcita/i.test(f.properties.Substância || '') && !/garimp/i.test(f.properties.Fase || '')).map(f => ({ f, km: turf.distance(c, f, { units: 'kilometers' }) })).sort((a, b) => a.km - b.km); })() : null,
            log: logA ? rxLogistica(alvo, logA.features) : null,
            ucs: ucA ? rxProximas(alvo, ucA.features) : null,
            ucSob: ucA ? rxSobreposicoes(alvo, ucA.features, 0.0001) : null,
            mbac: mbac.features.filter(m => rxCaixasCruzam(turf.bbox(m), turf.bbox(alvo)) && turf.booleanPointInPolygon(turf.pointOnFeature(alvo), m)).map(m => m.properties.nome || m.properties.rio).slice(0, 1)
        };
        rxJuntarSitios(r); r.areaHa = area; r.carVivo = carVivo;
        if (!p.ficticio) rxAplicarTitulares(r, licLista);
        const uso = usoArea ? usoArea.uso : Object.keys(p).filter(k => /^(MapBiomas|Uso do solo) \d{4} – /.test(k)).map(k => [k.replace(/^(MapBiomas|Uso do solo) \d{4} – /, '').replace(' (%)', ''), rxNum(p[k])]).sort((a, b) => b[1] - a[1]);
        const pend = Object.keys(p).filter(k => /^Pendência \d+$/.test(k)).map(k => p[k]).filter(t => !/Comunidade tradicional|Unidade de conserva|georreferenciamento|SIGEF|Embargo|Alerta|arqueol|minera|risco geol/i.test(t));
        const sobreCar = r.car.reduce((s, x) => s + x.ha, 0), sobreSigef = r.sigef.reduce((s, x) => s + x.ha, 0);
        const quando = new Date();
        const codigo = await rxCodigo({ nome, r: { car: r.car.map(x => [x.f.properties.nome, x.ha.toFixed(3)]), sigef: r.sigef.map(x => [x.f.properties['Parcela SIGEF'], x.ha.toFixed(3)]), emb: r.emb.length, al: r.alertas.length, decl: r.decl.map(d => d.pct.toFixed(1)) }, dados: dadosGerais.atualizado_em, quando: quando.toISOString() });
        // alertas resumidos em semáforo
        const flags = [];
        if (r.emb.length) flags.push(['vermelho', `${r.emb.length} área(s) embargada(s) pelo IBAMA dentro do imóvel`]);
        if (r.alertas.length) flags.push(['vermelho', `${r.alertas.length} alerta(s) de desmatamento MapBiomas dentro do imóvel`]);
        const maiorCar = r.car.length ? r.car[0].ha : 0;
        if (alvoCustom) flags.push(r.car.length ? ['verde', `Área coberta por ${r.car.length} imóvel(is) do CAR – o maior cobre ${rxF(maiorCar / area * 100, 0)}% da área`] : ['amarelo', 'Nenhum imóvel do CAR cobre esta área']);
        else if (maiorCar >= Math.max(1, area * 0.02)) flags.push(['amarelo', `Sobreposição relevante com outro CAR: ${rxF(maiorCar)} ha (${rxF(maiorCar / area * 100, 1)}% do imóvel)`]);
        else if (r.car.length) flags.push(['verde', `Só pequenas sobreposições nas divisas (${rxF(sobreCar)} ha com ${r.car.length} CAR vizinho(s)) – provável diferença de traçado`]);
        if (r.sigef.length && sobreSigef < area * 0.5) flags.push(['amarelo', `Parcelas SIGEF cobrem só ${rxF(sobreSigef / area * 100, 0)}% do imóvel`]);
        if (!r.sigef.length) flags.push(['amarelo', 'Imóvel sem georreferenciamento certificado no SIGEF/INCRA']);
        const forte = r.decl.slice(3).reduce((s, d) => s + d.pct, 0);
        if (forte >= 10) flags.push(['amarelo', `${rxF(forte, 0)}% do imóvel em relevo forte ondulado ou mais (≥ 20%)`]);
        { const hj = new Date(), dt = v => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
          const no = x => `nº ${x.f.properties['Portaria / declaração'] || 's/ nº'} (${x.f.properties.Vencimento || 'sem data'})`;
          const ags = r.agua.dentro, venc = ags.filter(x => dt(x.f.properties.Vencimento) && dt(x.f.properties.Vencimento) < hj),
                breve = ags.filter(x => { const d = dt(x.f.properties.Vencimento); return d && d >= hj && (d - hj) / 864e5 <= 180; });
          if (venc.length) flags.push(['vermelho', `Outorga(s) vencida(s) no imóvel: ${venc.slice(0, 4).map(no).join('; ')}${venc.length > 4 ? ' …' : ''}`]);
          if (breve.length) flags.push(['amarelo', `Outorga(s) vencendo em até 6 meses: ${breve.slice(0, 4).map(no).join('; ')}${breve.length > 4 ? ' …' : ''}`]);
          const ok = ags.filter(x => !venc.includes(x) && !breve.includes(x));
          if (ok.length) flags.push(['verde', `${ok.length} outorga(s) vigente(s) no imóvel: ${ok.slice(0, 4).map(no).join('; ')}${ok.length > 4 ? ' …' : ''}`]); }
        { const RXA = /avicult|suinocult|bovinocult|bubalinocult|ovinocult|caprinocult|equinocult|cunicult|piscicult|aquicult|carcinicult|ranicult|cria[çc][ãa]o de (animais|aves|su[íi]nos|bovinos|frangos|peixes)|confinamento|leite|latic|abate|frigor|alimentos|bebida|f[ée]cula|amido|aguardente|cacha[çc]a|destilaria|usina|curtume|irriga|viveiro|hortali|cogumel|lavagem|lavador|beneficiamento/i, RXC = /capta|subterr|po[çc]o|insignific|uso independente/i;
          const la = (r.lic?.dentro || []).filter(x => !x.terceiro && !/substituída|^Vencida$/.test(x.f.properties.situacao || '') && RXA.test(`${x.f.properties.Atividade || ''} ${x.f.properties['Atividade específica'] || ''}`));
          if (la.length && !r.agua.dentro.some(x => RXC.test(`${x.f.properties.Interferência || ''} ${x.f.properties.Documento || ''} ${x.f.properties.grupo || ''}`)))
              flags.push(['amarelo', `Atividade licenciada com consumo de água (${la[0].f.properties.Atividade}) sem outorga de captação localizada no imóvel`]); }
        { const lav = r.min.filter(x => x.f.properties.grupo === 'Lavra / extração'), pes = r.min.filter(x => x.f.properties.grupo !== 'Lavra / extração');
          const d = l => l.slice(0, 3).map(x => `${x.f.properties.Processo} – ${(x.f.properties.Substância || '').toLowerCase()}`).join('; ') + (l.length > 3 ? ' …' : '');
          if (lav.length) flags.push(['amarelo', `${lav.length} direito(s) de lavra/extração mineral (ANM) sobre o imóvel: ${d(lav)}`]);
          if (pes.length) flags.push(['amarelo', `${pes.length} processo(s) minerário(s) de pesquisa ou em disponibilidade (ANM) sobre o imóvel: ${d(pes)}`]); }
        if (r.sitios.dentro.length) flags.push(['vermelho', `${r.sitios.dentro.length} sítio(s) arqueológico(s) cadastrado(s) no IPHAN dentro do imóvel`]);
        if (r.sitios.perto.length) flags.push(['amarelo', `${r.sitios.perto.length} sítio(s) arqueológico(s) do IPHAN a até 1 km do imóvel (o mais próximo a ${rxF(r.sitios.perto[0].km * 1000, 0)} m)`]);
        if (r.recup && r.recup.dentro.length) { const pend = r.recup.dentro.filter(x => /pendente/i.test(x.f.properties.situacao || ''));
          flags.push([pend.length ? 'vermelho' : 'amarelo', `${r.recup.dentro.length} registro(s) de recuperação ambiental no imóvel (PRAD, termo de compromisso, TAC ou Ibama): ${r.recup.dentro.slice(0, 3).map(rxRecTexto).join('; ')}${r.recup.dentro.length > 3 ? ' …' : ''}`]); }
        else if (r.recup && r.recup.perto.length) flags.push(['amarelo', `${r.recup.perto.length} registro(s) de recuperação ambiental a até 500 m do imóvel (o mais próximo a ${rxF(r.recup.perto[0].km * 1000, 0)} m) – conferir se é deste imóvel`]);
        if (r.inf && r.inf.dentro.length) { const ab = r.inf.dentro.filter(x => rxInfAberta(x.f.properties)), abA = ab.filter(x => rxInfArea(x.f.properties));
          flags.push([abA.length ? 'vermelho' : 'amarelo', `${r.inf.dentro.length} auto(s) de infração ambiental do IAT com ponto dentro do imóvel${ab.length ? ` – ${ab.length} em aberto (lavrado, mantido ou em dívida ativa)` : ' – todos encerrados (pagos ou anulados)'}: ${r.inf.dentro.slice(0, 3).map(rxInfTexto).join('; ')}${r.inf.dentro.length > 3 ? ' …' : ''}`]); }
        else if (r.inf && r.inf.perto.length) flags.push(['amarelo', `${r.inf.perto.length} auto(s) de infração ambiental do IAT a até 300 m do imóvel (o mais próximo a ${rxF(r.inf.perto[0].km * 1000, 0)} m) – o ponto é aproximado; conferir se é deste imóvel`]);
        if (r.comun.length) flags.push([r.comun[0].km <= 3 ? 'vermelho' : 'amarelo', r.comun.map(x => `${x.f.properties.nome} ${x.km ? `a ${rxF(x.km, 1)} km` : '(sobreposição)'}`).slice(0, 2).join('; ') + ' – comunidade tradicional a menos de 10 km']);
        if (r.risco.length) { const g = [...new Set(r.risco.map(x => (x.f.properties['Grau de risco'] || '').toLowerCase()))].join(', ');
          flags.push([/alto/.test(g) ? 'vermelho' : 'amarelo', `${r.risco.length} setor(es) de risco geológico mapeado(s) pelo SGB no imóvel (risco ${g})`]); }
        const barrAlto = r.barr.dentro.filter(x => x.f.properties.risco === 'Alto');
        if (barrAlto.length) flags.push(['amarelo', `${barrAlto.length} barragem(ns) com categoria de risco ALTO dentro do imóvel`]);
        const acSem = r.massas.filter(x => /artificial/.test(x.f.properties.grupo) && !x.barr);
        if (acSem.length) flags.push(['amarelo', `${acSem.length} açude(s)/represa(s) no imóvel sem barragem localizada no SNISB/IAT`]);
        if (!flags.some(f => f[0] !== 'verde')) flags.unshift(['verde', 'Nenhuma restrição encontrada nas camadas consultadas']);
        const tab = (cab, linhas) => linhas.length ? `<table class="rx-tab"><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${linhas.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>` : '<p class="hint">Nada encontrado.</p>';
        const coord = (f) => { const [lo, la] = f.geometry.coordinates; return `<span class="mono">${la.toFixed(5)}, ${lo.toFixed(5)}</span><br><a href="https://www.google.com/maps?q=${la.toFixed(6)},${lo.toFixed(6)}" target="_blank" rel="noopener">ver no Google Maps ↗</a>`; };
        let nPt = 0; const pontosFoto = [];
        const pts = (o, campo, tipo) => [...o.dentro, ...o.perto].slice(0, 12).map(x => { nPt++; pontosFoto.push({ n: nPt, tipo, c: x.f.geometry.coordinates });
            return [`<b>${nPt}</b>`, esc(x.f.properties.nome || ''), esc(x.f.properties[campo] || x.f.properties.grupo || ''), x.km ? `a ${rxF(x.km * 1000, 0)} m` : 'dentro', coord(x.f)]; });
        const B = {};
        B.tc = r.tc && r.tc.length ? `<h3>Uso da terra – ${esc(r.tc[0].fonte || 'TerraClass')}</h3><p class="hint">O TerraClass separa a vegetação primária (nunca desmatada) da secundária (regeneração em área já aberta), dado útil para área consolidada, PRA e defesa de alertas.</p>${tab(['Classe', 'ha no imóvel', '% do imóvel'], r.tc.map(x => [esc(x.classe), rxF(x.ha, 1), rxF(x.ha / area * 100, 1) + '%']))}` : '';
        B.uso = tab(['Classe', '% do imóvel', 'ha (aprox.)'], uso.map(([k, v]) => [esc(k), rxF(v, 1) + '%', rxF(v / 100 * area, 1)]));
        B.usoFonte = usoArea ? `cobertura ${esc(usoArea.ano)}, calculada sobre a área` : esc(((Object.keys(p).find(k => /^(MapBiomas|Uso do solo) \d{4}/.test(k)) || '').match(/^(MapBiomas \d{4}|Uso do solo \d{4})/) || [''])[0].replace('Uso do solo', 'Esri/Impact Observatory'));
        B.decl = tab(['Classe de relevo', '% do imóvel', 'ha (aprox.)'], r.decl.filter(d => d.pct >= 0.05).map(d => [d.nome, rxF(d.pct, 1) + '%', rxF(d.pct / 100 * area, 1)]));
        B.car = tab(['Nº', 'CAR', 'Situação', 'Sobreposição (ha)', '% do imóvel'], r.car.slice(0, 15).map((x, i) => [`<b>${i + 1}</b>`, `<span class="mono">${esc(x.f.properties.nome)}</span>`, esc(x.f.properties.situacao || ''), rxF(x.ha), (x.ha / area * 100 < 0.1 ? '< 0,1%' : rxF(x.ha / area * 100, 1) + '%')]));
        B.sigefCob = (() => { const cob = {}; r.sigef.forEach(x => { const k = rxSigefRot(x.f.properties); cob[k] = (cob[k] || [rxSigefCor(x.f.properties), 0]); cob[k][1] += x.ha; });
                const tot = Math.min(area, r.sigef.reduce((a, x) => a + x.ha, 0));
                return `<div class="rx-cob">${Object.entries(cob).map(([k, [c, ha]]) => `<span><i style="background:${c}"></i>${esc(k)}: <b>${rxF(Math.min(ha, area) / area * 100, 1)}%</b> (${rxF(ha, 1)} ha)</span>`).join('')}
                  <span><i style="background:#fff;border:1px solid #999"></i>Sem SIGEF: <b>${rxF(Math.max(0, area - tot) / area * 100, 1)}%</b></span></div>`; })();
        B.sigef = tab(['Nº', 'Parcela', 'Matrícula', 'Situação no registro', 'Sobre o imóvel (ha)'], r.sigef.slice(0, 15).map((x, i) => [`<b>${i + 1}</b>`, esc(x.f.properties.nome || ''), esc(x.f.properties['Matrícula / registro'] || ''), `<span class="rx-sw" style="background:${rxSigefCor(x.f.properties)}"></span>${esc(rxSigefRot(x.f.properties))}`, rxF(x.ha)]));
        B.min = tab(['Processo', 'Fase', 'Substância', 'Uso', 'Titular', 'No imóvel (ha)'], r.min.map(x => [esc(x.f.properties.Processo || ''), esc(x.f.properties.Fase || ''), esc(x.f.properties.Substância || ''), esc(x.f.properties.Uso || ''), esc(x.f.properties.Titular || ''), rxF(x.ha, 2)]));
        B.risco = r.risco.length ? tab(['Setor', 'Grau de risco', 'Processo', 'Local', 'Mapeado em', 'Intervenção sugerida'], r.risco.map(x => [esc(x.f.properties.nome || ''), esc(x.f.properties['Grau de risco'] || ''), esc(x.f.properties.Processo || ''), esc(x.f.properties.Local || ''), esc(x.f.properties['Mapeado em'] || ''), esc(x.f.properties['Intervenção sugerida'] || '')]))
            : `<p class="hint">${r.riscoMapeado ? 'Nenhum setor de risco do SGB no imóvel.' : 'Município ainda não mapeado pelo SGB na setorização de risco – ausência de setor não significa ausência de risco.'}</p>`;
        B.sitios = (() => { const l = [...r.sitios.dentro, ...r.sitios.perto]; return l.length ? tab(['Sítio', 'Código IPHAN (CNSA)', 'Perímetro no IPHAN', 'Situação'], l.slice(0, 15).map(x => [esc(x.f.properties.nome.replace('Sítio arqueológico ', '')), esc(x.f.properties['Código IPHAN (CNSA)'] || ''), x.pol ? rxM2(x.haSitio) : 'só ponto (sem perímetro)', x.km ? `a ${rxF(x.km * 1000, 0)} m do imóvel` : `<b style="color:#c62828">dentro do imóvel${x.pol && x.ha ? ` (${rxM2(x.ha)})` : ''}</b>`])) : '<p class="hint">Nenhum sítio arqueológico cadastrado no IPHAN no imóvel ou a até 1 km.</p>'; })();
        B.comun = r.comun.length ? tab(['Área', 'Tipo', 'Situação / processo', 'Distância'], r.comun.map(x => [esc(x.f.properties.nome), esc(x.f.properties.grupo || ''), esc(x.f.properties['Situação'] || x.f.properties.Processo || ''), x.km ? `${rxF(x.km, 1)} km` : (() => { const sb = (r.comSob || []).find(y => y.f === x.f); return `<b style="color:#c62828">sobreposição${sb ? `: ${rxF(sb.ha, 2)} ha (${rxF(sb.ha / area * 100, 1)}%)` : ''}</b>`; })()])) : '<p class="hint">Nenhuma terra indígena ou território quilombola a menos de 10 km.</p>';
        B.apt = rxAptidaoHtml(r, area, tab);
        B.log = rxLogisticaHtml(r, tab);
        B.ucs = r.ucs && r.ucs.length ? tab(['Unidade de conservação', 'Categoria', 'Grupo', 'Esfera', 'Distância'], r.ucs.map(x => [esc(x.f.properties.nome || ''), esc(x.f.properties.Categoria || ''), esc(x.f.properties.Grupo || ''), esc(x.f.properties.Esfera || ''), x.km ? `${rxF(x.km, 1)} km` : (() => { const sb = (r.ucSob || []).find(y => y.f === x.f); return `<b style="color:#c62828">sobreposição${sb ? `: ${rxF(sb.ha, 2)} ha (${rxF(sb.ha / area * 100, 1)}%)` : ''}</b>`; })()])) : '<p class="hint">Nenhuma unidade de conservação a menos de 10 km.</p>';
        B.prot = rxProtegidasHtml(r, tab);
        B.emb = tab(['Embargo', 'Situação', 'Data', 'Dentro do imóvel (ha)'], r.emb.map(x => [esc(x.f.properties.nome), esc(x.f.properties['Situação'] || ''), esc(x.f.properties['Data do embargo'] || ''), rxF(x.ha, 3)]));
        B.inf = r.inf === null ? '<p class="hint">Base não carregada.</p>' : !(r.inf.dentro.length + r.inf.perto.length) ? '<p class="hint">Nenhum auto de infração do IAT com ponto no imóvel ou a até 300 m.</p>' : tab(['Auto (ano)', 'Enquadramento / descrição', 'Situação', 'Multa', 'Local'], [...r.inf.dentro, ...r.inf.perto].slice(0, 15).map(x => { const q = x.f.properties; return [`<b>${esc(q.auto || '–')}</b><br><span class="hint">${esc(q.data || q.ano || '')}</span>`, `<b>${esc(q.enquadramento || q.motivo || '')}</b><br><span class="hint">${esc((q.descricao || '').slice(0, 220))}</span>`, esc(q.situacao || ''), q.multa ? rxF(q.multa, 2).replace(/^/, 'R$ ') : '–', x.km ? `a ${rxF(x.km * 1000, 0)} m` : 'ponto dentro']; })) + '<p class="hint">Fonte: IAT – autos de infração ambiental (consulta pública). O ponto do auto é o informado pelo fiscal e pode ser aproximado; a camada não traz o nome do autuado, por isso autos a até 300 m são listados para conferência.</p>';
        B.recup = r.recup === null ? '<p class="hint">Base não carregada.</p>' : tab(['Registro', 'Motivo / local', 'Situação', 'Data', 'Área', 'No imóvel', 'Documento'], [...r.recup.dentro, ...r.recup.perto].slice(0, 15).map(x => { const q = x.f.properties; return [`<b>${esc(q.tipo || '')}</b><br><span class="hint">${esc(q.fonte || '')}${q.protocolo ? ` · ${esc(q.protocolo)}` : ''}</span>`, esc([q.motivo, q.local, q.metodo].filter(Boolean).join(' · ')), esc(q.situacao || ''), esc(q.data || ''), q.ha ? `${rxF(q.ha, 2)} ha` : '–', x.car ? 'mesmo nº de CAR' : x.km ? `a ${rxF(x.km * 1000, 0)} m` : x.ha ? `${rxF(x.ha, 2)} ha` : 'ponto dentro', /^https:\/\//.test(q.doc || '') ? `<a href="${esc(q.doc)}" target="_blank" rel="noopener">abrir</a>` : '–']; }));
        B.alertas = tab(['Alerta', 'Detectado em', 'Vetor', 'Dentro do imóvel (ha)'], r.alertas.map(x => [(c => c ? `<a href="https://plataforma.alerta.mapbiomas.org/alerta/${encodeURIComponent(c)}" target="_blank" rel="noopener">${esc(x.f.properties.nome)} – laudo com imagens antes e depois ↗</a>` : esc(x.f.properties.nome))(String(x.f.properties['Código do alerta'] || '').replace(/\D/g, '')), esc(x.f.properties['Detectado em'] || ''), esc(x.f.properties['Vetor'] || ''), rxF(x.ha, 2)]));
        B.outorgas = (() => { const lista = [...r.agua.dentro, ...r.agua.perto].slice(0, 12), linhas = pts(r.agua, 'Interferência', 'agua'), hoje = new Date();
                const venc = q => { const v = q.Vencimento || q['Validade'] || ''; const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v); if (!v) return '–';
                    if (!m) return esc(v); const d = new Date(+m[3], m[2] - 1, +m[1]), dias = (d - hoje) / 864e5;
                    return dias < 0 ? `<b style="color:#c62828">${esc(v)}<br>vencida</b>` : dias <= 180 ? `<b style="color:#e65100">${esc(v)}<br>vence em ${Math.ceil(dias)} dias</b>` : esc(v); };
                return tab(['Nº', 'Titular (SIGARH)', 'Tipo', 'Nº da outorga / declaração', 'Vencimento', 'Posição', 'Coordenadas (lat, long – SIRGAS 2000)'], linhas.map((l, i) => { const q = lista[i].f.properties;
                    return [l[0], l[1], l[2], `<span class="mono">${esc(q['Portaria / declaração'] || '–')}</span>${q.Documento ? `<br><span class="hint">${esc(q.Documento)}${q['Situação'] ? ' · ' + esc(q['Situação']) : ''}</span>` : ''}`, venc(q), l[3], l[4]]; })); })();
        B.licencas = C.licencas === null ? '' : (() => { if (!r.lic) return '<p class="hint">Camada de licenças não disponível neste município.</p>'; const lista = [...r.lic.dentro, ...r.lic.perto].slice(0, 12), linhas = pts(r.lic, 'Atividade', 'lic'), hoje = new Date();
                const venc = (q, x) => { const v = q.Validade || ''; const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v); if (!v) return '–'; if (!m) return esc(v); const d = new Date(+m[3], m[2] - 1, +m[1]), dias = (d - hoje) / 864e5;
                    if (dias < 0 && x.subst) return `<b style="color:#c62828">${esc(v)} – vencida</b><br><b style="color:#e65100">possível sucessora: ${esc(x.subst.l.modalidade)} nº ${esc(x.subst.l.documento)} até ${esc(x.subst.l.validade)}</b>${rxNomeNorm(x.subst.l.nome) !== rxNomeNorm(q.nome) ? `<br><span style="color:#c62828">em nome de outro titular (${esc(x.subst.l.nome)})</span>` : ''}<br><span class="hint">${x.subst.tipo === 'mesma' ? 'mesma atividade' : 'atividade equivalente'} – a conferir</span>`;
                    return dias < 0 ? `<b style="color:#c62828">${esc(v)}<br>vencida</b>` : dias <= 180 ? `<b style="color:#e65100">${esc(v)}<br>vence em ${Math.ceil(dias)} dias</b>` : esc(v); };
                const linha = (l, i) => { const x = lista[i], q = x.f.properties;
                    return [l[0], l[1], l[2] + (q['Atividade específica'] && q['Atividade específica'] !== q.Atividade ? `<br><span class="hint">${esc(q['Atividade específica'])}</span>` : ''),
                        `${esc(q.Modalidade || '')}<br><span class="mono">nº ${esc(q['Nº do documento'] || '–')}</span>${q.link ? `<br><a href="${esc(q.link)}" target="_blank" rel="noopener">licença no SGA (PDF) ↗</a>` : ''}`, x.terceiro ? esc(q.Validade || '–') : venc(q, x), l[3], l[4]]; };
                const cab = ['Nº', 'Titular (SGA)', 'Atividade', 'Modalidade e nº do documento', 'Validade', 'Posição', 'Coordenadas (lat, long)'];
                const idx = linhas.map((l, i) => i), gr = idx.filter(i => !lista[i].terceiro && !lista[i].km), ent = idx.filter(i => lista[i].terceiro || lista[i].km);
                // licenças do mesmo grupo que existem só no SGA (sem coordenada) e estão vigentes
                const hist = (r.titulares || {}).hist || [];
                const sit = l => { const v = rxData(l.validade); return !v ? esc(l.situacao || '–') : v >= hoje ? '<b style="color:#2e7d32">vigente</b>' : /substitu/.test(l.situacao || '') ? 'vencida – há licença posterior da mesma atividade' : 'vencida'; };
                const T = r.titulares;
                const aviso = T && T.nomes.length ? `<p class="hint">Titulares agrupados para análise: <b>${T.nomes.map(esc).join('; ')}</b> – ${T.informados ? 'informados pelo analista' : 'sugeridos automaticamente pela semelhança de nome'}; confirmar na Fase 2.</p>` : '';
                const PT = rxPorTitular(r);
                const quadro = PT.length ? `<h4>Situação por titular (cada CPF/CNPJ responde pelas suas licenças)</h4>${tab(['Titular (SGA)', 'Tipo', 'Licenças no imóvel', 'Vigentes no município', 'Vencidas no imóvel', 'Atividades vigentes'], PT.map(t => [`<b>${esc(t.nome)}</b>`, t.tipo, String(t.noImovel),
                    `${t.vig.length}${t.semXY ? `<br><span class="hint">${t.semXY} sem coordenada no IAT</span>` : ''}`,
                    t.vencSem.length || t.vencSuc.length ? `${t.vencSem.length ? `<b style="color:#c62828">${t.vencSem.length} sem sucessora</b>` : ''}${t.vencSem.length && t.vencSuc.length ? '<br>' : ''}${t.vencSuc.length ? `<span style="color:#e65100">${t.vencSuc.length} com possível sucessora (a conferir)</span>` : ''}` : '–',
                    t.vig.length ? esc([...new Set(t.vig.map(l => `${l.atividade} (${l.modalidade} ${l.documento})`))].join('; ')) : '<span class="hint">nenhuma</span>']))}<p class="hint">O número do CPF/CNPJ não é exibido. Uma licença vale para o titular em nome de quem foi emitida: atividade de um titular não fica coberta por licença de outro do mesmo grupo sem alteração de titularidade no IAT.</p>` : '';
                return `${aviso}${quadro}<h4>Do titular / grupo – no imóvel</h4>${gr.length ? tab(cab, gr.map(i => linha(linhas[i], i))) : '<p class="hint">Nenhuma licença do titular/grupo com coordenada dentro do imóvel.</p>'}${hist.length ? `<h4>Histórico de licenciamento do titular / grupo (${hist.length} registro(s) no SGA/SIA) – a conferir</h4><p class="hint">Todas as licenças dos titulares agrupados no município, separadas por titular e em ordem de emissão, inclusive as sem coordenada no IAT. Serve para resgatar a trajetória do licenciamento; a relação entre elas (sucessão, ampliação, outro local) precisa ser conferida nos documentos.</p>${tab(['Emissão', 'Titular (SGA)', 'Atividade', 'Modalidade e nº', 'Validade', 'Situação', 'Localização no IAT'], [...hist].sort((a, b) => rxNomeNorm(a.nome).localeCompare(rxNomeNorm(b.nome)) || (rxData(a.emissao) || 0) - (rxData(b.emissao) || 0)).map(l => [esc(l.emissao || '–'), esc(l.nome), esc(l.atividade || ''), `${esc(l.modalidade || '')} nº ${esc(l.documento || '–')}`, esc(l.validade || '–'), sit(l), l.no_mapa ? 'com coordenada' : '<span style="color:#e65100">sem coordenada</span>']))}` : ''}
                    ${ent.length ? `<h4>De terceiros e do entorno (a até 500 m) – informativo</h4>${tab(cab, ent.map(i => { const c = linha(linhas[i], i); c[1] += lista[i].terceiro ? '<br><span class="hint">terceiro – não conta para o imóvel</span>' : ''; return c; }))}` : ''}`; })();
        B.barragens = (() => { const lista = [...r.barr.dentro, ...r.barr.perto].slice(0, 12); const linhas = pts(r.barr, 'Fonte', 'barr');
                return tab(['Nº', 'Barragem', 'Fonte', 'Risco / DPA', 'Uso · altura · volume', 'Posição', 'Coordenadas (lat, long)'], linhas.map((l, i) => { const q = lista[i].f.properties;
                    return [l[0], l[1] + (q.Empreendedor ? `<br><span class="hint">${esc(q.Empreendedor)}</span>` : ''), l[2], `${esc(q.risco || '–')} / ${esc(q.dpa || '–')}`,
                        esc([q['Uso principal'] || q['Finalidade (IAT)'], q['Altura (m)'] && q['Altura (m)'] + ' m', q['Volume (hm³)'] && q['Volume (hm³)'] + ' hm³'].filter(Boolean).join(' · ') || '–'), l[3], l[4]]; })); })();
        B.massas = tab(['Nº', 'Tipo', 'Espelho d\'água total (ha)', 'Dentro do imóvel (ha)', 'Barragem cadastrada', 'Centro (lat, long)'], r.massas.slice(0, 15).map((x, i) => { const q = x.f.properties, c = turf.pointOnFeature(x.f).geometry.coordinates;
                return [`<b>${i + 1}</b>`, esc(q.grupo), esc(q['Área (ha)']), rxF(Math.min(x.ha, rxNum(q['Área (ha)']) || x.ha), 2), x.barr ? `Sim – ${esc(x.barr.properties.nome)}` : (/artificial/.test(q.grupo) ? '<b>Não localizada</b>' : '–'),
                    `<span class="mono">${c[1].toFixed(5)}, ${c[0].toFixed(5)}</span>`]; }));
        const N = rxNecessidades(p, r, area, uso);
        B.resumo = rxResumoHtml(N);
        const html = `
            <div class="rx-cab"><div><div class="mono rx-cod">${esc(nome)}</div>
              <div class="hint">${[p['Status do CAR'], p.situacao, p.Tipo].filter(Boolean).map(esc).join(' · ')}</div></div>
              <div class="rx-area"><b>${rxF(area)}</b> ha<br>${alvoCustom ? '' : `<span class="hint">${esc(p['Módulos fiscais'] || '–')} módulos fiscais</span>`}</div></div>
            ${p.ficticio ? `<p class="rx-ficticio">⚠️ IMÓVEL FICTÍCIO – exemplo criado só para demonstração. Os dados deste relatório não correspondem a nenhum imóvel ou pessoa real.</p>` : ''}<ul class="rx-flags">${flags.map(([c, t]) => `<li class="rx-${c}">${esc(t)}</li>`).join('')}</ul>
            ${pend.length ? `<h3>Pendências apontadas no mapa</h3><ul>${pend.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
            <h3>Uso e cobertura do solo (${B.usoFonte})</h3>${B.uso}${B.tc}
            <h3>Declividade (Copernicus DEM, classes Embrapa)</h3>${B.decl}
            <h3>${alvoCustom ? 'Imóveis do CAR que cobrem esta área' : 'Sobreposição com outros imóveis do CAR'}</h3>${B.car}
            <h3>Imóveis certificados no SIGEF/INCRA</h3>${B.sigefCob}${B.sigef}
            <h3>Embargos do IBAMA</h3>${B.emb}
            <h3>Alertas de desmatamento (MapBiomas Alerta)</h3>${B.alertas}
            <h3>Recuperação ambiental: PRAD, termos de compromisso e TAC (IAT) e Ibama, no imóvel ou a até 500 m</h3>${B.recup}
            <h3>Autos de infração ambiental do IAT, no imóvel ou a até 300 m</h3>${B.inf}
            <h3>Processos minerários (ANM/SIGMINE)</h3>${B.min}
            <h3>Setores de risco geológico (SGB)</h3>${B.risco}
            <h3>Sítios arqueológicos (IPHAN) no imóvel ou a até 1 km</h3>${B.sitios}
            <h3>Terras indígenas e territórios quilombolas a até 10 km</h3>${B.comun}
            <h3>Outorgas de água no imóvel ou a até 500 m</h3>${B.outorgas}
            ${C.licencas === null ? '' : `<h3>Licenças ambientais (IAT – SGA/SIA) no imóvel ou a até 500 m</h3>${B.licencas}`}
            <h3>Barragens cadastradas (SNISB/ANA e IAT) no imóvel ou a até 500 m</h3>${B.barragens}
            <h3>Açudes, represas e lagos no imóvel (ANA)</h3>${B.massas}
            ${B.resumo}
            <p class="hint">Microbacia: ${esc(r.mbac[0] || '–')} · Dados do mapa atualizados em ${esc(dadosGerais.atualizado_em || '')}.</p>
            <p class="hint rx-aviso">Análise automática feita sobre bases públicas (SICAR, INCRA/SIGEF, IBAMA, MapBiomas, IAT/SIGARH/SGA, ANA/SNISB, Copernicus). As áreas são aproximadas e não substituem vistoria, levantamento topográfico ou consulta oficial aos órgãos.</p>`;
        corpo.innerHTML = rxUF(html);
        RX.itr = RX.itr || {};
        RX.ultimo = { nome, html, codigo, quando, alvo, viz: r.car, sigef: r.sigef, pontos: pontosFoto, p, r, area, uso, flags, N, pend, B, C, itr: (RX.itr || {})[nome] || null };
        rxMostrarItr();
        { const a = document.getElementById('raioxCopernicus'); if (a && typeof s2LinkCopernicus === 'function') { const [lg, lt] = turf.centroid(alvo).geometry.coordinates; a.href = s2LinkCopernicus(lg, lt, null, false); a.hidden = false; } }
        if (typeof lsSerieNdvi === 'function') lsSerieNdvi(alvo).then(sr => { if (!RX.ultimo || RX.ultimo.nome !== nome || !sr || sr.length < 2) return; RX.ultimo.serie = sr;
            const box = document.createElement('div'); box.className = 'ls-box'; box.innerHTML = `<h3>Série histórica do NDVI (${sr[0].ano}–${sr[sr.length - 1].ano})</h3>${lsSerieHtml(sr)}`;
            document.getElementById('raioxCorpo').querySelector('.rx-flags')?.after(box); }).catch(e => console.error('série NDVI', e));
        Promise.all([itrPrevia(RX.ultimo), typeof cdDeclarado === 'function' && !alvoCustom ? cdDeclarado(nome).catch(() => null) : null]).then(([pv, dc]) => { if (RX.ultimo && RX.ultimo.nome === nome) { RX.ultimo.previa = pv; RX.ultimo.decl = dc; rxMostrarItr(); rxMostrarDecl(); } }).catch(e => console.error('prévia ITR', e));
        document.getElementById('raioxPdf').disabled = false;
    } catch (e) {
        console.error(e); corpo.innerHTML = '<p>Não foi possível concluir a análise. Tente novamente.</p>';
    }
}
// ---------- fotos do mapa para o relatório ----------
const RX_FONTES_BASE = ['esri', 'composite', 'mapbox', 'mapbox-satellite'];
// as fotos do relatório saem sempre no mesmo tamanho (também no celular): o mapa é ampliado durante a captura
const RX_FOTO = { w: 1200, h: 860 };
function rxTamanhoFoto(on) {
    const el = map.getContainer();
    if (on && !el.dataset.rxEst) {
        el.dataset.rxEst = el.getAttribute('style') || '';
        if (el.clientWidth < RX_FOTO.w || el.clientHeight < RX_FOTO.h * 0.8) { Object.assign(el.style, { width: RX_FOTO.w + 'px', height: RX_FOTO.h + 'px' }); map.resize(); }
    } else if (!on && el.dataset.rxEst !== undefined) {
        el.setAttribute('style', el.dataset.rxEst); delete el.dataset.rxEst; map.resize();
    }
}
function rxEsconderCamadas() {
    rxTamanhoFoto(true);
    const estado = [];
    for (const l of map.getStyle().layers) {
        if (!l.source || RX_FONTES_BASE.includes(l.source) || l.id.startsWith('rx-')) continue;
        estado.push([l.id, map.getLayoutProperty(l.id, 'visibility') || 'visible']);
        map.setLayoutProperty(l.id, 'visibility', 'none');
    }
    document.querySelectorAll('.mapboxgl-popup').forEach(p => p.remove());
    return estado;
}
function rxRestaurar(estado) {
    rxTamanhoFoto(false);
    for (const [id, v] of estado) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
    ['rx-viz-rot', 'rx-inter', 'rx-viz', 'rx-alvo-linha', 'rx-alvo'].forEach(id => map.getLayer(id) && map.removeLayer(id));
    ['rx-alvo', 'rx-viz', 'rx-inter', 'rx-rot'].forEach(id => map.getSource(id) && map.removeSource(id));
}
// etiquetas numeradas sem sobreposição: cada número tenta ficar sobre a sua área; se colidir, é afastado do centro do imóvel e ligado por uma linha
function rxEtiquetas(ctx, k, alvo, rot) {
    if (!rot || !rot.length) return;
    const R = 13 * k, ocup = [], cen = map.project(turf.centroid(alvo).geometry.coordinates);
    const livre = (x, y) => ocup.every(o => Math.hypot(o[0] - x, o[1] - y) >= 2 * R + 3 * k) && x > R && y > R && x < ctx.canvas.width - R && y < ctx.canvas.height - R;
    const pos = rot.map(r => { const p = map.project(r.c); return { r, ax: p.x * k, ay: p.y * k }; });
    for (const q of pos) {
        let x = q.ax, y = q.ay;
        if (!livre(x, y)) {
            const ang0 = Math.atan2(q.ay - cen.y * k, q.ax - cen.x * k) || 0;
            busca: for (let d = 2.4 * R; d < 14 * R; d += 1.2 * R) for (let t = 0; t < 12; t++) {
                const a = ang0 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * Math.PI / 8, nx = q.ax + Math.cos(a) * d, ny = q.ay + Math.sin(a) * d;
                if (livre(nx, ny)) { x = nx; y = ny; break busca; }
            }
        }
        q.x = x; q.y = y; ocup.push([x, y]);
    }
    for (const q of pos) if (Math.hypot(q.x - q.ax, q.y - q.ay) > 1) {   // linhas de chamada primeiro, por baixo
        ctx.beginPath(); ctx.moveTo(q.ax, q.ay); ctx.lineTo(q.x, q.y); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2 * k; ctx.stroke();
        ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 1.4 * k; ctx.stroke();
        ctx.beginPath(); ctx.arc(q.ax, q.ay, 3.2 * k, 0, 2 * Math.PI); ctx.fillStyle = q.r.cor || '#1b1b1b'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2 * k; ctx.stroke();
    }
    for (const q of pos) {
        ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, 2 * Math.PI); ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.lineWidth = 3 * k; ctx.strokeStyle = q.r.cor || '#1b1b1b'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = `bold ${Math.round((String(q.r.n).length > 1 ? 12.5 : 14) * k)}px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(q.r.n), q.x, q.y + 0.5 * k);
    }
}
async function rxCapturar(alvo, rotulos) {
    await new Promise(res => { map.once('idle', res); setTimeout(res, 8000); });
    await new Promise(res => setTimeout(res, 400));
    try {
        // copia o mapa e redesenha o perímetro do imóvel por cima (garante o contorno vermelho na imagem)
        const src = map.getCanvas(), cv = document.createElement('canvas');
        cv.width = src.width; cv.height = src.height;
        const ctx = cv.getContext('2d'); ctx.drawImage(src, 0, 0);
        if (alvo) {
            const k = src.width / src.clientWidth, g = alvo.geometry;
            const polis = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
            ctx.beginPath();
            for (const pol of polis) for (const anel of pol) anel.forEach(([x, y], i) => { const p = map.project([x, y]); i ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k); });
            ctx.lineJoin = 'round'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7 * k; ctx.stroke();
            ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 4 * k; ctx.stroke();
        }
        if (alvo && rotulos) rxEtiquetas(ctx, src.width / src.clientWidth, alvo, rotulos);
        return cv.toDataURL('image/jpeg', 0.9);
    } catch (e) { return null; }
}
function rxDesenharAlvo(alvo, preenchido) {
    map.addSource('rx-alvo', { type: 'geojson', data: alvo });
    map.addLayer({ id: 'rx-alvo', type: 'fill', source: 'rx-alvo', paint: { 'fill-color': '#b9f6ca', 'fill-opacity': preenchido ? 0.45 : 0.3 } });
    map.addLayer({ id: 'rx-alvo-linha', type: 'line', source: 'rx-alvo', paint: { 'line-color': '#ff1744', 'line-width': 3.5 } });
}
// imagem 1: localização – só o imóvel, contorno forte sobre o satélite
async function rxFotoLocalizacao(alvo) {
    const estado = rxEsconderCamadas();
    try {
        rxDesenharAlvo(alvo, false);
        map.fitBounds(boundsDe(alvo), { padding: 120, maxZoom: 15.5, duration: 0 });
        return await rxCapturar(alvo);
    } finally { rxRestaurar(estado); }
}
// imagem 2: sobreposições – imóvel preenchido; vizinhos sobrepostos só com contorno (numerados) e áreas sobrepostas em vermelho
async function rxFotoSobreposicao(alvo, viz) {
    const estado = rxEsconderCamadas();
    try {
        const fc = turf.featureCollection(viz.map((x, i) => ({ type: 'Feature', geometry: x.f.geometry, properties: { n: String(i + 1) } })));
        const inter = turf.featureCollection(viz.map(x => rxInter(alvo, x.f)).filter(Boolean));
        rxDesenharAlvo(alvo, true);
        map.addSource('rx-viz', { type: 'geojson', data: fc });
        map.addSource('rx-inter', { type: 'geojson', data: inter });
        map.addLayer({ id: 'rx-viz', type: 'line', source: 'rx-viz', paint: { 'line-color': '#ffea00', 'line-width': 2.5, 'line-dasharray': [2, 1.2] } });
        map.addLayer({ id: 'rx-inter', type: 'fill', source: 'rx-inter', paint: { 'fill-color': '#ff9100', 'fill-opacity': 0.8, 'fill-outline-color': '#ffffff' } });
        const rot = viz.map((x, i) => { const it = rxInter(alvo, x.f); return { c: turf.pointOnFeature(it || x.f).geometry.coordinates, n: i + 1, cor: '#ff9100' }; });
        map.moveLayer('rx-alvo-linha');
        const caixa = turf.bbox(turf.featureCollection([alvo, ...inter.features]));
        map.fitBounds([[caixa[0], caixa[1]], [caixa[2], caixa[3]]], { padding: 90, maxZoom: 16, duration: 0 });
        return await rxCapturar(alvo, rot);
    } finally { rxRestaurar(estado); }
}
// imagem 3: SIGEF – parcelas sobre o imóvel coloridas pela situação no registro, imóvel só com contorno
async function rxFotoSigef(alvo, parc) {
    const estado = rxEsconderCamadas();
    try {
        const fc = turf.featureCollection(parc.map((x, i) => ({ type: 'Feature', geometry: x.f.geometry, properties: { n: String(i + 1), cor: rxSigefCor(x.f.properties) } })));
        map.addSource('rx-sig', { type: 'geojson', data: fc });
        map.addLayer({ id: 'rx-sig', type: 'fill', source: 'rx-sig', paint: { 'fill-color': ['get', 'cor'], 'fill-opacity': 0.45 } });
        map.addLayer({ id: 'rx-sig-linha', type: 'line', source: 'rx-sig', paint: { 'line-color': ['get', 'cor'], 'line-width': 2.2 } });
        map.addSource('rx-alvo', { type: 'geojson', data: alvo });
        map.addLayer({ id: 'rx-alvo-linha', type: 'line', source: 'rx-alvo', paint: { 'line-color': '#ff1744', 'line-width': 3.5 } });
        const rot = parc.map((x, i) => { const it = rxInter(alvo, x.f); return { c: turf.pointOnFeature(it || x.f).geometry.coordinates, n: i + 1, cor: rxSigefCor(x.f.properties) }; });
        map.fitBounds(boundsDe(alvo), { padding: 110, maxZoom: 16, duration: 0 });
        return await rxCapturar(alvo, rot);
    } finally {
        ['rx-sig', 'rx-sig-linha'].forEach(id => map.getLayer(id) && map.removeLayer(id));
        rxRestaurar(estado); map.getSource('rx-sig') && map.removeSource('rx-sig');
    }
}
// imagem 4: outorgas, licenças e barragens numeradas em volta do imóvel
const RX_PT_COR = { agua: '#1e88e5', lic: '#8e24aa', barr: '#00897b' };
async function rxFotoPontos(alvo, pontos) {
    const estado = rxEsconderCamadas();
    try {
        rxDesenharAlvo(alvo, false);
        const fc = turf.featureCollection(pontos.map(p => turf.point(p.c, { n: String(p.n), cor: RX_PT_COR[p.tipo] })));
        map.addSource('rx-pt', { type: 'geojson', data: fc });
        map.addLayer({ id: 'rx-pt', type: 'circle', source: 'rx-pt', paint: { 'circle-radius': 4, 'circle-color': ['get', 'cor'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } });
        const caixa = turf.bbox(turf.featureCollection([alvo, ...fc.features]));
        map.fitBounds([[caixa[0], caixa[1]], [caixa[2], caixa[3]]], { padding: 100, maxZoom: 16, duration: 0 });
        return await rxCapturar(alvo, pontos.map(p => ({ c: p.c, n: p.n, cor: RX_PT_COR[p.tipo] })));
    } finally {
        map.getLayer('rx-pt') && map.removeLayer('rx-pt');
        rxRestaurar(estado); map.getSource('rx-pt') && map.removeSource('rx-pt');
    }
}
// imagem 5: áreas protegidas e patrimônio – UC, terra indígena/quilombola e sítios arqueológicos sobre o imóvel, com a área sobreposta destacada
const RX_PROT_COR = { uc: '#2e7d32', com: '#ef6c00', sit: '#d500f9' };
function rxItensProtegidas(r) {
    const it = [];
    (r.ucSob || []).forEach(x => it.push({ f: x.f, tipo: 'uc', ha: x.ha, nome: x.f.properties.nome, det: x.f.properties.Categoria || 'Unidade de conservação' }));
    (r.comSob || []).forEach(x => it.push({ f: x.f, tipo: 'com', ha: x.ha, nome: x.f.properties.nome, det: x.f.properties.grupo || '' }));
    if (r.sitios) [...r.sitios.dentro, ...r.sitios.perto].slice(0, 12).forEach(x => it.push({ f: x.f, tipo: 'sit', ha: x.ha || 0, km: x.km, pol: !!x.pol, haSitio: x.haSitio, nome: x.f.properties.nome, det: x.pol ? `perímetro IPHAN de ${rxM2(x.haSitio)}` : 'ponto IPHAN (sem perímetro)' }));
    return it.map((x, i) => ({ ...x, n: i + 1 }));
}
async function rxFotoProtegidas(alvo, itens) {
    const estado = rxEsconderCamadas(), ids = ['rx-pr-f', 'rx-pr-l', 'rx-pr-i', 'rx-pr-s', 'rx-pr-sl', 'rx-pr-p'];
    try {
        const areas = itens.filter(x => x.tipo !== 'sit'), sit = itens.filter(x => x.tipo === 'sit');
        map.addSource('rx-pr', { type: 'geojson', data: turf.featureCollection(areas.map(x => ({ type: 'Feature', geometry: x.f.geometry, properties: { cor: RX_PROT_COR[x.tipo] } }))) });
        map.addSource('rx-pr-int', { type: 'geojson', data: turf.featureCollection(areas.map(x => rxInter(alvo, x.f)).filter(Boolean).map(g => ({ ...g, properties: {} }))) });
        const sp = sit.filter(x => x.pol), pt = sit.filter(x => !x.pol);
        // perímetros muito pequenos (abrigos de poucos m²) ganham também um círculo para aparecer na escala do imóvel
        map.addSource('rx-pr-sit', { type: 'geojson', data: turf.featureCollection(sp.map(x => ({ type: 'Feature', geometry: x.f.geometry, properties: {} }))) });
        map.addSource('rx-pr-pt', { type: 'geojson', data: turf.featureCollection(sit.map(x => turf.pointOnFeature(x.f))) });
        rxDesenharAlvo(alvo, false);
        map.addLayer({ id: 'rx-pr-f', type: 'fill', source: 'rx-pr', paint: { 'fill-color': ['get', 'cor'], 'fill-opacity': 0.22 } });
        map.addLayer({ id: 'rx-pr-l', type: 'line', source: 'rx-pr', paint: { 'line-color': ['get', 'cor'], 'line-width': 2.5 } });
        map.addLayer({ id: 'rx-pr-i', type: 'fill', source: 'rx-pr-int', paint: { 'fill-color': '#ffd600', 'fill-opacity': 0.3, 'fill-outline-color': '#ffffff' } });
        map.addLayer({ id: 'rx-pr-p', type: 'circle', source: 'rx-pr-pt', paint: { 'circle-radius': 7, 'circle-color': 'rgba(213,0,249,0.25)', 'circle-stroke-color': RX_PROT_COR.sit, 'circle-stroke-width': 2.5 } });
        map.addLayer({ id: 'rx-pr-s', type: 'fill', source: 'rx-pr-sit', paint: { 'fill-color': RX_PROT_COR.sit, 'fill-opacity': 0.6 } });
        map.addLayer({ id: 'rx-pr-sl', type: 'line', source: 'rx-pr-sit', paint: { 'line-color': '#ffffff', 'line-width': 1.5 } });
        map.moveLayer('rx-alvo-linha');
        const caixa = turf.bbox(turf.featureCollection([alvo, ...sit.map(x => x.f)]));
        map.fitBounds([[caixa[0], caixa[1]], [caixa[2], caixa[3]]], { padding: 110, maxZoom: 17, duration: 0 });
        const rot = itens.map(x => { const i = x.tipo === 'sit' ? null : rxInter(alvo, x.f); return { c: turf.pointOnFeature(i || x.f).geometry.coordinates, n: x.n, cor: RX_PROT_COR[x.tipo] }; });
        return await rxCapturar(alvo, rot);
    } finally {
        ids.forEach(id => map.getLayer(id) && map.removeLayer(id));
        rxRestaurar(estado); ['rx-pr', 'rx-pr-int', 'rx-pr-sit', 'rx-pr-pt'].forEach(id => map.getSource(id) && map.removeSource(id));
    }
}
function rxProtegidasMapaHtml(u, foto) {
    const it = rxItensProtegidas(u.r);
    if (!it.length) return '';
    const leg = `<div class="leg"><span style="border:3px solid #ff1744"></span>imóvel <span style="background:${RX_PROT_COR.uc}55;border:2px solid ${RX_PROT_COR.uc}"></span>unidade de conservação <span style="background:${RX_PROT_COR.com}55;border:2px solid ${RX_PROT_COR.com}"></span>terra indígena / quilombola <span style="background:#ffd600"></span>área sobreposta ao imóvel <span style="background:${RX_PROT_COR.sit};border-radius:50%"></span>sítio arqueológico (perímetro ou ponto IPHAN) – nº = linha da tabela</div>`;
    const linhas = it.map(x => `<tr><td>${x.n}</td><td>${esc(x.nome.replace('Sítio arqueológico ', x.tipo === 'sit' ? '' : 'Sítio arqueológico '))}</td><td>${esc(x.tipo === 'uc' ? 'Unidade de conservação' : x.tipo === 'com' ? 'Comunidade tradicional' : 'Sítio arqueológico')} – ${esc(x.det)}</td><td>${x.tipo === 'sit' ? (x.km ? `fora, a ${rxF(x.km * 1000, 0)} m` : `<b style="color:#c62828">dentro${x.pol && x.ha ? ` – ${rxM2(x.ha)}` : ''}</b>`) : `<b style="color:#c62828">${rxF(x.ha, 2)} ha</b>`}</td><td>${x.tipo === 'sit' ? (x.km ? '–' : x.ha ? `${rxF(x.ha / u.area * 100, 2)}%` : '–') : `${rxF(x.ha / u.area * 100, 1)}%`}</td></tr>`).join('');
    return `<div style="break-inside:avoid;page-break-inside:avoid"><h3>Mapa – áreas protegidas e patrimônio sobre o imóvel</h3>${foto ? `<img class="mapa" src="${foto}" alt="Áreas protegidas e patrimônio">${leg}` : ''}</div>
  <table><thead><tr><th>Nº</th><th>Área</th><th>Tipo</th><th>Sobreposição no imóvel</th><th>% do imóvel</th></tr></thead><tbody>${linhas}</tbody></table>
  <p class="hint">Perímetros oficiais: unidades de conservação (CNUC/MMA), terras indígenas (Funai), territórios quilombolas (Incra) e sítios arqueológicos (IPHAN – SICG). Sítios sem perímetro cadastrado aparecem pelo ponto do CNSA. A sobreposição é calculada sobre o perímetro declarado no CAR.</p>`;
}
async function gerarRelatorioRaiox() {
    const u = RX.ultimo; if (!u) return;
    // código de autenticidade: resumo do laudo + responsável técnico, conferível pelo QR na página verificar.html
    try {
        const resp = '';   // responsável técnico fora do relatório por enquanto
        try { localStorage.setItem('rx-resp', resp); } catch (e) { }
        const cnt = c => (u.flags || []).filter(f => f[0] === c).length, nat = (u.uso || []).find(([k]) => /Vegetação (nativa|arbórea)/.test(k));
        const [lg, lt] = turf.centroid(u.alvo).geometry.coordinates;
        const v = { v: 1, car: u.alvo.properties && u.alvo.properties.nome === u.nome && !/^Área /.test(u.nome) ? u.nome : '', nome: u.nome, mun: (dadosGerais.raiox || {}).municipio || '',
            cod: new URLSearchParams(location.search).get('m') || '', ha: +u.area.toFixed(2), lat: +lt.toFixed(5), lon: +lg.toFixed(5),
            emitido: u.quando.toISOString(), dados: dadosGerais.atualizado_em || '', resp,
            alertas: { vermelho: cnt('vermelho'), amarelo: cnt('amarelo') }, nativa: nat ? +nat[1].toFixed(1) : null,
            embargos: (u.r.emb || []).length, desmate: (u.r.alertas || []).length, sigef_ha: +((u.sigef || []).reduce((a, x) => a + x.ha, 0)).toFixed(2) };
        u.verif = v; u.resp = resp; u.codigo = await rxCodigoVerif(v);
        const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(v)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        u.linkVerif = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}verificar.html#${b64}`;
    } catch (e) { console.error('código de autenticidade', e); }
    if (!u.previa) { try { u.previa = await itrPrevia(u); } catch (e) { console.error(e); } }
    if (u.decl === undefined && typeof cdDeclarado === 'function') u.decl = await cdDeclarado(u.nome).catch(() => null);
    // monta tudo nesta aba (o mapa precisa estar visível para desenhar) e só no fim abre o relatório
    document.getElementById('raioxDialog').close();
    const aviso = document.createElement('div'); aviso.className = 'rx-progresso';
    aviso.innerHTML = '<div><b>Montando o relatório…</b><span id="rxEtapa">mapa de localização (1/4)</span><small>Mantenha esta aba aberta e visível.</small></div>';
    document.body.appendChild(aviso);
    const etapa = (t) => { const e = document.getElementById('rxEtapa'); if (e) e.textContent = t; };
    const centro = map.getCenter(), zoom = map.getZoom();
    const foto = await rxFotoLocalizacao(u.alvo);
    const relevantes = u.viz.filter(x => x.ha >= 0.05).slice(0, 15);
    etapa('mapa de sobreposições (2/4)');
    const foto2 = relevantes.length ? await rxFotoSobreposicao(u.alvo, relevantes) : null;
    const parc = (u.sigef || []).slice(0, 15);
    etapa('mapa do SIGEF (3/4)');
    const foto3 = parc.length ? await rxFotoSigef(u.alvo, parc) : null;
    etapa('mapa de outorgas e licenças (4/4)');
    const foto4 = (u.pontos || []).length ? await rxFotoPontos(u.alvo, u.pontos) : null;
    etapa('mapa de áreas protegidas e patrimônio');
    const itProt = rxItensProtegidas(u.r);
    const foto5 = itProt.length ? await rxFotoProtegidas(u.alvo, itProt).catch(e => (console.error(e), null)) : null;
    etapa('imagem Sentinel-2 mais recente e NDVI');
    const s2 = typeof s2DadosRelatorio === 'function' ? await s2DadosRelatorio(u.alvo).catch(e => (console.error(e), null)) : null;
    etapa('série histórica do NDVI (Landsat)');
    const serie = u.serie || (typeof lsSerieNdvi === 'function' ? await lsSerieNdvi(u.alvo).catch(e => (console.error(e), null)) : null);
    const cd = typeof cdFotos === 'function' ? await cdFotos(u, etapa).catch(e => (console.error(e), null)) : null;
    map.jumpTo({ center: centro, zoom });
    const janela = { partes: [rxUF(rxRelatorioHtml(u, { foto, foto2, foto3, foto4, foto5, s2, serie, cd }))] };
    const url = URL.createObjectURL(new Blob(janela.partes, { type: 'text/html;charset=utf-8' }));
    const urlCert = URL.createObjectURL(new Blob([rxCertificadoHtml(u)], { type: 'text/html;charset=utf-8' }));
    const nomeArq = `raio-x_${u.nome}.html`;
    aviso.innerHTML = `<div><b>Relatório pronto</b><a class="btn btn-solid" href="${url}" target="_blank" rel="noopener" id="rxAbrir">Abrir relatório</a>
        <a class="btn" href="${url}" download="${nomeArq}">Baixar (HTML)</a><a class="btn" href="${urlCert}" target="_blank" rel="noopener">Certificado de autenticidade</a><button type="button" class="btn" id="rxFecharAviso">Fechar</button></div>`;
    document.getElementById('rxFecharAviso').onclick = () => aviso.remove();
    document.getElementById('rxAbrir').addEventListener('click', () => setTimeout(() => aviso.remove(), 500));
    const w = window.open(url, '_blank'); if (w) setTimeout(() => aviso.remove(), 800);
}
// baixa em segundo plano, depois que o mapa abre, os dados usados pelo Raio-X (o primeiro clique fica instantâneo)
function rxPrecarregar() {
    if (typeof dadosGerais === 'undefined' || !dadosGerais.camadas) return setTimeout(rxPrecarregar, 2000);
    const C = dadosGerais.raiox;
    if (C && typeof areaMontarCard === 'function') areaMontarCard();
    const lista = C ? [C.sigef, C.embargos, C.alertas, ...(C.outorgas || []), C.licencas, C.barragens, C.microbacias, C.massas, C.declividade]
        : ['data/fundiario/sigef_londrina.geojson', 'data/ibama/embargos_londrina.geojson', 'data/mapbiomas/alertas_londrina.geojson', 'data/iat/outorgas_rural.geojson',
           'data/iat/outorgas_urbana.geojson', 'data/iat/licencas_localizadas.geojson', 'data/iat/barragens_londrina.geojson', 'data/bacias/microbacias_regiao.geojson', 'data/relevo/declividade.json'];
    const ocioso = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    ocioso(() => { lista.filter(Boolean).forEach(a => rxJSON(a).catch(() => { delete RX.cache[a]; })); rxRasterDecliv().catch(() => { }); });
}
setTimeout(rxPrecarregar, 4000);
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('raioxFechar')?.addEventListener('click', () => document.getElementById('raioxDialog').close());
    document.getElementById('raioxPdf')?.addEventListener('click', gerarRelatorioRaiox);
});

// ---------- orçamento dos serviços recomendados (tabela de preços da CS: window.RX_PRECOS, guardada só no repositório privado) ----------
const rxReais = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function rxOrcamento(N, u) {
    const P = window.RX_PRECOS; if (!P || !Array.isArray(P.servicos)) return null;
    const fora = new Set((window.RX_ORC_EXCLUIR || []).map(String));   // serviços já contratados (ex.: diag) não entram no orçamento
    const S = P.servicos.filter(x => !fora.has(x.id)).map(x => ({ ...x, re: new RegExp((x.temas || []).join('|') || '^$', 'i') }));
    const itens = new Map();
    N.forEach((n, i) => {
        // serviço principal pelo tema; serviços marcados "tambem_achado" entram também pelo texto do achado (ex.: APP a recompor → PRAD)
        const lista = [S.find(x => !x.so_achado && x.re.test(`${n.tema} |`)), ...S.filter(x => x.tambem_achado && !(n.tema === 'Recuperação ambiental' && !/pendente/i.test(n.achado || '')) && x.re.test(n.achado || ''))].filter(Boolean);
        for (const sv of new Set(lista)) { if (!itens.has(sv.id)) itens.set(sv.id, { sv, pend: [], ha: 0 }); const it = itens.get(sv.id); it.pend.push(i + 1);
            if (sv.area_do_achado) { const m = /([\d.]+,\d+|\d+)\s*ha/.exec(n.achado || ''); if (m) it.ha += parseFloat(m[1].replace(/\./g, '').replace(',', '.')); } }
    });
    for (const x of S.filter(x => x.sempre)) if (!itens.has(x.id)) itens.set(x.id, { sv: x, pend: [] });
    for (const x of S.filter(x => x.junto_com && itens.has(x.junto_com))) if (!itens.has(x.id)) itens.set(x.id, { sv: x, pend: [...itens.get(x.junto_com).pend], ha: 0 });   // etapas que acompanham outro serviço (ex.: anuências do geo)
    const area = u.area || 0, linhas = [];
    for (const { sv, pend, ha } of [...itens.values()].sort((a, b) => (a.sv.ordem || 99) - (b.sv.ordem || 99))) {
        const aHa = sv.area_do_achado && ha ? ha : area, qtd = sv.base === 'ha' ? aHa : sv.base === 'item' ? Math.max(1, pend.length) : 1;
        // faixas por área do imóvel: [{ate_ha, valor}] – a última sem ate_ha vale para o resto; valor null = sob consulta
        const fx = Array.isArray(sv.faixas) ? sv.faixas.find(f => f.ate_ha == null || area <= f.ate_ha) : null;
        const unit = fx ? fx.valor : sv.valor;
        let v = unit == null ? null : unit * qtd;
        if (v != null && sv.minimo) v = Math.max(v, sv.minimo);
        if (v != null && sv.maximo) v = Math.min(v, sv.maximo);
        linhas.push({ nome: sv.nome, desc: sv.descricao || '', pend, ap: !!sv.a_partir, base: fx ? `imóvel de ${rxF(area, 0)} ha – faixa ${fx.ate_ha ? `até ${rxF(fx.ate_ha, 0)} ha` : 'acima'}${sv.base === 'item' && qtd > 1 ? ` · ${qtd} itens` : ''}` : sv.base === 'ha' ? `${rxF(aHa, 2)} ha${sv.area_do_achado && ha ? ' (área apontada)' : ''}${sv.valor == null ? '' : ` × ${rxReais(sv.valor)}/ha`}${sv.minimo ? ` (mín. ${rxReais(sv.minimo)})` : ''}` : sv.base === 'item' ? `${qtd} ${qtd > 1 ? 'itens' : 'item'}${sv.valor == null ? '' : ` × ${rxReais(sv.valor)}`}` : 'valor fechado', valor: v });
    }
    return { linhas, total: linhas.reduce((t, l) => t + (l.valor || 0), 0), pendente: linhas.some(l => l.valor == null), obs: P.observacoes || [], validade: P.validade_dias || 30 };
}
// bloco "Proposta e aceite" (vai junto com o orçamento; P.aceite === false desliga)
const rxAceiteHtml = (O, P, contratante) => {
    if (!P || P.aceite === false) return '';
    const hj = new Date(), ate = new Date(hj.getTime() + (O.validade || 30) * 864e5), d = x => x.toLocaleDateString('pt-BR');
    const L = (r, w) => `<div style="flex:1 1 ${w || 220}px;min-width:0"><div style="border-bottom:1px solid #555;height:26px;padding:0 2px 2px;display:flex;align-items:flex-end">${r && r.v ? esc(r.v) : ''}</div><div style="font-size:8.5pt;color:#555;margin-top:2px">${esc(r.t)}</div></div>`;
    const C = P.condicoes || [];
    return `<div style="break-inside:avoid;page-break-inside:avoid;margin-top:14px;border:1.5px solid #2e6b4f;border-radius:6px;padding:12px 16px">
  <div style="font-weight:700;font-size:11.5pt;color:#2e6b4f;margin-bottom:4px">Proposta de serviços e aceite</div>
  <div style="font-size:9pt;color:#444;margin-bottom:6px">Proposta emitida em ${d(hj)}, válida até ${d(ate)}. Os valores acima são estimados a partir desta análise e confirmados na vistoria e na conferência documental.</div>
  ${C.length ? `<div style="font-size:9pt;margin-bottom:6px"><b>Condições</b><ul style="margin:3px 0 0 18px;padding:0">${C.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
  <div style="font-size:9.5pt;margin:8px 0 4px">Serviços aceitos (marque na coluna <b>Contratar</b> da tabela ou indique os números): <span style="display:inline-block;min-width:200px;border-bottom:1px solid #555">&nbsp;</span></div>
  <div style="font-size:9.5pt;margin:6px 0 10px">Declaro que li este relatório e aceito a contratação dos serviços indicados, pelos valores e nas condições desta proposta.</div>
  <div style="display:flex;flex-wrap:wrap;gap:14px 24px">${L({ t: 'Contratante (nome ou razão social)', v: contratante || '' }, 320)}${L({ t: 'CPF / CNPJ' }, 160)}</div>
  <div style="display:flex;flex-wrap:wrap;gap:14px 24px;margin-top:12px">${L({ t: 'Local e data' }, 200)}${L({ t: 'Assinatura do contratante' }, 280)}</div>
  <div style="display:flex;flex-wrap:wrap;gap:14px 24px;margin-top:12px">${L({ t: 'CS Consultoria Ambiental – responsável comercial' }, 280)}${L({ t: 'Data' }, 160)}</div>
</div>`;
};
function rxOrcamentoHtml(N, u) {
    const O = rxOrcamento(N, u); if (!O || !O.linhas.length) return '';
    const ac = window.RX_PRECOS && window.RX_PRECOS.aceite !== false;   // coluna para o cliente marcar o que contrata
    return `<h3 style="margin-top:18px">Serviços recomendados e investimento</h3>
  <table class="rx-tab"><tr><th>Nº</th><th>Serviço</th><th>Atende os itens</th><th>Base de cálculo</th><th style="text-align:right">Valor</th>${ac ? '<th style="text-align:center">Contratar</th>' : ''}</tr>
  ${O.linhas.map((l, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(l.nome)}</b>${l.desc ? `<br><span class="hint">${esc(l.desc)}</span>` : ''}</td><td>${l.pend.length ? l.pend.join(', ') : '–'}</td><td>${esc(l.base)}</td><td style="text-align:right;white-space:nowrap">${l.valor == null ? 'sob consulta' : l.valor === 0 ? 'incluído' : `${l.ap ? 'a partir de ' : ''}${rxReais(l.valor)}`}</td>${ac ? '<td style="text-align:center;font-size:13pt">☐</td>' : ''}</tr>`).join('')}
  <tr><td colspan="4" style="text-align:right"><b>Total estimado${O.pendente ? ' (sem os itens sob consulta)' : ''}</b></td><td style="text-align:right;white-space:nowrap"><b>${rxReais(O.total)}</b></td>${ac ? '<td></td>' : ''}</tr></table>
  <p class="hint">Valores estimados a partir da análise remota (Fase 1), válidos por ${O.validade} dias. Quantidades e escopo são confirmados na vistoria e na conferência documental.${O.obs.length ? ' ' + O.obs.map(esc).join(' ') : ''}</p>${rxAceiteHtml(O, window.RX_PRECOS, '')}`;
}
// ---------- relatório no formato "laudo" (capa, cabeçalho e rodapé fixos, checklist com selos, metodologia) ----------
const RX_ST = { ok: ['✓', 'Em acordo', 'ok'], at: ['!', 'Atenção', 'at'], no: ['✕', 'Em desacordo', 'no'], na: ['–', 'Não se aplica', 'na'] };
function rxChecklist(u) {
    const { p, r, area, uso } = u, G = [], hoje = new Date(), d6 = 180 * 864e5;
    const grupo = (nome) => { const g = { nome, itens: [] }; G.push(g); return (ind, st, det = '') => g.itens.push({ ind, st, det }); };
    const dt = v => rxData(v);
    // AMBIENTAL
    let add = grupo('Ambiental');
    const embAt = r.emb.filter(x => x.f.properties['Situação'] !== 'Desembargado');
    if (r.tc && r.tc.length) {
        const des = r.tc.filter(x => /Desflorestamento/i.test(x.classe)).reduce((a, x) => a + x.ha, 0);
        const sec = r.tc.filter(x => /secundária/i.test(x.classe)).reduce((a, x) => a + x.ha, 0), pri = r.tc.filter(x => /primária/i.test(x.classe)).reduce((a, x) => a + x.ha, 0);
        add('Desflorestamento no ano (TerraClass)', des >= 0.1 ? 'no' : 'ok', des >= 0.1 ? `${rxF(des, 2)} ha classificados como desflorestamento no ano do mapeamento – conferir autorização de supressão` : 'Nenhum desflorestamento no ano do mapeamento');
        add('Vegetação primária × secundária (TerraClass)', sec >= 1 ? 'at' : 'ok', `Primária ${rxF(pri, 1)} ha · secundária (regeneração) ${rxF(sec, 1)} ha${sec >= 1 ? ' – a regeneração em área já aberta pode ser computada na RL ou exigir cuidado na conversão (supressão de vegetação secundária também depende de autorização)' : ''}`);
    }
    add('Embargos do IBAMA (área)', embAt.length ? 'no' : r.emb.length ? 'at' : 'ok',
        r.emb.map(x => `${x.f.properties.nome} – ${x.f.properties['Situação'] || ''}, ${rxF(x.ha, 2)} ha no imóvel`).join('; '));
    if (r.inf) { const ab = r.inf.dentro.filter(x => rxInfAberta(x.f.properties));
        add('Autos de infração ambiental (IAT)', ab.some(x => rxInfArea(x.f.properties)) ? 'no' : ab.length ? 'at' : r.inf.dentro.length || r.inf.perto.length ? 'at' : 'ok', ab.length ? ab.map(rxInfTexto).join('; ') : r.inf.dentro.length ? `${r.inf.dentro.length} auto(s) encerrado(s) no imóvel: ${r.inf.dentro.slice(0, 3).map(rxInfTexto).join('; ')}` : r.inf.perto.length ? `${r.inf.perto.length} auto(s) a até 300 m – conferir se são deste imóvel` : 'Nenhum auto com ponto no imóvel'); }
    add('Alertas de desmatamento (MapBiomas Alerta)', r.alertas.length ? 'no' : 'ok',
        r.alertas.map(x => `${x.f.properties.nome}: ${rxF(x.ha, 2)} ha, detectado em ${x.f.properties['Detectado em'] || '–'}`).join('; '));
    if (r.ucs) { const den = r.ucs.filter(x => !x.km), pi = den.filter(x => /prote[çc][ãa]o integral/i.test(`${x.f.properties.Grupo || ''} ${x.f.properties.Categoria || ''}`)), z = r.ucs.filter(x => x.km && x.km <= 3);
        add('Unidades de conservação (CNUC/MMA)', pi.length ? 'no' : den.length || z.length ? 'at' : 'ok', den.length ? den.map(x => `dentro de ${x.f.properties.nome} (${x.f.properties.Categoria || ''})`).join('; ') : z.length ? `${z[0].f.properties.nome} a ${rxF(z[0].km, 1)} km – verificar zona de amortecimento` : r.ucs.length ? `Nenhuma no imóvel; mais próxima a ${rxF(r.ucs[0].km, 1)} km` : 'Nenhuma a menos de 10 km'); }
    const nat = uso.find(([k]) => /Vegetação (nativa|arbórea)/.test(k)), pv = nat ? nat[1] : (p.veg_nativa_pct ?? null), mf = rxNum(p['Módulos fiscais']);
    add('Reserva Legal – vegetação nativa ≥ 20% (PR)', pv === null ? 'na' : pv >= 20 ? 'ok' : mf <= 4 ? 'at' : 'no',
        pv === null ? 'Sem dado de cobertura para o imóvel' : `Vegetação ${nat && /arbórea/.test(nat[0]) ? 'arbórea' : 'nativa'}: ${rxF(pv, 1)}% (${rxF(pv / 100 * area, 1)} ha); mínimo de 20% = ${rxF(area * 0.2, 1)} ha` + (pv < 20 && mf <= 4 ? ' – imóvel até 4 módulos fiscais: verificar art. 67 do Código Florestal' : ''));
    if (r.lma) { const tot = r.lma.dentroHa + r.lma.foraHa, pd = tot ? r.lma.dentroHa / tot * 100 : 0, fito = r.lma.classes.filter(c => !/corpo d/i.test(c.nome)), vegN = pv === null ? null : pv / 100 * area;
        add('Lei da Mata Atlântica (Lei 11.428/2006)', pd < 1 ? 'ok' : vegN && vegN >= 0.5 ? 'at' : 'ok',
            pd < 1 ? 'Imóvel fora da área de aplicação da lei (mapa IBGE/MMA 2026): a vegetação nativa segue o Código Florestal e as regras do bioma'
            : `${pd >= 99 ? 'Imóvel inteiro' : `${rxF(pd, 0)}% do imóvel`} na área de aplicação da lei – vegetação original: ${fito.map(c => `${c.nome} (${rxF(c.ha, 1)} ha)`).join('; ') || '–'}` + (vegN && vegN >= 0.5 ? `. Há ${rxF(vegN, 1)} ha de vegetação nativa hoje: corte ou supressão só com autorização do órgão ambiental, conforme o estágio de regeneração (primária e estágios médio/avançado têm restrições fortes e podem exigir compensação – arts. 14, 17 e 30–32 da Lei e Decreto 6.660/2008)` : '')); }
    const mont = (r.decl[4] || {}).pct || 0, forte = r.decl.slice(3).reduce((a, d) => a + d.pct, 0);
    add('Encostas acima de 45% (APP / uso restrito)', mont >= 0.5 ? 'at' : 'ok', mont >= 0.5 ? `${rxF(mont, 1)}% do imóvel` : '');
    add('Relevo forte ondulado (≥ 20%) – conservação do solo', forte >= 15 ? 'at' : 'ok', forte >= 1 ? `${rxF(forte, 1)}% do imóvel` : '');
    // FUNDIÁRIO / CAR
    add = grupo('CAR e situação fundiária');
    const sit = p.situacao || '';
    add('Situação do CAR', /Cancelado/i.test(sit) || /pendente/i.test(sit) || /^(Pendente|Suspenso)/i.test(p['Status do CAR'] || '') ? 'no' : /Aguardando|Em análise/i.test(sit) ? 'at' : 'ok', [p['Status do CAR'], sit].filter(Boolean).join(' · '));
    // a análise do órgão pode errar: imóvel "rural" que hoje é quase todo área urbanizada (loteamento, chácaras) merece conferência
    const urb = (uso || []).find(([k]) => /urbaniz/i.test(k)), pu = urb ? urb[1] : 0;
    if (pu >= 20) add('Consistência do uso declarado (área urbanizada)', pu >= 50 ? 'no' : 'at',
        `${rxF(pu, 1)}% do imóvel é área urbanizada (MapBiomas)${/conformidade/i.test(sit) ? ', apesar da análise "em conformidade" do órgão' : ''} – verificar parcelamento do solo (loteamento ou chácaras de recreio), se o imóvel ainda é rural e se o CAR deve ser mantido, retificado ou cancelado`);
    const maior = r.car[0];
    add('Sobreposição com outros imóveis do CAR', maior && maior.ha >= Math.max(1, area * 0.02) ? 'no' : 'ok',
        r.car.length ? `${r.car.length} imóvel(is); maior sobreposição ${rxF(maior.ha)} ha (${rxF(maior.ha / area * 100, 1)}%)` : 'Nenhuma');
    const cobS = Math.min(area, r.sigef.reduce((a, x) => a + x.ha, 0)) / area;
    add('Georreferenciamento certificado (SIGEF/INCRA)', cobS >= 0.9 ? 'ok' : cobS >= 0.5 ? 'at' : mf > 4 ? 'no' : 'at', cobS < 0.01 ? 'Ponto de atenção: imóvel sem georreferenciamento certificado no SIGEF/INCRA' : `${rxF(cobS * 100, 0)}% do imóvel coberto por parcelas certificadas`);
    const semReg = r.sigef.filter(x => x.f.properties['Situação'] && x.f.properties['Situação'] !== 'Registrada');
    add('Registro da certificação em cartório', !r.sigef.length ? 'na' : semReg.length ? 'at' : 'ok', semReg.length ? `${semReg.length} parcela(s) sem registro` : '');
    // ÁGUA
    add = grupo('Recursos hídricos');
    const ag = r.agua.dentro, venc = ag.filter(x => dt(x.f.properties.Vencimento) && dt(x.f.properties.Vencimento) < hoje),
          breve = ag.filter(x => { const d = dt(x.f.properties.Vencimento); return d && d >= hoje && d - hoje <= d6; });
    add('Outorgas de uso da água no imóvel (SIGARH)', !ag.length ? 'na' : venc.length ? 'no' : breve.length ? 'at' : 'ok',
        ag.length ? ag.slice(0, 6).map(x => `nº ${x.f.properties['Portaria / declaração'] || 's/ nº'} – ${(x.f.properties.Interferência || 'outorga').toLowerCase()}, vence ${x.f.properties.Vencimento || '–'}`).join('; ') : 'Nenhuma outorga localizada dentro do imóvel');
    const RXA = /avicult|suinocult|bovinocult|bubalinocult|ovinocult|caprinocult|equinocult|cunicult|piscicult|aquicult|carcinicult|ranicult|cria[çc][ãa]o de (animais|aves|su[íi]nos|bovinos|frangos|peixes)|confinamento|leite|latic|abate|frigor|alimentos|bebida|f[ée]cula|amido|aguardente|cacha[çc]a|destilaria|usina|curtume|irriga|viveiro|hortali|cogumel|lavagem|lavador|beneficiamento/i, RXC = /capta|subterr|po[çc]o|insignific|uso independente/i;
    const la = (r.lic?.dentro || []).filter(x => !x.terceiro && !/substituída|^Vencida$/.test(x.f.properties.situacao || '') && RXA.test(`${x.f.properties.Atividade || ''} ${x.f.properties['Atividade específica'] || ''}`));
    const capta = ag.some(x => RXC.test(`${x.f.properties.Interferência || ''} ${x.f.properties.Documento || ''} ${x.f.properties.grupo || ''}`));
    add('Atividade licenciada com consumo de água × outorga de captação', !la.length ? 'na' : capta ? 'ok' : 'no', la.length ? `${la[0].f.properties.Atividade}${capta ? ' – outorga de captação localizada' : ' – sem outorga de captação no imóvel'}` : '');
    const pnsb = r.barr.dentro.filter(x => /^sim/i.test(x.f.properties['Regulada pela PNSB'] || '') && /^n[ãa]o/i.test(x.f.properties['Plano de segurança'] || '')), alto = r.barr.dentro.filter(x => x.f.properties.risco === 'Alto');
    add('Segurança de barragens (Lei 12.334/2010)', !r.barr.dentro.length ? 'na' : pnsb.length ? 'no' : alto.length ? 'at' : 'ok', r.barr.dentro.length ? `${r.barr.dentro.length} barragem(ns) no imóvel${alto.length ? `, ${alto.length} de risco alto` : ''}${pnsb.length ? `, ${pnsb.length} sem Plano de Segurança` : ''}` : '');
    const art = r.massas.filter(x => /artificial/.test(x.f.properties.grupo)), sem = art.filter(x => !x.barr);
    add('Açudes e represas com barragem cadastrada (SNISB/IAT)', !art.length ? 'na' : sem.length ? 'at' : 'ok', art.length ? `${art.length} espelho(s) d'água artificial(is); ${sem.length} sem barragem localizada` : '');
    // LICENCIAMENTO
    add = grupo('Licenciamento ambiental');
    const lic = rxLicDoGrupo(r).filter(x => !x.subst);
    const lv = lic.filter(x => { const v = dt(x.f.properties.Validade); return v && v < hoje && hoje - v <= 5 * 365 * 864e5; }), lb = lic.filter(x => { const v = dt(x.f.properties.Validade); return v && v >= hoje && v - hoje <= d6; });
    add('Licenças ambientais no imóvel (IAT – SGA/SIA)', u.C.licencas === null || !r.lic ? 'na' : !lic.length && !rxLicDoGrupo(r).some(x => x.subst) ? 'na' : lv.length ? 'no' : lb.length || rxLicDoGrupo(r).some(x => x.subst) ? 'at' : 'ok',
        (lic.length ? lic.slice(0, 5).map(x => `${x.f.properties.Modalidade || 'Licença'} nº ${x.f.properties['Nº do documento'] || 's/ nº'} – ${x.f.properties.Atividade || ''}, validade ${x.f.properties.Validade || '–'}`).join('; ') : 'Nenhuma licença do titular/grupo localizada dentro do imóvel')
        + (() => { const sb = rxLicDoGrupo(r).filter(x => x.subst); return sb.length ? `. Possíveis sucessoras (a conferir): ${sb.map(x => `${x.f.properties.Modalidade?.split(' ')[0] || ''} nº ${x.f.properties['Nº do documento']} → ${rxSubstTxt(x.subst, x)}`).join('; ')}` : ''; })()
        + (() => { const t = (r.lic?.dentro || []).filter(x => x.terceiro).length; return t ? `. ${t} licença(s) de terceiros no perímetro não contam aqui (ver tabela de entorno)` : ''; })());
    if (u.itr) G.push(itrChecklist(u));
    const gp = itrPrevChecklist(u); if (gp) G.push(gp);
    const gd = typeof cdChecklist === 'function' ? cdChecklist(u) : null; if (gd) G.splice(2, 0, gd);
    return G;
}
function rxRelatorioHtml(u, F) {
    const { p, r, area, uso } = u, G = rxChecklist(u), N = [...u.N.filter(n => n.tema !== 'Vistoria'), ...(u.itr ? itrPendencias(u) : []), ...itrPrevPendencias(u), ...(typeof cdPendencias === 'function' ? cdPendencias(u) : []), ...(window.RX_NOTAS || []).filter(n => n.d).map(n => ({ prior: 2, tema: 'Documentos × CAR', achado: n.a, adequacao: n.d })), ...u.N.filter(n => n.tema === 'Vistoria')].sort((a, b) => a.prior - b.prior);
    const dataHora = u.quando.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const mun = (u.C.municipio || ((dadosGerais.cliente || {}).nome || '').replace(/^.*– */, '')) || '–';
    const cod = (String(u.C.car || '').match(/data\/m\/(\d{7})\//) || [])[1];
    const link = rxTextoQR(u);   // QR com o texto de autenticidade (sem site nem link)
    const qr = (txt, px) => { try { const q = qrcode(0, 'M'); q.addData(txt); q.make(); return q.createSvgTag({ cellSize: Math.max(2, Math.round(px / (q.getModuleCount() + 8))), margin: 4, scalable: true }); } catch (e) { return ''; } };
    const todos = G.flatMap(g => g.itens), cont = k => todos.filter(i => i.st === k).length;
    const avaliados = todos.filter(i => i.st !== 'na').length, emAcordo = cont('ok');
    const nat = uso.find(([k]) => /Vegetação (nativa|arbórea)/.test(k)), pv = nat ? nat[1] : (p.veg_nativa_pct ?? null);
    const cobS = Math.min(area, r.sigef.reduce((a, x) => a + x.ha, 0)) / area;
    const decl = rxNum(p['Área (ha)']);
    const card = (rot, val, sub = '', cls = '') => {
        const txt = String(val).replace(/<[^>]+>/g, ''), tam = txt.length > 34 ? 'xs' : txt.length > 20 ? 'sm' : '';
        return `<div class="cd ${cls}"><span>${rot}</span><b class="${tam}">${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    };
    const selo = st => `<span class="selo ${RX_ST[st][2]}">${RX_ST[st][0]} ${RX_ST[st][1]}</span>`;
    const barras = (lst, cor) => lst.map(([k, v]) => `<div class="br"><span>${esc(k)}</span><i><em style="width:${Math.min(100, v)}%;background:${cor(k)}"></em></i><b>${rxF(v, 1)}%</b></div>`).join('');
    const corUso = k => /arbórea|nativa|Floresta|Vegeta/i.test(k) ? '#2e7d32' : /Agricult|Lavoura|Soja/i.test(k) ? '#f9a825' : /Pastagem|Campo|Pasto/i.test(k) ? '#c0ca33' : /Água|Agua/i.test(k) ? '#1e88e5' : /urban|Constru/i.test(k) ? '#e53935' : '#8d6e63';
    const corDecl = k => ({ 'Plano (0–3%)': '#cfe8c3', 'Suave ondulado (3–8%)': '#d9f0a3', 'Ondulado (8–20%)': '#fed976', 'Forte ondulado (20–45%)': '#f03b20', 'Montanhoso (> 45%)': '#800026' }[k] || '#999');
    const ROT = { 1: ['Alta', '#c62828'], 2: ['Média', '#ef6c00'], 3: ['Baixa', '#558b2f'] };
    const legSob = `<div class="leg"><span style="background:#b9f6ca;border:2px solid #ff1744"></span>imóvel analisado <span style="border:2px dashed #e6c800"></span>vizinhos com sobreposição (nº da tabela) <span style="background:#ff9100"></span>área sobreposta</div>`;
    const legSig = `<div class="leg"><span style="border:3px solid #ff1744"></span>imóvel (CAR) ${Object.values(RX_SIGEF).map(([c, t]) => `<span style="background:${c}"></span>${t}`).join(' ')}</div>`;
    const legPt = `<div class="leg"><span style="background:#b9f6ca;border:2px solid #ff1744"></span>imóvel <span style="background:#1e88e5;border-radius:50%"></span>outorga <span style="background:#8e24aa;border-radius:50%"></span>licença <span style="background:#00897b;border-radius:50%"></span>barragem – nº = linhas das tabelas</div>`;
    const sec = (titulo, sub, corpo, quebra = true) => `<section class="${quebra ? 'pg' : ''}"><div class="st"><i></i><div><h2>${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</div></div>${corpo}</section>`;
    const tabela = (titulo, corpo) => `<h4>${titulo}</h4>${corpo}`;
    const logo = new URL('logo.png', location.href).href;
    const cs = dadosGerais.cs_contato || {};
    const contato = [cs.site, cs.telefone, cs.email].filter(Boolean).map(esc).join('  ·  ');
    const blocoCS = `<div class="csb"><img src="${logo}" alt="CS Consultoria Ambiental"><div><b>CS Consultoria Ambiental</b><br><span>Diagnóstico Ambiental Rural · regularização ambiental, fundiária e de recursos hídricos</span>${contato ? `<br><span>${contato}</span>` : ''}${cs.responsavel ? `<br><span>Responsável técnico: ${esc(cs.responsavel)}</span>` : ''}</div></div>`;
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Raio-X do imóvel rural – ${esc(u.nome)}</title>
<style>
 @page { size: A4; margin: 22mm 14mm 20mm;
   @top-left { content: "CS Consultoria Ambiental  ·  RAIO-X DO IMÓVEL RURAL"; font: 600 8pt Arial; color: #1f4933; }
   @top-right { content: "${esc(dataHora)}   ·   Página " counter(page) " de " counter(pages); font: 8pt Arial; color: #5f6d66; }
   @bottom-left { content: "Código de autenticidade ${u.codigo}${u.resp ? '  ·  ' + esc(u.resp).replace(/"/g, '') : ''}"; font: 8pt Consolas, monospace; color: #5f6d66; }
   @bottom-right { content: "Análise automática sobre bases públicas – não substitui vistoria"; font: 7.5pt Arial; color: #8a978f; } }
 @page :first { margin: 0; @top-left { content: none } @top-right { content: none } @bottom-left { content: none } @bottom-right { content: none } }
 * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
 body { font-family: Inter, 'Segoe UI', Arial, sans-serif; color: #1d2a24; margin: 0; font-size: 10.5pt; line-height: 1.45; background: #e9eeeb; }
 .folha { max-width: 210mm; margin: 0 auto; background: #fff; }
 .marca { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
 .marca img { width: 62%; opacity: .05; }
 section, .capa { position: relative; z-index: 1; }
 .pg { break-before: page; padding: 6mm 0 0; }
 @media screen { .pg { padding: 14mm 14mm 8mm; border-top: 10px solid #e9eeeb; } .marca { display: none; } }
 .capa { height: 297mm; color: #fff; display: flex; flex-direction: column; padding: 18mm 16mm 14mm; overflow: hidden;
   background: linear-gradient(160deg, rgba(20,46,32,.93), rgba(31,73,51,.80) 55%, rgba(20,46,32,.96)), ${F.foto ? `url(${F.foto}) center/cover` : '#1f4933'}; }
 .capa .topo { display: flex; justify-content: space-between; align-items: center; }
 .capa .topo img { height: 52px; background: #fff; border-radius: 10px; padding: 6px 10px; }
 .capa .data { background: rgba(0,0,0,.35); border-radius: 999px; padding: 6px 14px; font-size: 10pt; }
 .capa .meio { margin-top: auto; margin-bottom: auto; }
 .capa .kick { letter-spacing: .3em; font-size: 9.5pt; font-weight: 700; color: #83bb4e; }
 .capa h1 { font-size: 46pt; line-height: 1; margin: 8px 0 6px; font-weight: 800; } .capa h1 span { color: #83bb4e; display: block; }
 .capa .sub { font-size: 13pt; opacity: .9; }
 .capa .faixa { display: grid; grid-template-columns: 0.9fr 2.6fr 0.8fr auto; gap: 14px; align-items: center; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.25); border-radius: 14px; padding: 12px 16px; }
 .capa .faixa span { display: block; font-size: 8pt; opacity: .75; text-transform: uppercase; letter-spacing: .08em; } .capa .faixa b { font-size: 10.5pt; overflow-wrap: anywhere; } .capa .faixa b.mono { font-size: 8.5pt; letter-spacing: -.03em; white-space: nowrap; }
 .capa .qr { background: #fff; border-radius: 8px; padding: 4px; width: 92px; height: 92px; } .capa .qr svg { width: 100%; height: 100%; }
 .capa .fict { margin-top: 10px; background: #ff8f00; color: #1d1d1d; font-weight: 700; border-radius: 8px; padding: 8px 12px; text-align: center; }
 .st { display: flex; gap: 10px; align-items: center; margin: 0 0 10px; } .st i { width: 6px; height: 34px; border-radius: 3px; background: linear-gradient(#83bb4e, #1f4933); }
 .st h2 { margin: 0; font-size: 15pt; color: #1f4933; } .st p { margin: 0; color: #5f6d66; font-size: 9pt; }
 h4 { margin: 14px 0 6px; font-size: 10.5pt; color: #1f4933; }
 .cds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 6px 0 10px; }
 .cd { border: 1px solid #dfe8e2; border-radius: 10px; padding: 8px 10px; background: #fafcfb; } .cd span { display: block; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #6b7a72; }
 .cd b { display: block; font-size: 12.5pt; line-height: 1.25; color: #1d2a24; margin-top: 3px; word-break: normal; overflow-wrap: break-word; hyphens: manual; }
 .cd b.sm { font-size: 11pt; } .cd b.xs { font-size: 9.5pt; } .cd small { display: block; color: #6b7a72; font-size: 8.5pt; margin-top: 2px; }
 .cd .mono { font-size: 9.5pt; letter-spacing: -.02em; white-space: nowrap; } .cd.l2 { grid-column: span 2; } .cd { min-width: 0; }
 .cds.n4 { grid-template-columns: repeat(4, 1fr); } .cds.n4 .cd b { font-size: 16pt; color: #1f4933; }
 .placar { display: grid; grid-template-columns: 1.2fr repeat(3, 1fr); gap: 8px; margin: 6px 0 12px; }
 .placar div { border-radius: 10px; padding: 10px; text-align: center; } .placar b { display: block; font-size: 20pt; } .placar span { font-size: 8.5pt; }
 .placar .g { background: #1f4933; color: #fff; } .placar .ok { background: #e7f5ec; color: #1b6b3a; } .placar .at { background: #fff6dd; color: #8a5a00; } .placar .no { background: #fdecea; color: #b71c1c; }
 .ck { width: 100%; border-collapse: collapse; margin-bottom: 10px; } .ck caption { background: #eef6e6; color: #1f4933; font-weight: 700; font-size: 9pt; letter-spacing: .12em; text-transform: uppercase; padding: 6px; border-radius: 6px; }
 .ck th { font-size: 7.5pt; color: #6b7a72; text-align: left; text-transform: uppercase; letter-spacing: .06em; padding: 6px 4px; border-bottom: 1px solid #dfe8e2; } .ck th:last-child, .ck td:last-child { text-align: right; width: 32%; }
 .ck td { padding: 7px 4px; border-bottom: 1px solid #eef2ef; vertical-align: top; } .ck tr { break-inside: avoid; }
 .ck .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 8px; vertical-align: 1px; }
 .ck .det { display: block; color: #5f6d66; font-size: 8.5pt; margin: 3px 0 0 16px; }
 .selo { display: inline-block; font-size: 8pt; font-weight: 700; border-radius: 999px; padding: 2px 9px; white-space: nowrap; }
 .selo.ok { background: #e7f5ec; color: #1b6b3a; } .selo.at { background: #fff3d6; color: #8a5a00; } .selo.no { background: #fdecea; color: #b71c1c; } .selo.na { background: #eef1ef; color: #7b8781; }
 .dot.ok { background: #2e7d32; } .dot.at { background: #f9a825; } .dot.no { background: #c62828; } .dot.na { background: #b0bab4; }
 .dk { width: 100%; border-collapse: collapse; border-radius: 10px; overflow: hidden; margin: 6px 0; font-size: 9.5pt; } .dk th { background: #1d2a24; color: #fff; text-align: left; padding: 7px 8px; font-size: 8pt; text-transform: uppercase; letter-spacing: .05em; }
 .dk td { padding: 7px 8px; border-bottom: 1px solid #e5ebe7; } .dk .def { color: #c62828; font-weight: 700; } .dk .bom { color: #1b6b3a; font-weight: 700; } .dk .at { color: #e65100; font-weight: 700; }
 .br { display: grid; grid-template-columns: 52% 1fr 44px; gap: 6px; align-items: center; margin: 4px 0; font-size: 8.5pt; } .br span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .br i { height: 10px; background: #eef2ef; border-radius: 5px; overflow: hidden; } .br em { display: block; height: 100%; border-radius: 5px; } .br b { text-align: right; }
 .duas { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
 img.mapa { width: 100%; border-radius: 10px; border: 1px solid #cfd8d3; margin: 4px 0 2px; } .leg { font-size: 8pt; color: #5f6d66; margin-bottom: 6px; }
 .leg span { display: inline-block; width: 12px; height: 9px; border-radius: 2px; margin: 0 3px -1px 8px; }
 .rx-tab, table.rx-tab { width: 100%; border-collapse: collapse; font-size: 8.5pt; } .rx-tab th { background: #f3f7f4; text-align: left; padding: 5px; } .rx-tab td { border-bottom: 1px solid #e5ebe7; padding: 4px 5px; vertical-align: top; } .rx-tab tr { break-inside: avoid; }
 .rx-cob { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 4px 0 8px; font-size: 9pt; } .rx-cob i, .rx-sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
 .mono { font-family: Consolas, monospace; } .rx-tab .mono, .dk .mono { font-size: 8pt; overflow-wrap: anywhere; } .hint { color: #5f6d66; font-size: 8.5pt; } a { color: #1f4933; }
 .obs { border: 1px solid #dfe8e2; border-left: 4px solid #83bb4e; border-radius: 8px; padding: 8px 10px; margin: 6px 0; font-size: 9pt; background: #fafcfb; }
 .fonte { display: grid; grid-template-columns: 30% 1fr; gap: 4px 12px; font-size: 9pt; } .fonte b { color: #1f4933; }
 .valida { display: flex; gap: 14px; align-items: center; border: 1px solid #dfe8e2; border-radius: 10px; padding: 10px; margin-top: 12px; } .valida .qr { width: 96px; height: 96px; } .valida .qr svg { width: 100%; height: 100%; }
 .csb { display: flex; gap: 14px; align-items: center; border-top: 3px solid #83bb4e; margin-top: 14px; padding-top: 10px; font-size: 9pt; color: #1f4933; } .csb img { height: 46px; } .csb span { color: #5f6d66; }
 .itr-cds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 6px 0 8px; } .itr-cds div { border: 1px solid #dfe8e2; border-radius: 10px; padding: 8px 10px; background: #fafcfb; }
 .itr-cds span { display: block; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #6b7a72; } .itr-cds b { font-size: 13pt; color: #1f4933; }
 .itr-duas { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
 .dk.rx-tab th { background: #1d2a24; color: #fff; }
 .s2-cds { display: grid; grid-template-columns: 1fr 1fr 2fr; gap: 8px; margin: 4px 0 8px; } .s2-cds div { border: 1px solid #dfe8e2; border-radius: 10px; padding: 8px 10px; background: #fafcfb; }
 .s2-cds span { display: block; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #6b7a72; } .s2-cds b { font-size: 13pt; color: #1f4933; } .s2-cds b.s2-leit { font-size: 9.5pt; line-height: 1.3; display: block; }
 .s2-hoje { display: grid; grid-template-columns: 38% 1fr; gap: 12px; align-items: center; border: 1px solid #dfe8e2; border-radius: 10px; padding: 8px; margin: 8px 0; background: #fafcfb; break-inside: avoid; }
 .s2-hoje img { width: 100%; border-radius: 8px; } .s2-hoje b { display: block; color: #1f4933; font-size: 10pt; } .s2-hoje span { font-size: 8.5pt; color: #5f6d66; }
 .s2-duas { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .s2-duas figure { margin: 0; } .s2-duas figcaption { font-size: 8pt; color: #5f6d66; } .s2-duas img.mapa { max-height: 105mm; object-fit: contain; background: #f1f3f2; }
 .cli { display: grid; grid-template-columns: repeat(12, 1fr); gap: 4px; height: 120px; align-items: end; margin: 4px 0 2px; }
 .cli div { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; font-size: 7.5pt; color: #5f6d66; }
 .cli em { display: block; width: 70%; background: #1e88e5; border-radius: 3px 3px 0 0; min-height: 2px; } .cli em.sc { background: #f59e0b; } .cli b { font-size: 7.5pt; color: #1d2a24; } .cli small { color: #b71c1c; }
 .noprint { text-align: center; padding: 14px; } .noprint button { padding: 10px 20px; font-size: 14px; background: #1f4933; color: #fff; border: 0; border-radius: 8px; cursor: pointer; }
 @media print { body { background: #fff; } .noprint { display: none; } h4 { break-after: avoid; } img.mapa { break-inside: avoid; max-height: 125mm; object-fit: contain; background: #f1f3f2; } }
</style></head><body>
<p class="noprint"><button onclick="window.print()">Salvar em PDF / imprimir</button> <span class="hint">Use "Salvar como PDF", papel A4, com "Gráficos de fundo" ligado.</span></p>
<div class="marca"><img src="${logo}" alt=""></div>
<div class="folha">
<div class="capa">
  <div class="topo"><img src="${logo}" alt="CS Consultoria Ambiental"><span class="data">${esc(dataHora)}</span></div>
  <div class="meio"><div class="kick">DIAGNÓSTICO AMBIENTAL RURAL · CONSULTA AUTOMÁTICA</div><h1>Raio-X do<span>Imóvel Rural</span></h1>
    <div class="sub">Consulta automática a ${todos.length} indicadores em bases públicas oficiais<br><b>${esc(mun)}</b></div></div>
  <div class="faixa"><div><span>Emitido por</span><b>CS Consultoria Ambiental</b></div><div><span>CAR</span><b class="mono">${esc(u.nome)}</b></div>
    <div><span>Área total</span><b>${rxF(area)} ha</b></div><div class="qr">${qr(link, 92)}</div></div>
  ${p.ficticio ? '<div class="fict">IMÓVEL FICTÍCIO – exemplo criado só para demonstração. Não corresponde a nenhum imóvel ou pessoa real.</div>' : ''}
</div>

${sec('Detalhes do imóvel', 'Informações cadastrais e localização', `
  <div class="cds">${card('CAR', `<span class="mono">${esc(u.nome)}</span>`, '', 'l2')}${card('Status do CAR', esc(p['Status do CAR'] || '–'))}
  ${card('Condição', esc(p.situacao || p['Condição'] || '–'), (() => { const v = u.r.carVivo; if (!v) return ''; const d = v.em.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); return v.ok ? `conferido no SICAR em ${d}${v.mudou.length ? ' – ATUALIZADO' : ''}` : `não conferido ao vivo (${v.erro}); base de ${v.base.split('-').reverse().join('/')}`; })(), 'l2')}${card('Cadastro / atualização', esc(p['Data de cadastro/atualização'] || '–'))}
  ${card('Área calculada', `${rxF(area)} ha`, decl ? `declarada: ${rxF(decl)} ha` : '')}${card('Módulos fiscais', esc(p['Módulos fiscais'] || '–'), esc(p.Porte || ''))}${card('Tipo', esc(p.Tipo || '–'))}
  ${card('Município', esc(mun))}${card('Microbacia', esc(r.mbac[0] || '–'), '', 'l2')}</div>
  ${F.foto ? `<img class="mapa" src="${F.foto}" alt="Localização"><div class="leg">Perímetro do imóvel (vermelho) sobre imagem de satélite (Esri World Imagery).</div>` : ''}`)}

${F.s2 ? sec('Imagem de satélite e vigor da vegetação', 'Alta resolução para enxergar o imóvel e Sentinel-2 para a situação mais recente', s2Html(F.s2)) : ''}
${F.serie && F.serie.length > 1 ? sec('Série histórica do vigor da vegetação', `NDVI anual ${F.serie[0].ano}–${F.serie[F.serie.length - 1].ano} (Landsat)`, lsSerieHtml(F.serie)) : ''}

${sec('Resultado da análise', 'Resumo dos indicadores consultados', `
  <div class="placar"><div class="g"><b>${emAcordo}/${avaliados}</b><span>indicadores em acordo</span></div><div class="ok"><b>${cont('ok')}</b><span>✓ em acordo</span></div><div class="at"><b>${cont('at')}</b><span>! atenção</span></div><div class="no"><b>${cont('no')}</b><span>✕ em desacordo</span></div></div>
  <div class="cds n4">${card('Vegetação nativa', pv === null ? '–' : rxF(pv, 1) + '%', pv === null ? '' : `${rxF(pv / 100 * area, 1)} ha`)}${card('Certificação SIGEF', rxF(cobS * 100, 0) + '%', 'da área do imóvel')}${card('Outorgas no imóvel', String(r.agua.dentro.length), 'SIGARH/IAT')}${card('Licenças no imóvel', String(rxLicDoGrupo(r).length), 'do titular/grupo – SGA/SIA')}</div>
  ${G.map(g => `<table class="ck"><caption>${g.nome}</caption><tr><th>Indicador</th><th>Status</th></tr>${g.itens.map(i => `<tr><td><span class="dot ${RX_ST[i.st][2]}"></span>${esc(i.ind)}${i.det ? `<span class="det">${esc(i.det)}</span>` : ''}</td><td>${selo(i.st)}</td></tr>`).join('')}</table>`).join('')}`)}

${sec('Cobertura do solo e relevo', 'Declarado no CAR × medido por satélite', `
  <table class="dk"><tr><th>Informação</th><th>Declarado / referência</th><th>Medido no perímetro</th><th>Análise automática</th></tr>
   <tr><td>Área do imóvel</td><td>${decl ? rxF(decl) + ' ha' : '–'}</td><td>${rxF(area)} ha</td><td class="${decl && Math.abs(area - decl) / decl > .05 ? 'def' : 'bom'}">${decl ? (Math.abs(area - decl) / decl > .05 ? `Diferença de ${rxF(area - decl)} ha (${rxF((area - decl) / decl * 100, 1)}%)` : 'Compatível') : '–'}</td></tr>
   <tr><td>Reserva Legal (mín. 20%)</td><td>${rxF(area * .2, 1)} ha</td><td>${pv === null ? '–' : rxF(pv / 100 * area, 1) + ' ha de vegetação'}</td><td class="${pv !== null && pv < 20 ? 'def' : 'bom'}">${pv === null ? '–' : pv < 20 ? `Déficit: ${rxF((20 - pv) / 100 * area, 1)} ha` : 'Atende'}</td></tr>
   <tr><td>Sobreposição com outros CAR</td><td>0 ha</td><td>${rxF(r.car.reduce((a, x) => a + x.ha, 0))} ha</td><td class="${r.car[0] && r.car[0].ha >= Math.max(1, area * .02) ? 'def' : 'bom'}">${r.car[0] && r.car[0].ha >= Math.max(1, area * .02) ? 'Sobreposição relevante' : 'Só ajustes de divisa'}</td></tr></table>
  <div class="duas"><div><h4>Uso e cobertura do solo (${u.B.usoFonte})</h4>${barras(uso, corUso)}</div><div><h4>Declividade (classes Embrapa)</h4>${barras(r.decl.filter(d => d.pct >= .05).map(d => [d.nome, d.pct]), corDecl)}</div></div>
  ${u.B.tc ? u.B.tc.replace('<h3>', '<h4>').replace('</h3>', '</h4>') : ''}
  ${(() => { const cv = u.r.carVivo, ob = [...(cv && cv.ok && cv.mudou.length ? [`CAR atualizado no SICAR desde a base do mapa (${(cv.base || '').split('-').reverse().join('/')}): ${cv.mudou.join('; ')}. O relatório usa os dados atuais.`] : []), ...(u.pend || []).filter(t => !(cv && cv.ok && /^CAR analisado/.test(t))), ...(window.RX_NOTAS || []).map(n => n.a)]; return ob.length ? `<h4>Observações do cadastro</h4>${ob.map(t => `<div class="obs">${esc(t)}</div>`).join('')}` : ''; })()}`)}

${typeof cdSecoesHtml === 'function' ? cdSecoesHtml(u, F.cd, sec, F.foto) : ''}

${u.B.apt ? sec('Aptidão agrícola e contexto regional', 'Clima, chuva, solos e acesso a calcário', u.B.apt) : ''}
${(() => { const v = rxValorTerraHtml(u); return u.B.log || v ? sec('Logística e referência de valor da terra', 'Distâncias até a infraestrutura do agronegócio e preços de terra do DERAL/SEAB para o município', (u.B.log || '') + v) : ''; })()}

${u.itr ? sec(`Declaração do ITR${u.itr.exercicio ? ` – exercício ${u.itr.exercicio}` : ''}`, 'Dados quantitativos da DIAC/DIAT (Receita Federal) cruzados com o CAR e o satélite', itrBlocoHtml(u, true) + (u.previa ? `<h4>Declarado × estimado por satélite</h4>${itrComparacaoHtml(u)}` : '')) : ''}
${u.previa ? sec(u.itr ? 'Prévia do ITR – base da comparação' : 'Prévia do ITR (estimativa por satélite)', u.itr ? 'Como cada valor estimado foi calculado' : 'O que o imóvel deveria declarar, estimado sem a declaração oficial', itrPreviaHtml(u)) : ''}

${sec('Situação fundiária', 'Sobreposições com o CAR e certificação no SIGEF/INCRA', `
  ${F.foto2 ? `<img class="mapa" src="${F.foto2}" alt="Sobreposições">${legSob}` : ''}${tabela('Sobreposição com outros imóveis do CAR', u.B.car)}
  ${F.foto3 ? `<img class="mapa" src="${F.foto3}" alt="SIGEF">${legSig}` : ''}${tabela('Parcelas certificadas no SIGEF/INCRA', u.B.sigefCob + u.B.sigef)}
  ${tabela('Embargos do IBAMA', u.B.emb)}${tabela('Alertas de desmatamento (MapBiomas Alerta)', u.B.alertas)}${tabela('Recuperação ambiental – PRAD, termos de compromisso e TAC (IAT) e Ibama, no imóvel ou a até 500 m', u.B.recup || '<p class="hint">Sem informação.</p>')}${u.B.inf ? tabela('Autos de infração ambiental do IAT – no imóvel ou a até 300 m', u.B.inf) : ''}`)}

${sec('Mineração e riscos geológicos', 'Direitos minerários da ANM e setores de risco mapeados pelo SGB sobre o imóvel', `
  ${tabela('Processos minerários (ANM/SIGMINE)', u.B.min || '<p class="hint">Sem informação.</p>')}${tabela('Setores de risco geológico (SGB)', u.B.risco || '<p class="hint">Sem informação.</p>')}`)}

${sec('Áreas legalmente protegidas e patrimônio', 'Quadro-resumo dos cruzamentos, unidades de conservação, sítios arqueológicos e comunidades tradicionais', `
  ${u.B.prot ? tabela('Quadro-resumo dos cruzamentos', u.B.prot) : ''}${rxProtegidasMapaHtml(u, F.foto5)}${u.r.ucs ? tabela('Unidades de conservação a até 10 km (CNUC/MMA)', u.B.ucs) : ''}
  ${tabela('Sítios arqueológicos (IPHAN/CNSA) no imóvel ou a até 1 km', u.B.sitios || '<p class="hint">Sem informação.</p>')}${tabela('Terras indígenas e territórios quilombolas a até 10 km', u.B.comun || '<p class="hint">Sem informação.</p>')}`)}

${sec('Água e licenciamento', 'Outorgas, licenças, barragens e açudes no imóvel ou a até 500 m', `
  ${F.foto4 ? `<img class="mapa" src="${F.foto4}" alt="Outorgas e licenças">${legPt}` : ''}
  ${tabela('Outorgas de uso da água (SIGARH/IAT)', u.B.outorgas)}${u.C.licencas === null ? '' : tabela('Licenças ambientais (IAT – SGA/SIA)', u.B.licencas)}
  ${tabela('Barragens cadastradas (SNISB/ANA e IAT)', u.B.barragens)}${tabela('Açudes, represas e lagos (ANA)', u.B.massas)}`)}

${sec('Pendências e adequações sugeridas', 'Base para o plano de regularização e o orçamento', `
  <div class="placar">${[1, 2, 3].map(k => `<div style="background:${ROT[k][1]}1a;color:${ROT[k][1]}"><b>${N.filter(n => n.prior === k).length}</b><span>prioridade ${ROT[k][0].toLowerCase()}</span></div>`).join('')}<div class="g"><b>${N.length}</b><span>itens no total</span></div></div>
  <table class="rx-tab"><tr><th>Nº</th><th>Prioridade</th><th>Tema</th><th>Situação encontrada</th><th>Adequação / serviço sugerido</th></tr>
  ${N.map((n, i) => `<tr><td><b>${i + 1}</b></td><td><span class="rx-sw" style="background:${ROT[n.prior][1]}"></span>${ROT[n.prior][0]}</td><td>${esc(n.tema)}</td><td>${esc(n.achado)}</td><td>${esc(n.adequacao)}</td></tr>`).join('')}</table>
  <p class="hint">Lista indicativa. Itens e quantidades devem ser confirmados em vistoria de campo e conferência documental (matrícula, CCIR, ITR, CAR).</p>
  ${rxOrcamentoHtml(N, u)}
  <div class="obs"><b>Próximo passo com a CS:</b> vistoria técnica e Diagnóstico Ambiental Rural completo, com plano de adequação priorizado e orçamento por item.</div>${blocoCS}`)}

${sec('Metodologia e fontes', 'Como esta análise foi feita', `
  <p>O perímetro do imóvel declarado no CAR é cruzado automaticamente com as camadas públicas abaixo. Áreas são calculadas sobre o elipsoide (WGS84/SIRGAS 2000) e são aproximadas. Pontos (outorgas, licenças, barragens) são considerados dentro do imóvel ou a até 500 m do perímetro.</p>
  <div class="fonte">
   <b>CAR – SICAR</b><span>Perímetro, situação, módulos fiscais e sobreposições entre imóveis (Serviço Florestal Brasileiro).</span>
   <b>SIGEF / INCRA</b><span>Parcelas georreferenciadas certificadas e situação no registro de imóveis.</span>
   <b>IBAMA</b><span>Áreas embargadas (situação e data do embargo).</span>
   <b>MapBiomas Alerta</b><span>Alertas de desmatamento validados, com data de detecção.</span>
   <b>Uso do solo</b><span>${u.B.usoFonte || 'MapBiomas / Esri'} – percentuais por classe dentro do perímetro.</span>
   <b>Sentinel-2 (Copernicus)</b><span>Imagem mais recente sem nuvens (10 m) e NDVI – vigor da vegetação – dentro do perímetro; serviço Esri Sentinel-2 Views (ESA/Comissão Europeia, AWS), atualizado diariamente.</span>
   <b>Copernicus DEM (30 m)</b><span>Declividade em classes da Embrapa.</span>
   <b>Declaração do ITR</b><span>Quando anexada: DIAC/DIAT da Receita Federal lida no computador do usuário (áreas, VTN, grau de utilização, rebanho). Dados pessoais do contribuinte não são lidos.</span>
   <b>IAT – SIGARH</b><span>Outorgas e declarações de uso da água (tipo, número da portaria e vencimento).</span>
   <b>IAT – SGA/SIA</b><span>Licenças ambientais (modalidade, número, atividade e validade).</span>
   <b>ANA – SNISB e IAT</b><span>Barragens cadastradas (risco, dano potencial, PNSB) e massas d'água (açudes, represas, lagos).</span>
  </div>
  <p class="hint">Legenda dos selos: <b>Em acordo</b> – nada encontrado ou situação regular; <b>Atenção</b> – item a verificar ou que pode exigir adequação; <b>Em desacordo</b> – restrição ou pendência identificada nas bases; <b>Não se aplica</b> – não há o elemento no imóvel ou não há dado.</p>
  <p class="hint">Privacidade: este relatório não exibe CPF, CNPJ nem dados pessoais de proprietários. Titulares de outorgas e licenças aparecem como constam nas consultas públicas do IAT.</p>
  <div class="valida"><div class="qr">${qr(link, 96)}</div><div><b>Código de autenticidade</b><br><span class="mono">${u.codigo}</span>${u.resp ? `<br>Responsável técnico: <b>${esc(u.resp)}</b>` : ''}<br><span class="hint">Aponte a câmera do celular para o QR code: ele mostra o código de autenticidade e os principais dados deste relatório, sem acessar nenhum site. O certificado de autenticidade em PDF acompanha o relatório. Dados do mapa atualizados em ${esc(dadosGerais.atualizado_em || '')}. Emitido em ${esc(dataHora)}.</span></div></div>${blocoCS}`)}
</div></body></html>`;
}
// abre o Raio-X direto quando o link traz ?car=… (usado pelo QR code do relatório)
(function rxAbrirPeloLink() {
    const car = new URLSearchParams(location.search).get('car');
    if (!car) return;
    const tentar = (n) => {
        if (typeof dadosGerais !== 'undefined' && dadosGerais.raiox && typeof map !== 'undefined' && map.loaded && map.loaded()) analisarImovel(car);
        else if (n < 60) setTimeout(() => tentar(n + 1), 1000);
    };
    setTimeout(() => tentar(0), 2500);
})();

// ---------- ITR anexado pelo usuário ----------
function rxMostrarDecl() {
    const u = RX.ultimo; if (!u || !u.decl) return;
    const corpo = document.getElementById('raioxCorpo'); if (!corpo || corpo.querySelector('.cd-box')) return;
    const box = document.createElement('div'); box.className = 'cd-box';
    box.innerHTML = `<h3>CAR declarado × verificado</h3>${cdQuadroHtml(u, 'rx-tab dk')}`;
    (corpo.querySelector('.ls-box') || corpo.querySelector('.rx-flags'))?.after(box);
}
function rxMostrarItr() {
    const u = RX.ultimo, corpo = document.getElementById('raioxCorpo'); if (!u || !corpo) return;
    corpo.querySelector('.itr-box')?.remove();
    if (!u.itr && !u.previa) return;
    const box = document.createElement('div'); box.className = 'itr-box';
    const pend = [...(u.itr ? itrPendencias(u) : []), ...itrPrevPendencias(u)];
    box.innerHTML = u.itr ? `<h3>Declaração do ITR${u.itr.exercicio ? ` – exercício ${u.itr.exercicio}` : ''}</h3>${itrBlocoHtml(u, false)}
        ${u.previa ? `<h4>Declarado × estimado por satélite</h4>${itrComparacaoHtml(u)}<details><summary>Ver a prévia completa (como foi estimado)</summary>${itrPreviaHtml(u)}</details>` : '<p class="hint">Calculando a prévia por satélite para comparar…</p>'}
        ${pend.length ? `<h4>Pendências do ITR</h4><ul>${pend.map(n => `<li>${esc(n.achado)} → ${esc(n.adequacao)}</li>`).join('')}</ul>` : ''}`
      : `<h3>Prévia do ITR (estimativa por satélite)</h3><p class="hint">Sem a declaração: o que o imóvel deveria declarar. Anexe a DITR (botão abaixo) para comparar declarado × estimado.</p>${itrPreviaHtml(u)}`;
    const ancora = corpo.querySelector('.rx-flags'); ancora ? ancora.after(box) : corpo.prepend(box);
}
document.addEventListener('DOMContentLoaded', () => {
    const inp = document.getElementById('raioxItr'); if (!inp) return;
    inp.addEventListener('change', async () => {
        const arq = inp.files[0]; inp.value = ''; const u = RX.ultimo; if (!arq || !u) return;
        const corpo = document.getElementById('raioxCorpo'), st = document.createElement('p'); st.className = 'hint itr-status';
        corpo.querySelector('.itr-status')?.remove(); corpo.prepend(st);
        const btn = document.getElementById('raioxPdf'); btn.disabled = true;
        try {
            st.textContent = 'Lendo a declaração do ITR neste computador…';
            const d = await itrLerArquivo(arq, t => st.textContent = t);
            if (d.lidos < 5) { st.textContent = 'Não consegui ler os quadros da declaração do ITR neste PDF. Use o PDF da DITR (DIAC/DIAT) gerado pela Receita.'; return; }
            u.itr = d; RX.itr[u.nome] = d; st.remove(); rxMostrarItr();
            corpo.querySelector('.itr-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e) { console.error(e); st.textContent = 'Não foi possível ler o PDF do ITR.'; }
        finally { btn.disabled = false; }
    });
});


// ---------- aptidão agrícola e quadro de áreas protegidas ----------
function rxAptidaoHtml(r, area, tab) {
    if (!r.clima && !r.solos && !r.calc) return '';
    let h = '';
    const cl = r.clima;
    if (cl) {
        const mx = Math.max(...cl.chuva_mensal_mm), M = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
        const kTr = cl.transicao && /^A/.test(cl.koppen), kRot = kTr ? `Cfa / ${cl.koppen}` : cl.koppen, kDesc = kTr ? 'transição entre o subtropical úmido de verão quente (Cfa) e o tropical; inverno ameno, com risco ocasional de geada' : (cl.koppen_desc || '') + (cl.transicao ? ' – faixa de transição' : '');
        h += `<div class="cds n4"><div class="cd"><span>Clima (Köppen, estimado)</span><b>${esc(kRot)}</b><small>${esc(kDesc)}</small></div>
          <div class="cd"><span>Chuva média anual</span><b>${rxF(cl.chuva_anual_mm, 0)} mm</b><small>${cl.meses_secos.length ? `meses com menos de 60 mm: ${cl.meses_secos.join(', ')}` : 'nenhum mês abaixo de 60 mm'}</small></div>
          <div class="cd"><span>Temperatura média anual</span><b>${rxF(cl.temp_media_anual_c, 1)} °C</b><small>mês mais frio ${rxF(Math.min(...cl.temp_media_c), 1)} °C · mais quente ${rxF(Math.max(...cl.temp_media_c), 1)} °C</small></div>
          <div class="cd"><span>Altitude de referência</span><b>${cl.altitude_m != null ? rxF(cl.altitude_m, 0) + ' m' : '–'}</b><small>ponto central do município</small></div></div>
          <h4>Chuva e temperatura médias por mês</h4>
          <div class="cli">${cl.chuva_mensal_mm.map((v, i) => `<div><em style="height:${Math.round(v / mx * 100)}%" class="${v < 60 ? 'sc' : ''}"></em><b>${v}</b><span>${M[i]}</span><small>${rxF(cl.temp_media_c[i], 0)}°</small></div>`).join('')}</div>
          <div class="leg">Barras: chuva média mensal (mm); em laranja, meses com menos de 60 mm. Abaixo de cada mês, a temperatura média (°C).</div>`;
    }
    if (r.solos) {
        h += `<h4>Solos do imóvel (mapa de solos do IBGE, 1:250.000)</h4>` + (r.solos.length ? tab(['Classe de solo', 'Textura', 'Relevo típico', 'Área no imóvel'],
            r.solos.map(x => [`<b>${esc(x.f.properties.legenda || '')}</b>${x.f.properties.inclu_p1 ? `<br><span class="hint">inclusão: ${esc(String(x.f.properties.inclu_p1).replace(/^I\s+/, '').toLowerCase())}</span>` : ''}`,
                esc(x.f.properties.textura || '–'), esc(String(x.f.properties.relevo || '–').replace(/\s+/g, ' ')), `${rxF(Math.min(x.ha, area), 1)} ha (${rxF(Math.min(100, x.ha / area * 100), 0)}%)`]))
            + `<p class="hint">${rxSoloLeitura(r.solos[0].f.properties)}</p>` : '<p class="hint">Sem mapeamento de solos para o perímetro.</p>');
    }
    if (r.calc && r.calc.length) {
        const pr = r.calc.slice(0, 5);
        h += `<h4>Jazidas de calcário mais próximas (ANM – lavra ou licenciamento)</h4>` + tab(['Processo ANM', 'Substância', 'Fase', 'Distância em linha reta'], pr.map(x => [esc(x.f.properties.Processo || ''), esc(x.f.properties.Substância || ''), esc(x.f.properties.Fase || ''), `${rxF(x.km, 0)} km`]))
            + `<p class="hint">Quanto mais perto a jazida, menor o frete do calcário para correção da acidez do solo. Distâncias em linha reta; a distância por estrada costuma ser 20–40% maior.</p>`;
    }
    const f = r.fontesApt || {};
    h += `<p class="hint">Fontes: ${[f.clima, f.solos, f.calcario].filter(Boolean).map(esc).join(' · ')}. Valores climáticos são médias de longo prazo para o ponto central do município.</p>`;
    return h;
}
function rxSoloLeitura(p) {
    const o = String(p.ordem || p.leg_ordem || '').toUpperCase(), t = String(p.textura || '').toLowerCase(), g = String(p.grande_gru || '').toLowerCase();
    const fert = /eutr/.test(g) ? 'alta fertilidade natural (eutrófico)' : /distr/.test(g) ? 'baixa fertilidade natural (distrófico) – exige correção e adubação' : '';
    const dren = /LATOSSOLO/.test(o) ? 'solo profundo, bem drenado e de fácil mecanização' : /NITOSSOLO/.test(o) ? 'solo profundo e bem estruturado, de boa aptidão agrícola' : /ARGISSOLO/.test(o) ? 'solo com aumento de argila em profundidade – mais sujeito à erosão em relevo ondulado' : /NEOSSOLO/.test(o) ? 'solo raso ou pouco desenvolvido – limitações para mecanização e risco de erosão' : /GLEISSOLO|ORGANOSSOLO/.test(o) ? 'solo hidromórfico (encharcado) – geralmente associado a várzeas e APP' : /CAMBISSOLO/.test(o) ? 'solo pouco profundo – aptidão variável conforme o relevo' : '';
    const arg = /muito argilosa/.test(t) ? 'Textura muito argilosa (mais de 60% de argila): boa retenção de água; no ZARC, solo tipo 3.' : /argilosa/.test(t) ? 'Textura argilosa (35–60% de argila): boa retenção de água; no ZARC, solo tipo 3.' : /m[ée]dia/.test(t) ? 'Textura média (15–35% de argila); no ZARC, solo tipo 2.' : /arenosa/.test(t) ? 'Textura arenosa (menos de 15% de argila): baixa retenção de água; no ZARC, solo tipo 1.' : '';
    return ['Leitura: ' + [dren, fert].filter(Boolean).join('; ') + '.', arg].filter(x => x.length > 10).join(' ');
}
function rxProtegidasHtml(r, tab) {
    const L = [];
    const lin = (n, crit, res, ok, fonte) => L.push([n, `<b>${crit}</b>`, res, ok === null ? '<span class="selo na">– não consultado</span>' : ok ? '<span class="selo ok">✓ sem restrição</span>' : '<span class="selo no">✕ verificar</span>', `<span class="hint">${fonte}</span>`]);
    let i = 1;
    const ucD = r.ucs ? r.ucs.filter(x => !x.km) : null;
    if (r.lma) lin(i++, 'Lei da Mata Atlântica', r.lma.dentroHa < 0.01 * (r.lma.dentroHa + r.lma.foraHa) ? 'Fora da área de aplicação' : `Na área da Lei 11.428 – ${esc((r.lma.classes.find(c => !/corpo d/i.test(c.nome)) || {}).nome || '')}`, true, 'IBGE/MMA 2026');
    lin(i++, 'Unidades de conservação', r.ucs === null ? 'Base não carregada' : ucD.length ? ucD.map(x => { const sb = (r.ucSob || []).find(y => y.f === x.f); return `${esc(x.f.properties.nome)}${sb ? ` – ${rxF(sb.ha, 2)} ha (${rxF(sb.ha / (r.areaHa || 1) * 100, 1)}%)` : ''}`; }).join('; ') : r.ucs.length ? `Nenhuma no imóvel (mais próxima a ${rxF(r.ucs[0].km, 1)} km)` : 'Nenhuma a até 10 km', r.ucs === null ? null : !ucD.length, 'CNUC/MMA');
    const ti = (r.comun || []).filter(x => /ind[íi]gena/i.test(x.f.properties.grupo || '')), qu = (r.comun || []).filter(x => /quilomb/i.test(x.f.properties.grupo || ''));
    lin(i++, 'Terras indígenas', ti.length ? `${ti.length} a até 10 km (mais próxima a ${rxF(ti[0].km, 1)} km)` : 'Nenhuma a até 10 km', !ti.some(x => !x.km), 'Funai');
    lin(i++, 'Territórios quilombolas', qu.length ? `${qu.length} a até 10 km (mais próximo a ${rxF(qu[0].km, 1)} km)` : 'Nenhum a até 10 km', !qu.some(x => !x.km), 'Incra');
    lin(i++, 'Sítios arqueológicos', r.sitios ? `${r.sitios.dentro.length} no imóvel · ${r.sitios.perto.length} a até 1 km` : '–', r.sitios ? !r.sitios.dentro.length : null, 'IPHAN/CNSA');
    const embAt = r.emb.filter(x => x.f.properties['Situação'] !== 'Desembargado');
    lin(i++, 'Embargos ambientais', embAt.length ? `${embAt.length} embargo(s) ativo(s) no imóvel` : r.emb.length ? 'Apenas embargos já desembargados' : 'Nenhum', !embAt.length, 'IBAMA');
    lin(i++, 'PRAD, termo de compromisso ou TAC', !r.recup ? 'Base não carregada' : r.recup.dentro.length ? `${r.recup.dentro.length} registro(s) no imóvel` : r.recup.perto.length ? `Nenhum no imóvel · ${r.recup.perto.length} a até 500 m` : 'Nenhum', r.recup ? !r.recup.dentro.length : null, 'IAT (Monitora PRAD) / Ibama');
    if (r.inf) lin(i++, 'Autos de infração ambiental', r.inf.dentro.length ? `${r.inf.dentro.length} no imóvel (${r.inf.dentro.filter(x => rxInfAberta(x.f.properties)).length} em aberto)` : r.inf.perto.length ? `Nenhum no imóvel · ${r.inf.perto.length} a até 300 m` : 'Nenhum', !r.inf.dentro.some(x => rxInfAberta(x.f.properties) && rxInfArea(x.f.properties)), 'IAT');
    lin(i++, 'Alertas de desmatamento', r.alertas.length ? `${r.alertas.length} alerta(s) no imóvel` : 'Nenhum', !r.alertas.length, 'MapBiomas Alerta');
    lin(i++, 'Processos minerários', (r.min || []).length ? `${r.min.length} processo(s) sobre o imóvel` : 'Nenhum', !(r.min || []).length, 'ANM/SIGMINE');
    lin(i++, 'Setores de risco geológico', !r.riscoMapeado ? 'Município não mapeado pelo SGB' : (r.risco || []).length ? `${r.risco.length} setor(es) no imóvel` : 'Nenhum', !r.riscoMapeado ? null : !(r.risco || []).length, 'SGB');
    const mont = (r.decl[4] || {}).pct || 0;
    lin(i++, 'Encostas muito íngremes (> 45%)', r.decl.length ? (mont >= 0.5 ? `${rxF(mont, 1)}% do imóvel` : 'Não identificadas') : 'Relevo não processado', r.decl.length ? mont < 0.5 : null, 'Modelo digital de terreno');
    return tab(['Nº', 'Critério analisado', 'Resultado', 'Situação', 'Fonte'], L);
}


// ---------- logística e referência de valor da terra ----------
let RX_DERAL = null;
const RX_PORTO = { nome: 'Porto de Paranaguá', c: [-48.5235, -25.5005] };
function rxLogistica(alvo, feats) {
    const c = turf.centroid(alvo), cats = {};
    for (const f of feats) {
        const k = f.properties.categoria; let km;
        try { km = f.geometry.type === 'Point' ? turf.distance(c, f, { units: 'kilometers' }) : Math.min(...turf.flatten(f).features.map(l => turf.pointToLineDistance(c, l, { units: 'kilometers' }))); } catch (e) { continue; }
        if (!cats[k] || km < cats[k].km) cats[k] = { f, km };
    }
    cats['Porto'] = { f: { properties: { nome: RX_PORTO.nome } }, km: turf.distance(c, turf.point(RX_PORTO.c), { units: 'kilometers' }) };
    return cats;
}
function rxLogisticaHtml(r, tab) {
    if (!r.log) return '';
    const L = r.log, ord = [['Rodovia', 'Rodovia federal ou estadual mais próxima'], ['Cidade', 'Cidade mais próxima'], ['Armazém, silo ou cooperativa', 'Armazém, silo ou cooperativa'],
        ['Usina de açúcar / etanol', 'Usina de açúcar / etanol'], ['Frigorífico / abatedouro', 'Frigorífico / abatedouro'], ['Ferrovia', 'Ferrovia'], ['Aeroporto com voos (IATA)', 'Aeroporto com voos regulares'], ['Porto', 'Porto de exportação']];
    const lin = ord.map(([k, rot]) => [rot, L[k] ? esc(L[k].f.properties.nome || '') : '<span class="hint">não localizado na região</span>', L[k] ? `${rxF(L[k].km, L[k].km < 10 ? 1 : 0)} km` : '–']);
    return `<h4>Distâncias até a infraestrutura (em linha reta, do centro do imóvel)</h4>${tab(['Item', 'Mais próximo', 'Distância'], lin)}
      <p class="hint">Fonte: OpenStreetMap (mapeamento colaborativo) – algumas unidades podem não estar mapeadas; confirmar compradores e armazéns na região. A distância por estrada costuma ser 20–40% maior.</p>`;
}
function rxValorTerraHtml(u) {
    const D = RX_DERAL; if (!D) return '';
    const norm = t => String(t || '').replace(/\/PR$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const m = D.municipios[norm(u.C.municipio || '')]; if (!m) return '';
    const CL = D.classes, val = k => { if (m[k]) return m[k]; const i = CL.indexOf(k); for (let d = 1; d < CL.length; d++) { if (m[CL[i + d]]) return m[CL[i + d]]; if (m[CL[i - d]]) return m[CL[i - d]]; } return null; };
    const { r, area, uso, p } = u;
    const nat = uso.find(([k]) => /Vegetação (nativa|arbórea)/.test(k)), pv = Math.min(100, nat ? nat[1] : (p.veg_nativa_pct ?? 0)) / 100;
    // relevo -> classes de capacidade de uso (faixa mínima e máxima)
    const MAP = [['A-I', 'A-II'], ['A-II', 'A-III'], ['A-III', 'A-IV'], ['B-VI', 'B-VII'], ['B-VII', 'C-VIII']];
    const dec = r.decl && r.decl.length ? r.decl.map(d => d.pct / 100) : [0, 1, 0, 0, 0];
    const totD = dec.reduce((a, b) => a + b, 0) || 1, util = area * (1 - pv);
    let lo = area * pv * val('C-VIII'), hi = lo;
    dec.forEach((f, i) => { const ha = util * f / totD; const a = val(MAP[i][0]), b = val(MAP[i][1]); lo += ha * Math.min(a, b); hi += ha * Math.max(a, b); });
    const R = v => 'R$ ' + rxF(v, 0);
    const linhas = CL.map(k => `<td style="text-align:right">${m[k] ? rxF(m[k], 0) : '–'}</td>`).join('');
    return `<h4>Preço médio de terras em ${esc(m.nome)} – DERAL/SEAB ${D.ano} (R$/ha)</h4>
      <table class="rx-tab"><tr>${CL.map(k => `<th style="text-align:right">${k}</th>`).join('')}</tr><tr>${linhas}</tr></table>
      <p class="hint">Classes de capacidade de uso: A-I a A-IV terras de lavoura (da melhor para a mais restrita); B-VI e B-VII pastagem e silvicultura; C-VIII preservação. A classe "V" não é publicada.</p>
      <div class="cds"><div class="cd"><span>Faixa de referência para o imóvel</span><b>${R(lo)} a ${R(hi)}</b><small>${rxF(area, 1)} ha · ${R(lo / area)} a ${R(hi / area)} por ha</small></div>
        <div class="cd l2"><span>Como foi estimada</span><small>Área com vegetação nativa (${rxF(pv * 100, 0)}%) na classe C-VIII; o restante distribuído pelas classes de relevo do imóvel (plano → A-I/A-II, suave ondulado → A-II/A-III, ondulado → A-III/A-IV, forte ondulado → B-VI/B-VII). Não considera benfeitorias, localização exata, acesso, solo nem situação documental.</small></div></div>
      <p class="hint"><b>Referência, não é avaliação.</b> Para compra, venda, garantia bancária, partilha ou processo judicial é necessário laudo de avaliação conforme a NBR 14.653-3, com pesquisa de mercado e ART de engenheiro agrônomo – serviço oferecido pela CS Consultoria Ambiental. Fonte: ${esc(D.fonte)}.</p>`;
}

// ---------- certificado de autenticidade (PDF à parte, sem site nem link) ----------
const rxSemAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function rxCertDados(u) {
    const v = u.verif || {}, f = (x, c = 2) => x == null ? '–' : rxF(x, c);
    return [['Código de autenticidade', u.codigo || '–'], ['Imóvel (CAR)', v.car || u.nome], ['Município', v.mun ? (/\/[A-Z]{2}$/.test(v.mun) ? v.mun : v.mun + '/PR') : '–'], ['Área analisada', f(v.ha) + ' ha'],
        ['Localização (centro)', v.lat != null ? `${String(v.lat).replace('.', ',')}; ${String(v.lon).replace('.', ',')}` : '–'],
        ['Emitido em', u.quando.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })], ['Base de dados de', v.dados ? v.dados.split('-').reverse().join('/') : '–'],
        ['Alertas no relatório', `${v.alertas ? v.alertas.vermelho : 0} vermelho(s) · ${v.alertas ? v.alertas.amarelo : 0} amarelo(s)`],
        ['Embargos IBAMA na área', String(v.embargos ?? 0)], ['Alertas de desmatamento na área', String(v.desmate ?? 0)],
        ['Vegetação nativa', v.nativa == null ? '–' : f(v.nativa, 1) + '%'], ['Área com parcelas SIGEF', f(v.sigef_ha) + ' ha']];
}
function rxTextoQR(u) {   // texto curto (QR menos denso, lê fácil no celular)
    const d = Object.fromEntries(rxCertDados(u)), al = (u.verif || {}).alertas || {};
    return rxSemAcento(['CS Consultoria Ambiental - Raio-X do Imovel Rural', `Codigo: ${d['Código de autenticidade']}`, `CAR: ${d['Imóvel (CAR)']}`, `Municipio: ${d['Município']}`,
        `Area: ${d['Área analisada']}`, `Emitido em: ${d['Emitido em']}`, `Alertas: ${al.vermelho || 0} vermelho(s), ${al.amarelo || 0} amarelo(s)`].join('\n'));
}
function rxCertificadoHtml(u) {
    const logo = new URL('logo.png', location.href).href, cs = dadosGerais.cs_contato || {};
    const contato = [cs.site, cs.telefone, cs.email].filter(Boolean).map(esc).join('  ·  ');
    let qrSvg = ''; try { const q = qrcode(0, 'L'); q.addData(rxTextoQR(u)); q.make(); qrSvg = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true }); } catch (e) { }
    const L = rxCertDados(u);
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Certificado de autenticidade – ${esc(u.codigo || '')}</title><style>
@page { size: A4; margin: 0; } * { box-sizing: border-box; } body { margin: 0; font: 10.5pt/1.45 'Segoe UI', Arial, sans-serif; color: #1f2b25; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.f { width: 210mm; height: 297mm; padding: 12mm 14mm; position: relative; overflow: hidden; } .moldura { border: 2.5px solid #1b4d32; border-radius: 6mm; padding: 10mm 13mm 18mm; height: 273mm; position: relative; }
.moldura::before { content: ''; position: absolute; inset: 3mm; border: 1px solid #9cc5ab; border-radius: 4mm; pointer-events: none; }
.top { display: flex; justify-content: space-between; align-items: center; } .top img { height: 16mm; } .top .d { font-size: 9pt; color: #5f6d66; text-align: right; }
h1 { font-size: 22pt; margin: 8mm 0 1mm; color: #1b4d32; letter-spacing: .5px; text-align: center; } .sub { text-align: center; color: #5f6d66; margin: 0 0 6mm; }
.cod { text-align: center; margin: 0 auto 6mm; } .cod span { display: block; font-size: 9pt; color: #5f6d66; text-transform: uppercase; letter-spacing: 1.5px; }
.cod b { display: inline-block; font: 700 22pt Consolas, 'Courier New', monospace; color: #1b6b3a; border: 2px solid #1b6b3a; border-radius: 3mm; padding: 2mm 6mm; margin-top: 2mm; letter-spacing: 2px; }
.g { display: grid; grid-template-columns: 1fr 46mm; gap: 8mm; align-items: start; } table { width: 100%; border-collapse: collapse; } td { padding: 1.4mm 2mm; font-size: 9.5pt; border-bottom: 1px solid #e3ece6; vertical-align: top; }
td:first-child { color: #5f6d66; width: 46%; } td:last-child { font-weight: 600; word-break: break-all; } .qr svg { width: 46mm; height: 46mm; } .qr p { font-size: 8pt; color: #5f6d66; text-align: center; margin: 1mm 0 0; }
.txt { margin-top: 6mm; font-size: 9pt; text-align: justify; } .txt p { margin: 0 0 2.5mm; } .rod { position: absolute; left: 14mm; right: 14mm; bottom: 10mm; font-size: 8.5pt; color: #5f6d66; border-top: 1px solid #dfe8e2; padding-top: 3mm; display: flex; justify-content: space-between; }
</style></head><body><div class="f"><div class="moldura">
<div class="top"><img src="${logo}" alt="CS Consultoria Ambiental"><div class="d">Raio-X do Imóvel Rural<br>Diagnóstico Ambiental Rural</div></div>
<h1>Certificado de Autenticidade</h1><p class="sub">Relatório Raio-X do Imóvel Rural emitido pela CS Consultoria Ambiental</p>
<div class="cod"><span>Código de autenticidade</span><b>${esc(u.codigo || '–')}</b></div>
<div class="g"><table>${L.slice(1).map(([k, x]) => `<tr><td>${esc(k)}</td><td>${esc(x)}</td></tr>`).join('')}</table>
<div class="qr">${qrSvg}<p>O QR code contém o código e os dados principais deste certificado, legíveis pela câmera do celular, sem acesso a site.</p></div></div>
<div class="txt"><p>Certificamos que o relatório identificado acima foi emitido pela CS Consultoria Ambiental na data e hora indicadas, com os resultados aqui resumidos. O código de autenticidade é calculado a partir desses dados: qualquer alteração no relatório produz números diferentes dos registrados neste certificado.</p>
<p>Para conferir, compare o código impresso no rodapé de todas as páginas do relatório e os números acima com os do relatório recebido. Em caso de dúvida, a CS Consultoria Ambiental pode confirmar a emissão pelo código.</p>
<p>O relatório é uma análise automática sobre bases públicas oficiais e não substitui vistoria de campo nem consulta oficial aos órgãos ambientais.</p></div>
<div class="rod"><span>CS Consultoria Ambiental${contato ? ' · ' + contato : ''}</span><span>${esc(u.codigo || '')}</span></div>
</div></div></body></html>`;
}
