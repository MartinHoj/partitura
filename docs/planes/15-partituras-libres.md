# 15. Buscar partituras libres

**Hecho, y publicado en la web el 26 de diciembre de 2026.** Falta usarlo en la tablet de referencia.

**Tamaño:** mediano · **Depende de:** nada

## Qué cambia para el cantante

En la biblioteca hay una pestaña nueva, **Partituras libres**, con 1.419 canciones de dominio público. Se busca por título, autor, ciclo, autor de la letra o idioma, y con un toque la canción queda en la biblioteca como partitura digital: se puede transponer, escuchar y anotar en el momento.

Casi todas son para voz y piano. Hay 86 para dos o más voces.

Si la canción no está, dos botones abren la misma búsqueda en ChoralWiki y en IMSLP. De ahí se baja el PDF y se abre con Partitura.

## De dónde salen

De [OpenScore Lieder](https://github.com/OpenScore/Lieder), un proyecto de voluntarios que copió canciones antiguas y [las ofrece sin condiciones](https://creativecommons.org/publicdomain/zero/1.0/) (CC0). Pide que se lo nombre con un enlace: está al pie de la pestaña, en el README y en las licencias de la web.

Se consideraron otras fuentes:

| | Qué tiene | Por qué no va dentro de la app |
|---|---|---|
| [ChoralWiki](https://www.cpdl.org) | La mayor colección de música coral | Comprueba que quien entra sea una persona, y cada partitura tiene su licencia |
| [IMSLP](https://imslp.org) | Casi todo lo antiguo, escaneado | No permite descargas automáticas |

Por eso esas dos se abren en el navegador y la descarga la hace la persona.

## Cómo funciona

- **El catálogo viene con la app** (`app/public/libres.json`, unos 55 KB comprimido). Se puede buscar sin internet.
- **Cada partitura se baja al tocarla**, unos 12 KB, directo de GitHub. No pasa por ningún servidor del proyecto ni gasta cupo. No se manda nada de la persona ni de sus obras.
- **La versión está fija.** Los archivos se piden siempre como estaban al armar el catálogo, así un cambio en el origen no rompe nada.
- **El título y el autor salen del catálogo.** Dentro del archivo, el título suele ser el del ciclo completo.
- **Si ya la tenías, avisa**, igual que con cualquier archivo repetido.
- Se probaron las 1.462 del origen con el lector de la app, en dos tonos: abrieron todas.

## Derechos de autor

En la Argentina una obra queda libre [70 años después de la muerte de su autor](https://www.argentina.gob.ar/normativa/nacional/ley-11723-42755/actualizacion). Cuentan el compositor y quien escribió la letra.

- Ningún compositor del catálogo murió después de 1955.
- **Quedaron afuera 40 canciones** por la letra: en 2 el autor murió después de 1955, y en 38 no se pudo averiguar cuándo murió o la versión es moderna. La lista está en `app/scripts/libres.mjs`.
- Las de autor desconocido entraron: son letras antiguas o se publicaron sin firma.
- Otras 3 quedaron afuera porque no se cantan.
- Algunas ediciones antiguas suman una traducción cantable. No se pudo identificar a todos los traductores.
- La regla cambia según el país. En otros puede haber obras que todavía no sean libres.

## Para actualizar el catálogo

```bash
git clone --depth 1 https://github.com/OpenScore/Lieder
```

```bash
node app/scripts/libres.mjs Lieder
```

El programa muestra cuántas entraron y cuáles quedaron afuera. Si aparece un autor de letra nuevo, hay que revisar cuándo murió. En enero de cada año se suma uno a `LIBRES_HASTA`.
