import xml.etree.ElementTree as ET

import pytest

from partitura_conversor.texto_pdf import Texto, TextosDePagina, es_acorde
from partitura_conversor.unir import alinear, armar_acorde, juntar_paginas, leer, unir


def nota(paso, x, duracion=1, ligada=False):
    liga = '<tie type="stop"/>' if ligada else ""
    return (f"<note><pitch><step>{paso}</step><octave>4</octave></pitch><duration>{duracion}</duration>"
            f"{liga}<!-- imgpos: {x}, 500 --></note>")


def pagina(*notas, clave="G"):
    return leer(
        '<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>1</divisions>'
        f"<clef><sign>{clave}</sign></clef></attributes>{''.join(notas)}</measure></part></score-partwise>")


def silabas(*pares, y=620, fuente="Letra"):
    return [Texto(s, x - 10, x + 10, y, fuente) for s, x in pares]


def letra(raiz):
    return [n.findtext("lyric/text") for n in raiz.iter("note")]


@pytest.mark.parametrize("texto", ["C", "Am", "D/F#", "Em7", "G(add9)", "Bb", "F#m7", "Csus4", "Cmaj7"])
def test_reconoce_acordes(texto):
    assert es_acorde(texto)


@pytest.mark.parametrize("texto", ["Ah", "Y", "de", "Pno.", "Coro", "H"])
def test_no_confunde_letra_con_acordes(texto):
    assert not es_acorde(texto)


def test_la_nota_ligada_no_lleva_silaba():
    p = pagina(nota("C", 100), nota("C", 200, ligada=True), nota("D", 300))
    unir(p, TextosDePagina([silabas(("Que", 100), ("ten", 300))], []))
    assert letra(p) == ["Que", None, "ten"]


def test_no_descarta_silabas_aunque_la_posicion_venga_corrida():
    assert alinear([100, 200, 300], [150, 310, 480]) == [0, 1, 2]


def test_ignora_restos_tapados_entre_los_pentagramas():
    p = pagina(nota("C", 100), nota("D", 200), nota("E", 300))
    buena = silabas(("sin", 100), ("pe", 200), ("car", 300))
    restos = [silabas(("B", 100), ("Em", 300), y=600, fuente="Cifrado"), silabas(("vi", 200), y=640)]
    unir(p, TextosDePagina([buena, *restos], []))
    assert letra(p) == ["sin", "pe", "car"]


def test_acorde_con_bajo():
    a = armar_acorde("D/F#")
    assert (a.findtext("root/root-step"), a.findtext("bass/bass-step"), a.findtext("bass/bass-alter")) == ("D", "F", "1")


def test_el_acorde_entra_antes_de_su_nota():
    p = pagina(nota("C", 100), nota("D", 300))
    unir(p, TextosDePagina([], [Texto("Am", 290, 330, 400)]))
    assert [e.tag for e in p.iter("measure").__next__() if e.tag in ("note", "harmony")] == ["note", "harmony", "note"]


def test_juntar_numera_y_no_repite_la_clave():
    r = juntar_paginas([pagina(nota("C", 1)), pagina(nota("D", 1)), pagina(nota("E", 1), clave="F")])
    assert [m.get("number") for m in r.iter("measure")] == ["1", "2", "3"]
    assert [c.findtext("sign") for c in r.iter("clef")] == ["G", "F"]
