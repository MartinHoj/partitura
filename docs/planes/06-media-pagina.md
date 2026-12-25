# 6. Pasar de a media página

**Hecho**, también en la partitura digital. Falta saber si a quien canta le resulta cómodo.

**Tamaño:** mediano · **Depende de:** la medición de tinta del plan 5

## Qué cambia para el cantante

Al avanzar, primero cambia solo la mitad de arriba: ya muestra la página siguiente mientras abajo sigue el final de la actual. Con otro toque se completa.

```
 toque 1          toque 2          toque 3
┌────────┐      ┌────────┐      ┌────────┐
│ pág. 1 │      │ pág. 2 │      │ pág. 2 │
│ arriba │      │ arriba │      │ arriba │
├        ┤  →   ├────────┤  →   ├        ┤
│ pág. 1 │      │ pág. 1 │      │ pág. 2 │
│ abajo  │      │ abajo  │      │ abajo  │
└────────┘      └────────┘      └────────┘
```

Así puede avanzar en cualquier momento de la mitad de abajo, sin apuro. Son dos toques por página en lugar de uno.

Se elige en **Ajustes → Pasar de página: Entera / De a media**, y vale para todas las obras de ese dispositivo.

## Cómo está hoy

- Con la tablet acostada o el PDF agrandado, ya se avanza de a tramos del 85 % de la pantalla. Este plan es para la tablet parada, con la hoja entera a la vista.
- `LectorPdf` muestra una sola página, pero ya prepara la siguiente por adelantado.

## Cómo se hace

1. **Elegir dónde cortar:** en el espacio en blanco entre renglones más cercano al medio, para no partir un pentagrama. Sale de la misma medición de tinta del plan 5.
2. **Dos hojas a la vista** (`LectorPdf.tsx`): cada mitad es una `Hoja` completa que se ve por una ventana. Las dos muestran sus marcas y se puede anotar en cualquiera.
3. **La mitad de abajo no se mueve** ni un píxel: es donde está mirando.
4. **Una línea** separa las dos páginas, para que no parezca música seguida.
5. **Segunda etapa, la digital:** lo mismo con dos páginas de Verovio. Ahí el corte es más fácil, porque se sabe dónde está cada renglón.

## Cuidados

- Una página con un solo bloque de música puede no tener un blanco cerca del medio. En ese caso se pasa entera.
- Una marca que cruza el corte se ve hasta la línea. Está completa cuando se ve la página entera.
- Hay dos páginas grandes en memoria a la vez. Hoy ya se guardan tres, así que no debería sumar.

## Está listo cuando

- [x] Se recorre un PDF de nueve páginas ida y vuelta, y cada renglón se ve entero en algún momento.
- [x] La mitad de abajo queda fija al pasar, comparando capturas.
- [x] Funciona con toques, con el pedal y con la opción **Sin márgenes**.
- [x] Anotar en cada mitad guarda la marca en la página que corresponde.

## Para decidir

- **¿Hacerlo antes de probar la app en la tablet?** Recomiendo esperar. Cantando de pie, quizás prefiera la tablet acostada, que ya avanza de a tramos.
