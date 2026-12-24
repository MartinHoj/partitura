# Partitura

App para leer, anotar y transponer partituras de canto. Está pensada para una tablet Android, y usa la misma base para la web.

**Estado**: en desarrollo. Hoy hay una prueba de lectura para la tablet y la unión de letra y acordes a las notas.

- [Alcance y tareas](docs/alcance.md)
- [Glosario](GLOSSARY.md)
- [Decisiones de arquitectura](docs/adr)

## Estructura

| Carpeta | Qué tiene |
|---|---|
| `app` | La app: TypeScript, React, Verovio y Capacitor |
| `conversor` | Conversión de PDF a partitura digital, en Python |

## Desarrollo

App en el navegador:

```bash
cd app && pnpm install && pnpm dev
```

APK de prueba (Node 26, el SDK de Android y `JAVA_HOME` apuntando al Java de Android Studio):

```bash
cd app && pnpm apk
```

Pruebas del conversor (Python 3.11 o superior):

```bash
cd conversor && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]" && .venv/bin/pytest
```

Convertir un PDF (instala homr y baja sus modelos la primera vez):

```bash
cd conversor && .venv/bin/pip install -e ".[notas]" && .venv/bin/python -m partitura_conversor.convertir obra.pdf
```

## Partituras y derechos de autor

Este repositorio no incluye partituras con derechos de autor. Los ejemplos son de dominio público.

## Licencia

[AGPL-3.0](LICENSE). La conversión usa [homr](https://github.com/liebharc/homr) (AGPL-3.0) y el dibujo, [Verovio](https://www.verovio.org) (LGPL-3.0). La tipografía de la letra es Tinos (OFL-1.1).
