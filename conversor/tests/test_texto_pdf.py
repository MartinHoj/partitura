import ctypes

import pypdfium2 as pdfium
import pypdfium2.raw as raw

from partitura_conversor.texto_pdf import leer_textos


def pagina(*textos, rayas=()):
    """Página con textos (contenido, x) y rayas (x, ancho, altura sobre la línea de base), en puntos."""
    pdf = pdfium.PdfDocument.new()
    hoja = pdf.new_page(400, 200)
    fuente = raw.FPDFText_LoadStandardFont(pdf, b"Times-Roman")
    for contenido, x in textos:
        objeto = raw.FPDFPageObj_CreateTextObj(pdf, fuente, 12)
        utf16 = (contenido + "\0").encode("utf-16-le")
        raw.FPDFText_SetText(objeto, ctypes.cast(ctypes.c_char_p(utf16), ctypes.POINTER(ctypes.c_ushort)))
        raw.FPDFPageObj_Transform(objeto, 1, 0, 0, 1, x, 100)
        raw.FPDFPage_InsertObject(hoja, objeto)
    for x, ancho, altura in rayas:
        raya = raw.FPDFPageObj_CreateNewRect(x, 100 + altura, ancho, 0.5)
        raw.FPDFPath_SetDrawMode(raya, raw.FPDF_FILLMODE_ALTERNATE, False)
        raw.FPDFPage_InsertObject(hoja, raya)
    raw.FPDFPage_GenerateContent(hoja)
    return hoja


def letra(hoja):
    [renglon] = leer_textos(hoja).renglones
    return [(t.contenido, t.guion) for t in renglon]


def test_guion_escrito():
    assert letra(pagina(("Freu", 50), ("-", 85), ("de,", 100), ("schö-ner", 140))) == [
        ("Freu", True), ("de,", False), ("schö", True), ("ner", False)]


def test_guion_dibujado():
    assert letra(pagina(("Freu", 50), ("de", 100), rayas=[(84, 4, 3)])) == [("Freu", True), ("de", False)]


def test_varios_guiones_y_uno_al_final_del_renglon():
    hoja = pagina(("Freu", 50), ("de", 200), rayas=[(90, 4, 3), (130, 4, 3), (240, 4, 3)])
    assert letra(hoja) == [("Freu", True), ("de", True)]


def test_la_raya_que_sostiene_una_silaba_no_es_un_guion():
    assert letra(pagina(("los", 50), ("mo", 120), ("ti", 160), rayas=[(66, 40, 0), (133, 5, 0)])) == [
        ("los", False), ("mo", False), ("ti", False)]


def test_puntuacion_separada_de_la_palabra():
    assert letra(pagina(("Dieu", 50), ("!", 75), ("¿Y", 120), ("tú?", 150))) == [
        ("Dieu!", False), ("¿Y", False), ("tú?", False)]
