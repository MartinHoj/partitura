"""Une letra y acordes a las notas que leyó homr."""

from __future__ import annotations

import copy
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

from .texto_pdf import Texto, TextosDePagina, es_acorde

_POSICION = re.compile(r"imgpos:\s*(-?[\d.]+),\s*(-?[\d.]+)")
_GRADOS = {"m": "minor", "min": "minor", "": "major", "7": "dominant", "m7": "minor-seventh",
           "min7": "minor-seventh", "maj7": "major-seventh", "M7": "major-seventh", "dim": "diminished",
           "°": "diminished", "dim7": "diminished-seventh", "aug": "augmented", "+": "augmented",
           "sus4": "suspended-fourth", "sus": "suspended-fourth", "sus2": "suspended-second",
           "6": "major-sixth", "m6": "minor-sixth", "9": "dominant-ninth", "m9": "minor-ninth"}


@dataclass
class _Nota:
    elemento: ET.Element
    compas: int
    inicio: int
    x: float
    y: float
    cantable: bool


@dataclass
class _Sistema:
    voz: list[_Nota] = field(default_factory=list)
    todas: list[_Nota] = field(default_factory=list)


@dataclass(frozen=True)
class Resumen:
    silabas: int
    silabas_ubicadas: int
    acordes: int
    acordes_ubicados: int


def leer(xml: str) -> ET.Element:
    """homr anota la posición de cada nota en un comentario: hay que conservarlos."""
    return ET.fromstring(xml, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))


def _posicion(nota: ET.Element) -> tuple[float, float] | None:
    for hijo in nota:
        if hijo.tag is ET.Comment and (m := _POSICION.search(hijo.text or "")):
            return float(m[1]), float(m[2])
    return None


def _sistemas(raiz: ET.Element) -> list[_Sistema]:
    partes = raiz.findall("part")
    sistema_de_compas, actual = [], 0
    for i, compas in enumerate(partes[0].findall("measure")):
        salto = compas.find("print")
        if i and salto is not None and "yes" in (salto.get("new-system"), salto.get("new-page")):
            actual += 1
        sistema_de_compas.append(actual)
    sistemas = [_Sistema() for _ in range(actual + 1)]

    for n_parte, parte in enumerate(partes):
        for i, compas in enumerate(parte.findall("measure")):
            tiempo = inicio = 0
            for e in compas:
                duracion = int(e.findtext("duration") or 0) if e.tag in ("note", "backup", "forward") else 0
                if e.tag == "backup":
                    tiempo -= duracion
                elif e.tag == "forward":
                    tiempo += duracion
                elif e.tag == "note":
                    if e.find("chord") is None:
                        inicio = tiempo
                        tiempo += duracion
                    if (p := _posicion(e)) is None or i >= len(sistema_de_compas):
                        continue
                    sigue_ligada = any(t.get("type") == "stop" for t in e.findall("tie"))
                    nota = _Nota(e, i, inicio, *p, e.find("rest") is None and not sigue_ligada)
                    sistema = sistemas[sistema_de_compas[i]]
                    sistema.todas.append(nota)
                    if n_parte == 0:
                        sistema.voz.append(nota)
    return sistemas


def alinear(silabas: list[float], notas: list[float], descarte: float = 400) -> list[int | None]:
    """Asigna sílabas a notas sin cruzarlas, con la menor distancia total.

    Saltear una sílaba cuesta caro; saltear una nota (melisma) es gratis.
    """
    n, m = len(silabas), len(notas)
    costo = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        costo[i][0] = i * descarte
        for j in range(1, m + 1):
            costo[i][j] = min(
                costo[i][j - 1],
                costo[i - 1][j] + descarte,
                costo[i - 1][j - 1] + abs(silabas[i - 1] - notas[j - 1]),
            )
    resultado: list[int | None] = [None] * n
    i, j = n, m
    while i and j:
        if costo[i][j] == costo[i][j - 1]:
            j -= 1
        elif costo[i][j] == costo[i - 1][j] + descarte:
            i -= 1
        else:
            i, j = i - 1, j - 1
            resultado[i] = j
    return resultado


def _agregar_letra(nota: ET.Element, silaba: Texto, estrofa: int, viene_de_guion: bool) -> None:
    letra = ET.SubElement(nota, "lyric", number=str(estrofa))
    lugar = {(False, False): "single", (False, True): "begin", (True, True): "middle", (True, False): "end"}
    ET.SubElement(letra, "syllabic").text = lugar[viene_de_guion, silaba.guion]
    ET.SubElement(letra, "text").text = silaba.contenido


