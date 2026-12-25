"""Convierte un PDF en una partitura digital: python -m partitura_conversor.convertir obra.pdf"""

from __future__ import annotations

import argparse
import contextlib
import io
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from types import ModuleType

import numpy as np
import pypdfium2 as pdfium
from PIL import Image

from .modelos import CARPETA
from .texto_imagen import enderezar, leer_imagen
from .texto_pdf import DPI, es_escaneo, leer_textos
from .unir import Resumen, juntar_paginas, leer, unir


class SinMusica(RuntimeError):
    """La página no tiene pentagramas: una tapa, un texto o una hoja en blanco."""


def preparar() -> None:
    """Deja a homr listo para una máquina chica: un hilo, sin reserva de memoria y con los modelos de `modelos/`."""
    import cv2
    import onnxruntime

    original = onnxruntime.InferenceSession

    def sesion(modelo, *args, **kwargs):
        opciones = kwargs.get("sess_options") or onnxruntime.SessionOptions()
        opciones.intra_op_num_threads = opciones.inter_op_num_threads = 1
        opciones.enable_cpu_mem_arena = False
        # homr busca cada modelo dentro de su propio paquete, que en el servidor no se puede escribir.
        return original(str(CARPETA / Path(modelo).name), *args, **{**kwargs, "sess_options": opciones})

    onnxruntime.InferenceSession = sesion
    cv2.setNumThreads(1)
    _sin_lector_de_titulos()

    import homr.main
    import homr.number_recognition

    homr.main.download_weights = lambda *_: None
    homr.number_recognition.model_path = str(CARPETA / homr.number_recognition.model_name)


def _sin_lector_de_titulos() -> None:
    """homr importa rapidocr solo para leer el título. Acá sale del PDF, y sin rapidocr el paquete pesa mucho menos."""
    paquete, utiles, salida = (ModuleType(n) for n in ("rapidocr", "rapidocr.utils", "rapidocr.utils.output"))
    paquete.RapidOCR = salida.RapidOCROutput = type("SinTitulos", (), {})
    sys.modules |= {m.__name__: m for m in (paquete, utiles, salida)}


def leer_notas(imagen: Path) -> ET.Element:
    from homr.main import main as homr

    argumentos = sys.argv
    sys.argv = ["homr", "--no-title", "--gpu", "no", str(imagen)]
    # homr escribe la música en su registro. No tiene que quedar guardada en el servidor.
    registro = io.StringIO()
    try:
        with contextlib.redirect_stderr(registro):
            homr()
    except SystemExit as e:
        # homr cierra el programa cuando falla. El 2 es "no encontré pentagramas".
        if e.code == 2:
            raise SinMusica("La página no tiene música") from e
        raise RuntimeError("homr no pudo leer la página") from e
    finally:
        sys.argv = argumentos
    if "model is missing" in registro.getvalue():
        raise FileNotFoundError("Falta un modelo de homr: python -m partitura_conversor.modelos")
    salida = imagen.with_suffix(".musicxml")
    if not salida.exists():
        raise RuntimeError("homr no pudo leer la página")
    return leer(salida.read_text(encoding="utf-8"))


def convertir_pagina(pdf: pdfium.PdfDocument, numero: int, carpeta: Path) -> tuple[ET.Element, Resumen]:
    pagina = pdf[numero]
    imagen = carpeta / f"{numero}.png"
    dibujo = np.array(pagina.render(scale=DPI / 72).to_pil().convert("RGB"))
    textos = None if es_escaneo(pagina) else leer_textos(pagina)
    if textos is None or not textos.renglones:
        dibujo = enderezar(dibujo)
        textos = leer_imagen(dibujo)
    Image.fromarray(dibujo).save(imagen)
    partitura = leer_notas(imagen)
    return partitura, unir(partitura, textos)


def main() -> None:
    opciones = argparse.ArgumentParser(description=__doc__)
    opciones.add_argument("pdf", type=Path)
    opciones.add_argument("-o", "--salida", type=Path)
    opciones.add_argument("--paginas", type=int, help="convierte solo las primeras N páginas")
    a = opciones.parse_args()

    preparar()
    pdf = pdfium.PdfDocument(a.pdf)
    convertidas = []
    with tempfile.TemporaryDirectory() as carpeta:
        for n in range(min(len(pdf), a.paginas or len(pdf))):
            try:
                partitura, r = convertir_pagina(pdf, n, Path(carpeta))
            except SinMusica as e:
                print(f"Página {n + 1}: {e}")
                continue
            convertidas.append(partitura)
            print(f"Página {n + 1}: {r.silabas_ubicadas} sílabas y {r.acordes_ubicados} acordes")
    salida = a.salida or a.pdf.with_suffix(".musicxml")
    ET.ElementTree(juntar_paginas(convertidas)).write(salida, encoding="utf-8", xml_declaration=True)
    print(f"Listo: {salida}")


if __name__ == "__main__":
    main()
