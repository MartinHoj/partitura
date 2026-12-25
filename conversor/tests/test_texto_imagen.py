import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from partitura_conversor.modelos import CARPETA, LECTOR
from partitura_conversor.texto_imagen import _emparejar, _Lectura, _repasar, _separar, _silabas, _trozos, enderezar, leer_imagen


def pagina(*textos: tuple[int, int, str], giro: float = 0) -> np.ndarray:
    """Un pentagrama con dos notas y los textos pedidos, como sale de un escáner."""
    hoja = Image.new("RGB", (2000, 1000), "white")
    lapiz = ImageDraw.Draw(hoja)
    for n in range(5):
        lapiz.line((100, 300 + 22 * n, 1900, 300 + 22 * n), fill="black", width=3)
    for x in (400, 1200):
        lapiz.ellipse((x, 330, x + 28, 352), fill="black")
        lapiz.line((x + 27, 250, x + 27, 340), fill="black", width=3)
    for x, y, texto in textos:
        lapiz.text((x, y), texto, fill="black", font=ImageFont.load_default(44), anchor="ls")
    imagen = np.array(hoja).astype(np.float32)
    if giro:
        imagen = cv2.warpAffine(imagen, cv2.getRotationMatrix2D((1000, 500), giro, 1), (2000, 1000), borderValue=(255, 255, 255))
    ruido = np.random.default_rng(1).normal(0, 6, imagen.shape)
    sombra = np.linspace(1, 0.7, 2000)[None, :, None]
    return ((cv2.GaussianBlur(imagen, (0, 0), 1) * 0.95 + ruido) * sombra).clip(0, 255).astype(np.uint8)


def test_borra_la_musica_y_junta_las_letras_vecinas():
    _, manchas = _separar(_emparejar(pagina((400, 520, "Glo - ria"), (1200, 520, "Pa"))))
    trozos = sorted(_trozos(manchas), key=lambda t: t.x0)
    assert [round(t.x0, -2) for t in trozos] == [400, 1200]
    assert all(abs(t.base - 520) < 4 for t in trozos)


def test_saca_las_letras_de_ensayo_recuadradas():
    imagen = pagina((300, 200, "A"), (600, 200, "Am"))
    cv2.rectangle(imagen, (285, 150), (345, 215), (0, 0, 0), 3)
    _, manchas = _separar(_emparejar(imagen))
    assert min(m.x0 for m in manchas) > 550


def test_endereza_la_pagina():
    derecha = _emparejar(enderezar(pagina(giro=1.5)))
    # Con las líneas horizontales, cada una entra en unas pocas filas.
    assert (((derecha < 170).mean(axis=1)) > 0.6).sum() >= 5


def test_no_toca_una_pagina_derecha():
    imagen = pagina()
    assert enderezar(imagen) is imagen


def test_corta_en_silabas():
    letras = [(c, 10.0 * i, 0.9) for i, c in enumerate("Glo-ria,al")]
    silabas = _silabas(_Lectura(tuple(letras)), 520, 30)
    assert [(s.contenido, s.guion) for s in silabas] == [("Glo", True), ("ria,", False), ("al", False)]
    assert silabas[1].centro == pytest.approx(55)


def test_repasa_lo_que_el_lector_confunde():
    assert [_repasar(s) for s in ("te_ex", "los_", "l1", "2.", "_")] == ["te‿ex", "los", "li", "2.", ""]


@pytest.mark.skipif(not (CARPETA / f"{LECTOR}.onnx").exists(), reason="falta el modelo: python -m partitura_conversor.modelos")
def test_lee_letra_y_acordes():
    textos = leer_imagen(pagina((400, 200, "C"), (1200, 200, "F#m"), (400, 520, "Glo - ria"), (800, 520, "al"), (1200, 520, "Dios.")))
    assert [(a.contenido, round(a.x0, -2)) for a in textos.acordes] == [("C", 400), ("F#m", 1200)]
    assert [[(s.contenido, s.guion) for s in r] for r in textos.renglones] == [
        [("Glo", True), ("ria", False), ("al", False), ("Dios.", False)]
    ]
