# App web empaquetada con Capacitor y Verovio

Usamos una sola base de TypeScript y React, empaquetada para Android con Capacitor, y Verovio para dibujar la partitura digital. Flutter o Kotlin responderían mejor al trazo a mano, pero Verovio ya se publica para web, y devuelve cada nota y compás como un elemento identificable, que es lo que permite anclar las anotaciones a la música y conservarlas al transponer.

## Consequences

- El dispositivo de referencia es una Lenovo Tab One (8,7", 1340×800, 4 GB de RAM). La fluidez del WebView en esa tablet es el principal riesgo y se prueba antes de construir el resto.
- La opción de transponer de Verovio mueve la obra completa. Mover una sola parte lo resuelve código propio sobre la partitura digital.
