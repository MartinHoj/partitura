"""Letra y acordes que un PDF digital trae como texto.

homr solo lee notas. Si el PDF salió de un programa de notación, la letra y el
cifrado están como texto con posición, y se leen de ahí sin OCR.
"""

from __future__ import annotations

import ctypes
import re
from collections import Counter
from dataclasses import dataclass

import numpy as np
import pypdfium2 as pdfium
import pypdfium2.raw as raw

DPI = 300
_ESCALA_TINTA = 3
_FUENTES_MUSICALES = re.compile(r"maestro|opus|bravura|leland|petrucci|emmentaler|sonata|engraverfont", re.I)
_ACORDE = re.compile(
    r"^[A-G][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M|\+|°|ø)?\d{0,2}"
    r"(?:(?:sus|add|maj|b|#|♯|♭)\d{1,2}|\((?:add|sus|b|#|♯|♭|maj|omit|no)*\d{1,2}\))*"
    r"(?:/[A-G][#b♯♭]?)?$"
)


@dataclass(frozen=True)
class Texto:
    """Un fragmento de texto; las coordenadas son píxeles de la página a DPI."""

    contenido: str
    x0: float
    x1: float
    y: float
    fuente: str = ""

    @property
    def centro(self) -> float:
        return (self.x0 + self.x1) / 2


@dataclass(frozen=True)
class TextosDePagina:
    renglones: list[list[Texto]]
    acordes: list[Texto]


def es_acorde(texto: str) -> bool:
    return bool(_ACORDE.match(texto))


@dataclass(frozen=True)
class _Caracter:
    c: str
    x0: float
    x1: float
    y: float
    fuente: str
    visible: bool


def _caracteres(pagina: pdfium.PdfPage) -> list[_Caracter]:
    alto = pagina.get_height()
    tinta = np.array(pagina.render(scale=_ESCALA_TINTA).to_pil().convert("L")) < 140
    texto = pagina.get_textpage()
    escala = DPI / 72
    salida = []
    for i in range(texto.count_chars()):
        c = chr(raw.FPDFText_GetUnicode(texto, i))
        if not c.strip():
            continue
        izq, abajo, der, arriba = texto.get_charbox(i)
        recorte = tinta[
            max(0, int((alto - arriba) * _ESCALA_TINTA)) : max(0, int((alto - abajo) * _ESCALA_TINTA) + 1),
            max(0, int(izq * _ESCALA_TINTA)) : max(0, int(der * _ESCALA_TINTA) + 1),
        ]
        x, y = ctypes.c_double(), ctypes.c_double()
        raw.FPDFText_GetCharOrigin(texto, i, x, y)
        nombre, marcas = ctypes.create_string_buffer(120), ctypes.c_int()
        raw.FPDFText_GetFontInfo(texto, i, nombre, 120, marcas)
        salida.append(
            _Caracter(
                c, izq * escala, der * escala, (alto - y.value) * escala,
                nombre.value.decode(errors="ignore"),
                bool(recorte.size) and float(recorte.mean()) > 0.08,
            )
        )
    return salida


def _fragmentos(renglon: list[_Caracter], hueco: float) -> list[list[_Caracter]]:
    grupos: list[list[_Caracter]] = []
    for c in sorted(renglon, key=lambda c: c.x0):
        if grupos and c.x0 - grupos[-1][-1].x1 <= hueco:
            grupos[-1].append(c)
        else:
            grupos.append([c])
    return grupos


def _renglones(caracteres: list[_Caracter]) -> list[list[_Caracter]]:
    """Agrupa por línea de base y descarta los renglones tapados.

    Los PDFs recortados conservan debajo el texto de otras páginas. Un renglón
    real tiene tinta en todas sus letras; uno tapado, solo donde algo coincide.
    """
    unicos = {(c.c, round(c.x0 / 2), round(c.y / 2)): c for c in caracteres}
    grupos: list[list[_Caracter]] = []
    for c in sorted(unicos.values(), key=lambda c: c.y):
        if grupos and abs(c.y - grupos[-1][0].y) <= 3:
            grupos[-1].append(c)
        else:
            grupos.append([c])
    return [g for g in grupos if sum(c.visible for c in g) / len(g) >= 0.85]


def _a_texto(grupo: list[_Caracter]) -> Texto:
    return Texto("".join(c.c for c in grupo), grupo[0].x0, max(c.x1 for c in grupo), grupo[0].y, grupo[0].fuente)


def leer_textos(pagina: pdfium.PdfPage) -> TextosDePagina:
    todos = _caracteres(pagina)
    comunes = [c for c in todos if not _FUENTES_MUSICALES.search(c.fuente)]
    alteraciones = [c for c in todos if _FUENTES_MUSICALES.search(c.fuente) and c.c in "#b♯♭" and c.visible]

    por_fuente: dict[str, list[_Caracter]] = {}
    for c in comunes:
        por_fuente.setdefault(c.fuente, []).append(c)

    renglones, candidatos = [], []
    for fuente, caracteres in por_fuente.items():
        for renglon in _renglones(caracteres):
            renglones.append([_a_texto(g) for g in _fragmentos(renglon, hueco=4)])
            cercanas = [
                a for a in alteraciones
                if any(abs(a.y - c.y) < 25 and -4 <= a.x0 - c.x1 <= 14 for c in renglon)
            ]
            for grupo in _fragmentos(renglon + cercanas, hueco=14):
                texto = _a_texto(grupo)
                if es_acorde(texto.contenido):
                    candidatos.append((fuente, texto))

    # El cifrado comparte fuente. Así no se confunde con letras de ensayo (A, B).
    acordes = []
    if candidatos:
        fuente_del_cifrado = Counter(f for f, _ in candidatos).most_common(1)[0][0]
        acordes = [t for f, t in candidatos if f == fuente_del_cifrado]
    return TextosDePagina(renglones, acordes)
