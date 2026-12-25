# Los datos viven en la tablet y se sincronizan con Neon

La app lee y escribe siempre en la tablet, porque en un ensayo o un concierto puede no haber internet. Neon guarda la copia sincronizada. Todo pasa por una función propia, que comprueba el ingreso con Google y guarda obras, anotaciones y archivos en Postgres.

## Considered Options

- **Firebase**: resuelve solo el uso sin conexión, pero guardar archivos pide tarjeta.
- **Archivos en el almacenamiento de objetos de Neon**: tiene más lugar (5 GB), pero suma otro servicio y obliga a mantener en orden dos lugares. En Postgres, 1 GB alcanza para cientos de obras y todo cambia junto.
- **Neon Auth**: ya hay ingreso con Google para convertir. Sumar otro sistema de cuentas no aportaba nada.
- **Supabase**: no pide tarjeta, pero pausa el proyecto tras una semana sin uso.

## Consequences

- La sincronización es código propio. Alcanza con que gane el último cambio de cada anotación, porque cada obra es de una sola persona.
- Cada cambio de una cuenta lleva un número correlativo. La tablet pide lo que tiene un número mayor al último que vio, y el servidor no acepta que pise algo que todavía no recibió.
- Con una obra abierta, la app manda cambios pero no recibe: la partitura no se mueve mientras se lee.
- El tamaño de lectura y la página por la que iba quedan en cada dispositivo. La transposición se comparte.
- La credencial de Google dura una hora. La función la cambia por una llave propia de 90 días, que se renueva con el uso y deja de valer al sacar el correo de la lista.
- La base no guarda correos: identifica a la cuenta por el número que le da Google, y de cada llave y correo guarda solo la huella.
- El plan gratuito de Neon incluye 1 GB de base. Cada cuenta puede usar hasta 400 MB y cada archivo, hasta 30 MB.