def armar_acorde(cifrado: str) -> ET.Element:
    m = re.match(r"^([A-G])([#b♯♭]?)(.*?)(?:/([A-G])([#b♯♭]?))?$", cifrado)
    if not m:
        raise ValueError(f"No es un acorde: {cifrado}")
    alteracion = {"#": "1", "♯": "1", "b": "-1", "♭": "-1"}
    armonia = ET.Element("harmony")
    raiz = ET.SubElement(armonia, "root")
    ET.SubElement(raiz, "root-step").text = m[1]
    if m[2]:
        ET.SubElement(raiz, "root-alter").text = alteracion[m[2]]
    tipo = ET.SubElement(armonia, "kind", text=m[3])
    tipo.text = _GRADOS.get(m[3], "major" if not m[3].startswith("m") else "minor")
    if m[4]:
        bajo = ET.SubElement(armonia, "bass")
        ET.SubElement(bajo, "bass-step").text = m[4]
        if m[5]:
            ET.SubElement(bajo, "bass-alter").text = alteracion[m[5]]
    return armonia


def _insertar_acorde(compas: ET.Element, inicio: int, armonia: ET.Element) -> None:
    tiempo = 0
    for indice, e in enumerate(list(compas)):
        if e.tag != "note" or e.find("chord") is not None:
            continue
        duracion = int(e.findtext("duration") or 0)
        if tiempo <= inicio < tiempo + duracion:
            if inicio > tiempo:
                ET.SubElement(armonia, "offset").text = str(inicio - tiempo)
            compas.insert(indice, armonia)
            return
        tiempo += duracion
    compas.append(armonia)


def unir(raiz: ET.Element, textos: TextosDePagina) -> Resumen:
    sistemas = [s for s in _sistemas(raiz) if s.voz]
    alturas = [sum(n.y for n in s.voz) / len(s.voz) for s in sistemas]
    compases = raiz.findall("part")[0].findall("measure")
    silabas = ubicadas = acordes_ubicados = 0
    abiertas: dict[int, bool] = {}  # Estrofas con una palabra que sigue en la próxima sílaba o sistema.

    for n, sistema in enumerate(sistemas):
        # La letra va entre el pentagrama de la voz y lo que tenga debajo.
        debajo = [x.y for x in sistema.todas if x.y > alturas[n] + 130]
        limite = min(debajo, default=alturas[n] + 300)
        propios = _estrofas([r for r in textos.renglones if alturas[n] + 40 < r[0].y < limite])
        cantables = [x for x in sistema.voz if x.cantable]
        for estrofa, renglon in enumerate(propios, 1):
            palabras = [t for t in renglon if any(c.isalpha() for c in t.contenido)]
            asignadas = alinear([t.centro for t in palabras], [x.x for x in cantables])
            silabas += len(palabras)
            for texto, j in zip(palabras, asignadas):
                if j is not None:
                    _agregar_letra(cantables[j].elemento, texto, estrofa, abiertas.get(estrofa, False))
                    ubicadas += 1
                abiertas[estrofa] = texto.guion

    for acorde in sorted(textos.acordes, key=lambda a: a.x0, reverse=True):
        encima = [n for n, y in enumerate(alturas) if 0 < y - acorde.y < 400]
        if not encima:
            continue
        sistema = sistemas[min(encima, key=lambda n: alturas[n] - acorde.y)]
        candidatas = [x for x in sistema.todas if x.elemento.find("rest[@measure='yes']") is None]
        nota = min(candidatas or sistema.todas, key=lambda x: abs(x.x - acorde.x0 - 20))
        _insertar_acorde(compases[nota.compas], nota.inicio, armar_acorde(acorde.contenido))
        acordes_ubicados += 1
    return Resumen(silabas, ubicadas, len(textos.acordes), acordes_ubicados)


