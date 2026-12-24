"""Une letra y acordes a las notas que leyó homr."""

from __future__ import annotations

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


def _agregar_letra(nota: ET.Element, silaba: str, estrofa: int) -> None:
    letra = ET.SubElement(nota, "lyric", number=str(estrofa))
    ET.SubElement(letra, "syllabic").text = "single"
    ET.SubElement(letra, "text").text = silaba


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
                    _agregar_letra(cantables[j].elemento, texto.contenido, estrofa)
                    ubicadas += 1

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


def juntar_paginas(paginas: list[ET.Element]) -> ET.Element:
    """Concatena páginas en una sola partitura, sin repetir clave, armadura ni compás."""
    base = paginas[0]
    for i, parte in enumerate(base.findall("part")):
        for pagina in paginas[1:]:
            otras = pagina.findall("part")
            if len(otras) != len(base.findall("part")):
                raise ValueError("Las páginas no tienen la misma cantidad de partes")
            nuevos = otras[i].findall("measure")
            if nuevos and nuevos[0].find("print") is None:
                nuevos[0].insert(0, ET.Element("print", {"new-system": "yes"}))
            parte.extend(nuevos)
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
