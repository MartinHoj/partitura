"""Letra y acordes de una página escaneada o fotografiada, que no trae texto.

Primero borra la música, y con lo que queda junta letras en trozos de renglón.
Cada trozo lo lee un modelo de PaddleOCR. El resultado tiene la misma forma que
el de un PDF digital.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import cache

import cv2
import numpy as np

from .modelos import CARPETA, LECTOR
from .texto_pdf import Texto, TextosDePagina, es_acorde

# Medidas en píxeles, a 300 por pulgada.
_MAX_PALABRA, _MAX_LETRA, _MIN_LETRA = 260, 75, 14
_MAX_GUION = 45
_ALTO = 48
"""El alto con el que se entrenó el lector."""
_MIN_CONFIANZA = 0.6
_MIN_ESPACIO = 0.1
"""En una letra apretada, el lector ve los espacios con poca seguridad."""
_GUIONES = "-‐‑‒–—"
_SIGNOS = " ,.;:!?¡¿'’()_" + _GUIONES
_DE_ACORDES = "ABCDEFGmMinajdsu#b♯♭/()+°0123456789"


@dataclass(frozen=True)
class _Mancha:
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def alto(self) -> float:
        return self.y1 - self.y0

    @property
    def medio(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def es_letra(self) -> bool:
        return self.alto >= _MIN_LETRA


@dataclass(frozen=True)
class _Trozo:
    """Letras seguidas de un renglón, con sus guiones."""

    manchas: tuple[_Mancha, ...]

    @property
    def x0(self) -> float:
        return self.manchas[0].x0

    @property
    def x1(self) -> float:
        return max(m.x1 for m in self.manchas)

    @property
    def base(self) -> float:
        """Donde se apoyan las letras. Las que bajan, como la g, son las menos."""
        return float(np.median([m.y1 for m in self.manchas if m.es_letra] or [self.manchas[0].medio + 12]))

    @property
    def alto(self) -> float:
        return max((m.alto for m in self.manchas if m.es_letra), default=0)


def enderezar(imagen: np.ndarray) -> np.ndarray:
    """Gira la página hasta que los pentagramas queden horizontales."""
    chica = cv2.resize(_emparejar(imagen), None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    tinta = 255 - chica
    alto, ancho = tinta.shape

    def girar(que: np.ndarray, grados: float, **mas) -> np.ndarray:
        h, w = que.shape[:2]
        return cv2.warpAffine(que, cv2.getRotationMatrix2D((w / 2, h / 2), grados, 1), (w, h), **mas)

    def parejo(grados: float) -> float:
        # Con las líneas horizontales, la tinta se junta en pocas filas.
        filas = girar(tinta, grados)[:, ancho // 10 : -ancho // 10].sum(axis=1, dtype=np.float64)
        return float(np.square(np.diff(filas)).sum())

    grueso = max(np.arange(-6, 6.01, 0.5), key=parejo)
    fino = max(np.arange(grueso - 0.5, grueso + 0.51, 0.1), key=parejo)
    if abs(fino) < 0.15:
        return imagen
    return girar(imagen, fino, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def _emparejar(imagen: np.ndarray) -> np.ndarray:
    """Papel blanco y parejo, aunque la foto tenga sombras."""
    gris = cv2.cvtColor(imagen, cv2.COLOR_RGB2GRAY)
    chica = cv2.resize(gris, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    papel = cv2.medianBlur(cv2.dilate(chica, np.ones((9, 9), np.uint8)), 21)
    papel = cv2.resize(papel, (gris.shape[1], gris.shape[0]), interpolation=cv2.INTER_LINEAR)
    return cv2.divide(gris, papel, scale=255)


def _separar(pareja: np.ndarray) -> tuple[np.ndarray, list[_Mancha]]:
    """Borra lo que no puede ser texto y devuelve lo demás, mancha por mancha.

    Las notas, claves y barras tocan las líneas del pentagrama: entre todas
    forman una mancha mucho más grande que una palabra.
    """
    _, manchas, datos, _ = cv2.connectedComponentsWithStats((pareja < 170).astype(np.uint8), connectivity=8)
    ancho, alto, tinta = datos[:, cv2.CC_STAT_WIDTH], datos[:, cv2.CC_STAT_HEIGHT], datos[:, cv2.CC_STAT_AREA]
    musica = (ancho > _MAX_PALABRA) | (alto > _MAX_LETRA)
    # Una ligadura o la raya que sostiene una sílaba: largas y finas.
    raya = (ancho > _MAX_GUION) & ((alto < _MIN_LETRA) | ((ancho > 3 * alto) & (tinta < 0.35 * ancho * alto)))
    recuadro = ~musica & (alto > 45) & (ancho > 45) & (tinta < 0.3 * ancho * alto)
    mota = (ancho < 4) & (alto < 4)
    sobra = musica | raya | recuadro
    musica[0] = sobra[0] = recuadro[0] = False
    # Las letras de ensayo van recuadradas y parecen acordes.
    marcos = datos[recuadro, :4]

    # Adentro de un pentagrama quedan puntos y pedazos de línea.
    adentro = cv2.morphologyEx(musica[manchas].astype(np.uint8), cv2.MORPH_CLOSE, np.ones((41, 1), np.uint8))
    quedan = []
    for i in np.flatnonzero(~sobra & ~mota):
        x, y, w, h = (int(v) for v in datos[i, :4])
        if i == 0:
            continue
        if adentro[y : y + h, x : x + w].mean() > 0.6 or any(
            mx < x and my < y and x + w < mx + mw and y + h < my + mh for mx, my, mw, mh in marcos
        ):
            sobra[i] = True
        else:
            quedan.append(_Mancha(x, y, x + w, y + h))
    borrar = cv2.dilate(sobra[manchas].astype(np.uint8), np.ones((5, 5), np.uint8))
    return np.where(borrar == 1, 255, pareja).astype(np.uint8), quedan


def _trozos(manchas: list[_Mancha]) -> list[_Trozo]:
    """Junta letras vecinas. Un hueco grande corta: el lector pierde lo que está muy separado."""
    cadenas: list[list[_Mancha]] = []
    for m in sorted(manchas, key=lambda m: m.x0):
        guion = not m.es_letra and m.x1 - m.x0 >= 1.5 * m.alto and m.x1 - m.x0 >= 9
        if not m.es_letra and not guion:
            continue  # El punto de la i, un acento o una coma: van en el recorte, pero no lo definen.
        mejor, menor = None, float("inf")
        for cadena in cadenas:
            letras = [c for c in cadena[-6:] if c.es_letra]
            ultima = letras[-1] if letras else cadena[-1]
            alto = max((c.alto for c in letras), default=30)
            hueco = m.x0 - max(c.x1 for c in cadena[-3:])
            if hueco > 2.2 * alto or hueco < -alto:
                continue
            arriba = min((c.y0 for c in letras), default=ultima.medio - 15)
            abajo = max((c.y1 for c in letras), default=ultima.medio + 15)
            encimadas = min(m.y1, abajo) - max(m.y0, arriba)
            desvio = abs(m.medio - (arriba + abajo) / 2)
            if encimadas >= 0.4 * min(m.alto, abajo - arriba) and desvio < 0.6 * alto and hueco + 3 * desvio < menor:
                mejor, menor = cadena, hueco + 3 * desvio
        if mejor is None:
            cadenas.append([m])
        else:
            mejor.append(m)
    # Los signos ¿ y ¡ van más abajo que las letras, y quedan aparte de su palabra.
    for cadena in sorted(cadenas, key=lambda c: c[0].x0, reverse=True):
        este = _Trozo(tuple(cadena))
        for otra in cadenas:
            proximo = _Trozo(tuple(otra))
            alto = max(este.alto, proximo.alto)
            if este.alto and proximo.alto and 0 <= proximo.x0 - este.x1 < 0.6 * alto and abs(este.base - proximo.base) < 0.5 * alto:
                cadena += otra
                cadenas = [c for c in cadenas if c is not otra]
                break
    trozos = [_Trozo(tuple(c)) for c in cadenas]
    de_letras = [t for t in trozos if t.alto]
    # La tilde de una ñ parece un guion, pero tiene letras debajo.
    return de_letras + [
        t for t in trozos
        if not t.alto and not any(d.x0 < t.x1 and t.x0 < d.x1 and abs(d.base - t.manchas[0].medio) < 60 for d in de_letras)
    ]


@cache
def _lector():
    import onnxruntime

    opciones = onnxruntime.SessionOptions()
    opciones.intra_op_num_threads = opciones.inter_op_num_threads = 1
    opciones.enable_cpu_mem_arena = False
    sesion = onnxruntime.InferenceSession(str(CARPETA / f"{LECTOR}.onnx"), sess_options=opciones, providers=["CPUExecutionProvider"])
    return sesion, ["", *sesion.get_modelmeta().custom_metadata_map["character"].splitlines(), " "]


def _es_de_letra(c: str) -> bool:
    return c == "" or c in _SIGNOS or c.isdigit() and c.isascii() or (c.isalpha() and ord(c) < 0x180 and c not in "ªº")


@dataclass(frozen=True)
class _Lectura:
    letras: tuple[tuple[str, float, float], ...]
    """Cada letra, dónde está su centro en la página, y con cuánta seguridad se leyó."""

    @property
    def texto(self) -> str:
        return "".join(c for c, _, _ in self.letras).strip()

    @property
    def confianza(self) -> float:
        return float(np.mean([p for _, _, p in self.letras])) if self.letras else 0.0


def _probabilidades(limpia: np.ndarray, trozo: _Trozo, hasta: float) -> tuple[np.ndarray, float, float]:
    """Lo que el lector ve en cada paso, dónde empieza el recorte, y cuántos píxeles de la página avanza por paso.

    El recorte no pasa de `hasta`, donde empieza el trozo siguiente.
    """
    aire = 0.3 * max(trozo.alto, 30)
    arriba, abajo = min(m.y0 for m in trozo.manchas) - aire, max(m.y1 for m in trozo.manchas) + aire
    x0, x1 = trozo.x0 - aire, min(trozo.x1 + 2.5 * aire, hasta)  # El punto final queda más lejos.
    escala = _ALTO / (abajo - arriba)
    w = max(16, round((x1 - x0) * escala))
    recorte = cv2.warpAffine(limpia, np.float32([[escala, 0, -x0 * escala], [0, escala, -arriba * escala]]), (w, _ALTO),
                             flags=cv2.INTER_AREA, borderValue=255)
    # El modelo se entrenó con recortes de 320 de ancho: uno más corto se completa.
    lienzo = np.zeros((_ALTO, max(320, w)), np.float32)
    lienzo[:, :w] = (recorte.astype(np.float32) / 255 - 0.5) / 0.5
    salida = _lector()[0].run(None, {"x": np.repeat(lienzo[None, None], 3, axis=1)})[0][0]
    return salida, x0, lienzo.shape[1] / len(salida) / escala


def _descifrar(vista: tuple[np.ndarray, float, float], permitidas: np.ndarray) -> _Lectura:
    pasos, x0, avance = vista
    pasos = np.where(permitidas, pasos, 0)
    elegidas, seguridad = pasos.argmax(axis=1), pasos.max(axis=1)
    espacio = pasos.shape[1] - 1
    elegidas[(elegidas == 0) & (pasos[:, espacio] > _MIN_ESPACIO)] = espacio
    nombres = _lector()[1]
    leidas = [i for i, c in enumerate(elegidas) if c and (i == 0 or elegidas[i - 1] != c)]
    # Una i a la que se le perdió el punto sigue siendo una i.
    return _Lectura(tuple((nombres[elegidas[i]].replace("ı", "i"), x0 + (i + 0.5) * avance, float(seguridad[i])) for i in leidas))


def _repasar(silaba: str) -> str:
    """Arregla lo que el lector confunde. Una raya entre dos vocales las une en la misma nota."""
    silaba = re.sub(r"(?<=[^\W\d_])_+(?=[^\W\d_])", "‿", silaba).strip("_")
    if any(c.isalpha() for c in silaba):
        silaba = silaba.replace("1", "i").replace("0", "o")
    return silaba


def _silabas(lectura: _Lectura, base: float, alto: float) -> list[Texto]:
    """Corta en espacios y guiones."""
    silabas: list[Texto] = []
    actual: list[tuple[str, float, float]] = []

    def cerrar(guion: bool) -> None:
        if actual:
            medio = alto * 0.25
            if contenido := _repasar("".join(c for c, _, _ in actual)):
                silabas.append(Texto(contenido, actual[0][1] - medio, actual[-1][1] + medio, base, guion=guion))
            actual.clear()
        elif guion and silabas:
            ultima = silabas.pop()
            silabas.append(Texto(ultima.contenido, ultima.x0, ultima.x1, ultima.y, guion=True))

    for letra in lectura.letras:
        if letra[0] in _GUIONES:
            cerrar(True)
        elif letra[0] == " ":
            cerrar(False)
        else:
            if actual and letra[0].isalpha() and actual[-1][0] in ",.;:!?":
                cerrar(False)
            actual.append(letra)
    cerrar(False)
    return silabas


def _renglones(trozos: list[tuple[_Trozo, list[Texto]]]) -> list[list[tuple[_Trozo, list[Texto]]]]:
    """Trozos apoyados a la misma altura. Se comparan con el vecino, por si la foto quedó algo torcida."""
    renglones: list[list[tuple[_Trozo, list[Texto]]]] = []
    for trozo in sorted(trozos, key=lambda t: t[0].x0):
        base = trozo[0].base
        cerca = [r for r in renglones if abs(r[-1][0].base - base) < 14 + 0.02 * max(0, trozo[0].x0 - r[-1][0].x1)]
        if cerca:
            min(cerca, key=lambda r: abs(r[-1][0].base - base)).append(trozo)
        else:
            renglones.append([trozo])
    return renglones


def leer_imagen(imagen: np.ndarray) -> TextosDePagina:
    limpia, manchas = _separar(_emparejar(imagen))
    nombres = _lector()[1]
    de_letra = np.array([_es_de_letra(c) for c in nombres])
    de_acordes = np.array([c == "" or c in _DE_ACORDES for c in nombres])

    leidos: list[tuple[_Trozo, list[Texto]]] = []
    cifrados: dict[int, Texto] = {}
    trozos = _trozos(manchas)
    for trozo in trozos:
        if not trozo.alto:
            leidos.append((trozo, []))  # Un guion lejos de las dos sílabas que separa.
            continue
        hasta = min((t.x0 - 3 for t in trozos if t.x0 > trozo.x1 and abs(t.base - trozo.base) < 40), default=float("inf"))
        vista = _probabilidades(limpia, trozo, hasta)
        lectura = _descifrar(vista, de_letra)
        acorde = _descifrar(vista, de_acordes)
        if es_acorde(acorde.texto) and acorde.confianza >= _MIN_CONFIANZA and trozo.x1 - trozo.x0 < 6 * trozo.alto:
            cifrados[len(leidos)] = Texto(acorde.texto, trozo.x0, trozo.x1, trozo.base)
        silabas = _silabas(lectura, trozo.base, trozo.alto) if lectura.confianza >= _MIN_CONFIANZA else []
        if silabas or len(leidos) in cifrados:
            leidos.append((trozo, silabas))

    lugar = {id(trozo): i for i, (trozo, _) in enumerate(leidos)}
    renglones, acordes = [], []
    # Una letra de ensayo sin recuadro se reconoce porque va más grande.
    comun = float(np.median([leidos[i][0].alto for i in cifrados])) if cifrados else 0
    for renglon in _renglones(leidos):
        con_letras = [t for t in renglon if t[0].alto]
        posibles = [cifrados[lugar[id(t)]] for t, _ in con_letras if lugar[id(t)] in cifrados]
        if posibles and len(posibles) >= 0.7 * len(con_letras):
            acordes += [cifrados[lugar[id(t)]] for t, _ in con_letras if lugar[id(t)] in cifrados and t.alto < 1.15 * comun]
            continue
        silabas: list[Texto] = []
        for trozo, propias in renglon:
            if trozo.alto:
                silabas += propias
            elif silabas:
                ultima = silabas.pop()
                silabas.append(Texto(ultima.contenido, ultima.x0, ultima.x1, ultima.y, guion=True))
        if silabas:
            renglones.append(silabas)
    return TextosDePagina(renglones, acordes)
