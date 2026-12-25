"""Baja los modelos de homr y de PaddleOCR, y comprueba que sean los esperados: python -m partitura_conversor.modelos

Solo usa la biblioteca estándar, porque corre al empaquetar la función, antes de instalar nada.
"""

from __future__ import annotations

import hashlib
import io
import sys
import urllib.request
import zipfile
from pathlib import Path

ORIGEN = "https://github.com/liebharc/homr/releases/download/onnx_checkpoints/"
CARPETA = Path(__file__).resolve().parent.parent / "modelos"
CACHE = Path.home() / ".cache" / "partitura" / "modelos"

# Los que usa homr 1.0.0 sin placa gráfica, con la huella de cada zip.
MODELOS = {
    "encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497": "788a5a12836a4ec650ce1003f804ca9bcedfef748a2731bae403fd7be950cf89",
    "decoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497": "92de68e9e5c83164e23c65b8e07f6ace3cc8df86eac26635bceeed7e6a33c978",
    "segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f": "1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70",
    "numbers_v1": "9e110413494360be33db1653a403df90085f2cf3e73e6b34cfa7519fdd027473",
    "staff_relations_pdmx2-cc40992a36690003f7ed2bebe197016f19242fa6": "d661c4c5b01d59e5a7a62d5d2f6e85ca59f511f752803fccbb71ec1fdc637034",
    "staff_pieces_h1-165e413e0edb2d8d2486e2bface8f345e6641ec9": "fab3364f98cb161ca7bbbd4ad71f0770b038b92a319a9fdd4604c3c745e34eb3",
}

# El lector de PaddleOCR para alfabeto latino, pasado a ONNX por RapidOCR 3.10.0, con la huella que publica.
LECTOR = "latin_PP-OCRv5_rec_mobile"
ORIGEN_LECTOR = f"https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv5/rec/{LECTOR}.onnx"
HUELLA_LECTOR = "b20bd37c168a570f583afbc8cd7925603890efbcdc000a59e22c269d160b5f5a"


def _traer(url: str, huella: str) -> bytes:
    guardado = CACHE / url.rsplit("/", 1)[1]
    if guardado.exists():
        datos = guardado.read_bytes()
    else:
        print(f"Bajando {guardado.stem}")
        with urllib.request.urlopen(url, timeout=60) as respuesta:
            datos = respuesta.read()
    if hashlib.sha256(datos).hexdigest() != huella:
        raise SystemExit(f"{guardado.name} no coincide con la huella esperada")
    guardado.write_bytes(datos)
    return datos


def bajar(destino: Path = CARPETA) -> None:
    destino.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    for nombre, huella in MODELOS.items():
        with zipfile.ZipFile(io.BytesIO(_traer(f"{ORIGEN}{nombre}.zip", huella))) as z:
            (destino / f"{nombre}.onnx").write_bytes(z.read(f"{nombre}.onnx"))
    (destino / f"{LECTOR}.onnx").write_bytes(_traer(ORIGEN_LECTOR, HUELLA_LECTOR))


if __name__ == "__main__":
    bajar(Path(sys.argv[1]) if len(sys.argv) > 1 else CARPETA)
