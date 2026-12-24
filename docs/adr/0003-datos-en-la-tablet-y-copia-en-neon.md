# Los datos viven en la tablet y se sincronizan con Neon

La app lee y escribe siempre en la tablet, porque en un ensayo o un concierto puede no haber internet. Neon guarda la copia sincronizada: base de datos, ingreso con Google y archivos.

## Considered Options

- **Firebase**: resuelve solo el uso sin conexión, pero guardar archivos pide tarjeta.
- **Supabase**: no pide tarjeta, pero pausa el proyecto tras una semana sin uso.

## Consequences

- La sincronización es código propio. Alcanza con que gane el último cambio de cada anotación, porque cada obra es de una sola persona.
- El plan gratuito de Neon incluye 1 GB de base y 5 GB de archivos.
