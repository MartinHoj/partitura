"""El convertidor como servicio. Corre igual en una máquina de Vercel Sandbox y en una función de Neon.

POST /convertir?pagina=N   el cuerpo es el PDF; devuelve esa página como partitura digital
PUT  /pdf                  guarda el PDF, para no mandarlo con cada página (solo en Vercel)
POST /juntar               recibe {"paginas": [musicxml, …]} y devuelve la obra completa
"""

from __future__ import annotations

import hmac
import json
import os
import resource
import sys
import tempfile
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from threading import Lock

import pypdfium2 as pdfium
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from partitura_conversor.convertir import SinMusica, convertir_pagina, preparar
from partitura_conversor.unir import juntar_paginas, leer

MAX_BYTES = 30 * 1024 * 1024

# Dos páginas a la vez en la misma máquina pasarían los 2 GB.
_una_por_vez = Lock()
_listo = False
_guardado = b""


class Rechazo(Exception):
    def __init__(self, estado: int, motivo: str, mensaje: str):
        super().__init__(mensaje)
        self.estado, self.motivo = estado, motivo


def _abrir(datos: bytes) -> pdfium.PdfDocument:
    try:
        return pdfium.PdfDocument(datos)
    except pdfium.PdfiumError as e:
        raise Rechazo(422, "pdf_ilegible", "No se pudo abrir el PDF.") from e


def _convertir(datos: bytes, numero: int) -> dict:
    global _listo
    with _una_por_vez:
        inicio, cpu = time.perf_counter(), time.process_time()
        if not _listo:
            preparar()
            _listo = True
        pdf = _abrir(datos)
        if not 1 <= numero <= len(pdf):
            raise Rechazo(422, "no_existe", f"El PDF tiene {len(pdf)} páginas.")
        with tempfile.TemporaryDirectory() as carpeta:
            try:
                partitura, resumen = convertir_pagina(pdf, numero - 1, Path(carpeta))
            except SinMusica as e:
                raise Rechazo(422, "sin_musica", str(e)) from e
            except (RuntimeError, ValueError, ArithmeticError, LookupError) as e:
                raise Rechazo(422, "ilegible", "No se pudo leer la página.") from e
        maximo = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return {
            "musicxml": ET.tostring(partitura, encoding="unicode"),
            "silabas": resumen.silabas_ubicadas,
            "acordes": resumen.acordes_ubicados,
            "segundos": round(time.perf_counter() - inicio, 1),
            "segundos_cpu": round(time.process_time() - cpu, 1),
            "memoria_mb": round(maximo / (1024**2 if sys.platform == "darwin" else 1024)),
        }


def _juntar(paginas: list[str]) -> dict:
    try:
        return {"musicxml": ET.tostring(juntar_paginas([leer(p) for p in paginas]), encoding="unicode")}
    except (ValueError, ET.ParseError) as e:
        raise Rechazo(422, "no_se_unen", "No se pudieron unir las páginas.") from e


def _quien_da_permiso() -> str | None:
    """En Neon, la función de sincronización conoce las llaves de cada tablet."""
    rama, dominio = os.environ.get("NEON_BRANCH_ID"), os.environ.get("NEON_FUNCTION_HOST_SUFFIX")
    return f"https://{rama}-sincro{dominio}/quien" if rama and dominio else None


def _vale(permiso: str) -> bool:
    if clave := os.environ.get("CLAVE_CONVERSOR"):
        return hmac.compare_digest(permiso.encode(), f"Bearer {clave}".encode())
    url = _quien_da_permiso()
    if not url or not permiso:
        return False
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"authorization": permiso}), timeout=20) as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        if e.code == 401:
            return False
        raise Rechazo(503, "falla", "No se pudo comprobar el permiso. Probá de nuevo.") from e
    except (OSError, ValueError) as e:
        raise Rechazo(503, "falla", "No se pudo comprobar el permiso. Probá de nuevo.") from e


async def _cuerpo(pedido: Request) -> bytes:
    if not await run_in_threadpool(_vale, pedido.headers.get("authorization", "")):
        raise Rechazo(401, "sin_permiso", "Sin permiso.")
    partes, largo = [], 0
    async for parte in pedido.stream():
        largo += len(parte)
        if largo > MAX_BYTES:
            raise Rechazo(413, "muy_grande", "El PDF pesa más de 30 MB.")
        partes.append(parte)
    return b"".join(partes)


async def guardar(pedido: Request) -> JSONResponse:
    global _guardado
    datos = await _cuerpo(pedido)
    paginas = len(await run_in_threadpool(_abrir, datos))
    _guardado = datos
    return JSONResponse({"paginas": paginas})


async def convertir(pedido: Request) -> JSONResponse:
    datos = await _cuerpo(pedido) or _guardado
    if not datos:
        raise Rechazo(409, "falta_pdf", "Falta el PDF.")
    pagina = pedido.query_params.get("pagina", "1")
    return JSONResponse(await run_in_threadpool(_convertir, datos, int(pagina) if pagina.isdecimal() else 0))


async def juntar(pedido: Request) -> JSONResponse:
    try:
        paginas = json.loads(await _cuerpo(pedido))["paginas"]
        validas = isinstance(paginas, list) and all(isinstance(p, str) for p in paginas)
    except (ValueError, KeyError, TypeError):
        validas = False
    if not validas:
        raise Rechazo(422, "no_se_unen", "No se pudieron unir las páginas.")
    return JSONResponse(await run_in_threadpool(_juntar, paginas))


def _rechazar(_: Request, e: Rechazo) -> JSONResponse:
    return JSONResponse({"motivo": e.motivo, "error": str(e)}, e.estado)


app = Starlette(
    routes=[
        Route("/pdf", guardar, methods=["PUT"]),
        Route("/convertir", convertir, methods=["POST"]),
        Route("/juntar", juntar, methods=["POST"]),
    ],
    exception_handlers={Rechazo: _rechazar},
    # La app llega desde otro origen. No hay cookies: entra solo quien tiene la clave.
    middleware=[Middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])],
)
