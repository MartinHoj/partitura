import io
import urllib.error

import pytest
from PIL import Image
from starlette.testclient import TestClient

import main
from partitura_conversor.convertir import SinMusica

CLAVE = {"authorization": "Bearer secreta"}


@pytest.fixture
def cliente(monkeypatch):
    monkeypatch.setenv("CLAVE_CONVERSOR", "secreta")
    monkeypatch.setattr(main, "_guardado", b"")
    monkeypatch.setattr(main, "preparar", lambda: None)
    return TestClient(main.app)


@pytest.fixture
def pdf():
    salida = io.BytesIO()
    hojas = [Image.new("RGB", (80, 120), "white") for _ in range(3)]
    hojas[0].save(salida, "PDF", save_all=True, append_images=hojas[1:])
    return salida.getvalue()


@pytest.mark.parametrize("clave", [None, "Bearer otra", "Bearer "])
def test_sin_la_clave_no_entra(cliente, pdf, clave):
    encabezados = {"authorization": clave} if clave else {}
    for metodo, ruta in (("PUT", "/pdf"), ("POST", "/convertir"), ("POST", "/juntar")):
        assert cliente.request(metodo, ruta, content=pdf, headers=encabezados).status_code == 401


def test_sin_clave_configurada_no_entra_nadie(cliente, monkeypatch):
    monkeypatch.delenv("CLAVE_CONVERSOR")
    assert cliente.put("/pdf", headers={"authorization": "Bearer "}).status_code == 401


def test_guarda_el_pdf_y_dice_cuantas_paginas_tiene(cliente, pdf):
    assert cliente.post("/convertir?pagina=1", headers=CLAVE).json()["motivo"] == "falta_pdf"
    assert cliente.put("/pdf", content=pdf, headers=CLAVE).json() == {"paginas": 3}
    assert cliente.post("/convertir?pagina=4", headers=CLAVE).json()["motivo"] == "no_existe"
    assert cliente.post("/convertir?pagina=x", headers=CLAVE).json()["motivo"] == "no_existe"


def test_rechaza_lo_que_no_es_un_pdf_y_lo_muy_pesado(cliente, monkeypatch):
    assert cliente.put("/pdf", content=b"hola", headers=CLAVE).json()["motivo"] == "pdf_ilegible"
    monkeypatch.setattr(main, "MAX_BYTES", 3)
    assert cliente.put("/pdf", content=b"hola", headers=CLAVE).status_code == 413


@pytest.mark.parametrize("falla, motivo", [(SinMusica("nada"), "sin_musica"), (IndexError(), "ilegible")])
def test_una_pagina_que_falla_no_corta_el_servicio(cliente, pdf, monkeypatch, falla, motivo):
    def fallar(*_):
        raise falla

    monkeypatch.setattr(main, "convertir_pagina", fallar)
    r = cliente.post("/convertir?pagina=1", content=pdf, headers=CLAVE)
    assert (r.status_code, r.json()["motivo"]) == (422, motivo)


def test_junta_paginas(cliente):
    una = "<score-partwise><part-list/><part id='P1'><measure number='1'/></part></score-partwise>"
    r = cliente.post("/juntar", json={"paginas": [una, una]}, headers=CLAVE)
    assert r.json()["musicxml"].count("<measure") == 2
    for malo in ({"paginas": []}, {"paginas": [1]}, {}, {"paginas": ["<a"]}):
        assert cliente.post("/juntar", json=malo, headers=CLAVE).status_code == 422


@pytest.fixture
def en_neon(cliente, monkeypatch):
    """Sin clave propia: el permiso se le pregunta a la función de sincronización."""
    monkeypatch.delenv("CLAVE_CONVERSOR")
    monkeypatch.setenv("NEON_BRANCH_ID", "br-prueba")
    monkeypatch.setenv("NEON_FUNCTION_HOST_SUFFIX", ".ejemplo")
    preguntas = []

    def preguntar(pedido, timeout):
        permiso = pedido.get_header("Authorization")
        preguntas.append((pedido.full_url, permiso))
        if permiso == "Bearer caida":
            raise urllib.error.HTTPError(pedido.full_url, 500, "", {}, None)
        if permiso != "Bearer buena":
            raise urllib.error.HTTPError(pedido.full_url, 401, "", {}, None)
        respuesta = io.BytesIO(b"{}")
        respuesta.status = 200
        return respuesta

    monkeypatch.setattr(main.urllib.request, "urlopen", preguntar)
    return cliente, preguntas


def test_en_neon_vale_la_llave_de_la_tablet(en_neon, pdf):
    cliente, preguntas = en_neon
    assert cliente.put("/pdf", content=pdf, headers={"authorization": "Bearer buena"}).status_code == 200
    assert preguntas == [("https://br-prueba-sincro.ejemplo/quien", "Bearer buena")]
    assert cliente.put("/pdf", content=pdf, headers={"authorization": "Bearer otra"}).status_code == 401
    assert cliente.put("/pdf", content=pdf, headers={"authorization": "Bearer caida"}).status_code == 503
    assert cliente.put("/pdf", content=pdf).status_code == 401
    assert len(preguntas) == 3