def _estrofas(renglones: list[list[Texto]]) -> list[list[Texto]]:
    """Se queda con la letra y descarta acordes, nombres de parte y restos.

    El renglón con más sílabas manda; otra estrofa tiene que usar su misma
    fuente y ser comparable en largo.
    """
    letra = [r for r in renglones if not all(es_acorde(t.contenido) for t in r)]
    letra = [r for r in letra if not re.fullmatch(r"(?i)pno\.?|piano|voz|voice", r[0].contenido)]
    if not letra:
        return []
    principal = max(letra, key=len)
    return [r for r in letra if r[0].fuente == principal[0].fuente and len(r) * 2 >= len(principal)]


def _pentagramas(parte: ET.Element) -> int:
    return max((int(e.text or 1) for e in parte.iter("staves")), default=1)


def _duracion(compas: ET.Element) -> int:
    posicion = largo = 0
    for e in compas:
        valor = int(e.findtext("duration") or 0)
        if e.tag == "backup":
            posicion -= valor
        elif e.tag == "forward" or (e.tag == "note" and e.find("chord") is None and e.find("grace") is None):
            posicion += valor
        largo = max(largo, posicion)
    return largo


def _en_silencio(hermana: ET.Element, modelo: ET.Element) -> list[ET.Element]:
    """Compases vacíos para una parte que no aparece en la página, con los tiempos de una que sí está."""
    pentagramas = _pentagramas(modelo)
    compases = []
    for i, original in enumerate(hermana.findall("measure")):
        compas = ET.Element("measure", {"number": original.get("number", "")})
        for atributos in original.findall("attributes"):
            copia = ET.SubElement(compas, "attributes")
            copia.extend(e for e in atributos if e.tag in ("divisions", "time") or (e.tag == "key" and not e.get("number")))
            if i == 0:
                if pentagramas > 1:
                    ET.SubElement(copia, "staves").text = str(pentagramas)
                copia.extend(modelo.findall("measure[1]/attributes[1]/clef"))
        duracion = str(_duracion(original))
        for n in range(1, pentagramas + 1):
            if n > 1:
                ET.SubElement(ET.SubElement(compas, "backup"), "duration").text = duracion
            nota = ET.SubElement(compas, "note")
            ET.SubElement(nota, "rest", {"measure": "yes"})
            ET.SubElement(nota, "duration").text = duracion
            ET.SubElement(nota, "voice").text = str(n)
            if pentagramas > 1:
                ET.SubElement(nota, "staff").text = str(n)
        compases.append(compas)
    return compases


def _ubicar(partes: list[ET.Element], modelo: list[ET.Element]) -> list[int]:
    """A qué parte del modelo corresponde cada una. Empieza por abajo, donde va el piano, y compara los pentagramas."""
    lugares: list[int] = []
    libre = len(modelo) - 1
    for faltan, parte in zip(range(len(partes) - 1, -1, -1), reversed(partes)):
        iguales = (j for j in range(libre, faltan - 1, -1) if _pentagramas(modelo[j]) == _pentagramas(parte))
        lugar = next(iguales, libre)
        lugares.insert(0, lugar)
        libre = lugar - 1
    return lugares


def juntar_paginas(paginas: list[ET.Element]) -> ET.Element:
    """Concatena páginas en una sola partitura, sin repetir clave, armadura ni compás."""
    if not paginas:
        raise ValueError("Ninguna página tiene música")
    base = copy.deepcopy(max(paginas, key=lambda p: len(p.findall("part"))))
    modelo = copy.deepcopy(base.findall("part"))
    destino = base.findall("part")
    for parte in destino:
        for compas in parte.findall("measure"):
            parte.remove(compas)
    for n, pagina in enumerate(paginas):
        partes = pagina.findall("part")
        lugares = _ubicar(partes, modelo)
        for i, parte in enumerate(destino):
            nuevos = partes[lugares.index(i)].findall("measure") if i in lugares else _en_silencio(partes[0], modelo[i])
            if n and nuevos and nuevos[0].find("print") is None:
                nuevos[0].insert(0, ET.Element("print", {"new-system": "yes"}))
            parte.extend(nuevos)
    for parte in destino:
        vigente: dict[tuple[str, str | None], bytes] = {}
        for numero, compas in enumerate(parte.findall("measure"), 1):
            compas.set("number", str(numero))
            for atributos in compas.findall("attributes"):
                for e in list(atributos):
                    if e.tag not in ("key", "time", "clef"):
                        continue
                    clave, valor = (e.tag, e.get("number")), ET.tostring(e).strip()
                    if vigente.get(clave) == valor:
                        atributos.remove(e)
                    vigente[clave] = valor
    return base
