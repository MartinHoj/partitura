"""Convierte un PDF en una partitura digital: python -m partitura_conversor.convertir obra.pdf"""

from __future__ import annotations

import argparse
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import pypdfium2 as pdfium

from .texto_pdf import DPI, leer_textos
from .unir import Resumen, juntar_paginas, leer, unir


def _limitar_memoria() -> None:
    """Un hilo y sin reserva: baja homr de unos 2 GB a cerca de 1 GB por página."""
    import cv2
    import onnxruntime

    original = onnxruntime.InferenceSession

    def sesion(*args, **kwargs):
        opciones = kwargs.get("sess_options") or onnxruntime.SessionOptions()
        opciones.intra_op_num_threads = opciones.inter_op_num_threads = 1
        opciones.enable_cpu_mem_arena = False
        return original(*args, **{**kwargs, "sess_options": opciones})

    onnxruntime.InferenceSession = sesion
    cv2.setNumThreads(1)


def leer_notas(imagen: Path) -> ET.Element:
    from homr.main import main as homr

    argumentos = sys.argv
    sys.argv = ["homr", "--no-title", str(imagen)]
    try:
        homr()
    finally:
        sys.argv = argumentos
    salida = imagen.with_suffix(".musicxml")
    if not salida.exists():
        raise RuntimeError("homr no encontró música en la página")
    return leer(salida.read_text(encoding="utf-8"))


def convertir_pagina(pdf: pdfium.PdfDocument, numero: int, carpeta: Path) -> tuple[ET.Element, Resumen]:
    pagina = pdf[numero]
    imagen = carpeta / f"{numero}.png"
    pagina.render(scale=DPI / 72).to_pil().convert("RGB").save(imagen)
    partitura = leer_notas(imagen)
    return partitura, unir(partitura, leer_textos(pagina))


def main() -> None:
    opciones = argparse.ArgumentParser(description=__doc__)
    opciones.add_argument("pdf", type=Path)
    opciones.add_argument("-o", "--salida", type=Path)
    opciones.add_argument("--paginas", type=int, help="convierte solo las primeras N páginas")
    a = opciones.parse_args()

    _limitar_memoria()
    pdf = pdfium.PdfDocument(a.pdf)
    convertidas = []
    with tempfile.TemporaryDirectory() as carpeta:
        for n in range(min(len(pdf), a.paginas or len(pdf))):
            partitura, r = convertir_pagina(pdf, n, Path(carpeta))
            convertidas.append(partitura)
            print(f"Página {n + 1}: {r.silabas_ubicadas} sílabas y {r.acordes_ubicados} acordes")
    salida = a.salida or a.pdf.with_suffix(".musicxml")
    ET.ElementTree(juntar_paginas(convertidas)).write(salida, encoding="utf-8", xml_declaration=True)
    print(f"Listo: {salida}")


if __name__ == "__main__":
    main()
