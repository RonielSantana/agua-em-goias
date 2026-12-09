# Bacias (UPGRHs) de Goiás para a área site/saneago: gera site/saneago/geo/bacias.json com
#   - as 11 Unidades de Planejamento e Gestão de Recursos Hídricos (UPGRHs) do Plano Estadual de Recursos Hídricos
#     (PERH-GO, SEMAD), com o contorno simplificado (para o mapa e para achar a bacia de cada captação);
#   - para cada município: a bacia da sede (setor urbano do distrito-sede, Censo) e as bacias em que ele tem território.
# Fonte: GeoDados.gdb do PERH-GO (camadas "UPGRHs" e "Setores_Censitarios_Agrupados"), baixado do link "Geodados" em
# https://goias.gov.br/meioambiente/srh/gepac/planos-de-recursos-hidricos/ . O .gdb não fica no repositório.
# Roda uma vez (as bacias e as sedes não mudam): python scripts/bacias-geo.py <pasta>/GeoDados.gdb
# Precisa de pyogrio e shapely (pip install pyogrio shapely). Datum: o .gdb está em SAD69 (EPSG:4618) e a malha dos
# municípios em SIRGAS 2000; a diferença (dezenas de metros) não muda a bacia na escala usada.
import json, sys, os
import pyogrio
from shapely import from_wkb, make_valid, simplify, area, intersection, union_all
from shapely.geometry import mapping, shape

GDB = sys.argv[1]
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SAIDA = os.path.join(RAIZ, "site", "saneago", "geo", "bacias.json")
MUNICIPIOS = os.path.join(RAIZ, "site", "saneago", "geo", "go-municipios.json")
TOLERANCIA = 0.001  # graus (~100 m): contorno guardado no site
MINIMO_TOCA = 0.01  # o município "toca" a bacia com pelo menos 1% do território (tira as lascas de borda)

# código do .gdb → nome usado na lista de UPGRHs da SEMAD e bacia principal (a área confere com a da lista)
NOMES = {
    "AGAA": ("Alto Araguaia", "Araguaia"),
    "AGMA": ("Médio Araguaia", "Araguaia"),
    "RV": ("Rio Vermelho", "Araguaia"),
    "AGMT": ("Médio Tocantins", "Tocantins"),
    "AGRP": ("Rio Paranã", "Tocantins"),
    "RAAGRM": ("Almas e Alto Maranhão", "Tocantins"),
    "AGRSF": ("Rio São Francisco (Estadual)", "São Francisco"),
    "CVCA": ("Baixo Paranaíba", "Paranaíba"),
    "CVPGSM": ("Corumbá, Veríssimo e São Marcos", "Paranaíba"),
    "MP": ("Rio Meia Ponte", "Paranaíba"),
    "TB": ("Rio dos Bois", "Paranaíba"),
}


def camada(nome):
    meta, _, geo, dados = pyogrio.raw.read(GDB, layer=nome)
    campos = {k: list(v) for k, v in zip(meta["fields"], dados)}
    return [make_valid(g) for g in from_wkb(geo)], campos


geos, campos = camada("UPGRHs")
bacias = []
for g, cod, km2 in zip(geos, campos["UPGRH"], campos["AREA_KM2"]):
    nome, principal = NOMES[cod]
    bacias.append({"id": cod, "nome": nome, "principal": principal, "areaKm2": round(float(km2)), "geo": g})
assert len(bacias) == 11, len(bacias)

# sede: setor urbano do distrito-sede (código do distrito termina em 05)
geos, campos = camada("Setores_Censitarios_Agrupados")
sedes = {}
for g, tipo, dist in zip(geos, campos["TIPO"], campos["CD_GEOCODD"]):
    dist = str(dist)
    if tipo == "URBANO" and dist.endswith("05"):
        sedes[dist[:6]] = g.representative_point()


def bacia_do_ponto(p):
    for b in bacias:
        if b["geo"].contains(p):
            return b["id"]
    return min(bacias, key=lambda b: b["geo"].distance(p))["id"]  # na borda do estado: a mais próxima


municipios = {}
malha = json.load(open(MUNICIPIOS, encoding="utf-8"))
for f in malha["features"]:
    ib = f["properties"]["ibge"]
    m = make_valid(shape(f["geometry"]))
    total = area(m)
    toca = []
    for b in bacias:
        parte = area(intersection(m, b["geo"])) / total
        if parte >= MINIMO_TOCA:
            toca.append([b["id"], round(parte * 100, 1)])
    toca.sort(key=lambda x: -x[1])
    sede = bacia_do_ponto(sedes[ib]) if ib in sedes else (toca[0][0] if toca else None)
    municipios[ib] = {"sede": sede, "toca": toca, **({} if ib in sedes else {"semSede": True})}

geojson = {"type": "FeatureCollection", "features": [
    {"type": "Feature", "properties": {"id": b["id"], "nome": b["nome"], "principal": b["principal"]},
     "geometry": mapping(simplify(b["geo"], TOLERANCIA, preserve_topology=True))} for b in bacias]}


def arredonda(o):
    if isinstance(o, float):
        return round(o, 4)
    if isinstance(o, (list, tuple)):
        return [arredonda(x) for x in o]
    if isinstance(o, dict):
        return {k: arredonda(v) for k, v in o.items()}
    return o


saida = {
    "fonte": "UPGRHs do Plano Estadual de Recursos Hídricos de Goiás (PERH-GO, SEMAD), GeoDados.gdb; sede pelo setor urbano do distrito-sede (Censo IBGE)",
    "bacias": [{k: b[k] for k in ("id", "nome", "principal", "areaKm2")} for b in bacias],
    "municipios": municipios,
    "geo": arredonda(geojson),
}
json.dump(saida, open(SAIDA, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
n_toca = sum(len(m["toca"]) for m in municipios.values())
print(f"{len(bacias)} bacias; {len(municipios)} municípios ({sum(1 for m in municipios.values() if m.get('semSede'))} sem sede no Censo); "
      f"{n_toca} pares município×bacia; {os.path.getsize(SAIDA) // 1024} KB em {SAIDA}")
