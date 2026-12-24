# Conversión página por página en Vercel, con homr y el texto del PDF

homr lee las notas, y la letra y los acordes se toman del texto que el PDF ya trae, usando la posición de cada nota que informa homr. Cada página se convierte en una llamada separada a una función de Python en el plan gratuito de Vercel, que no permite más de 5 minutos ni 2 GB por llamada.

Medido con una partitura real de 9 páginas en una Mac: unos 13 segundos y 1,1 GB por página con un solo hilo. En Vercel todavía no se midió.

## Considered Options

- **Google Cloud Run**: le sobra capacidad, pero pide tarjeta.
- **Hugging Face Spaces**: los contenedores ya no son gratuitos.
- **En la tablet**: evita el servidor, pero la tablet de referencia tiene 4 GB de RAM y un procesador modesto. Queda como alternativa.
- **Audiveris**: lee la letra por OCR, pero no hizo falta con PDFs digitales.

## Consequences

- homr corre con un hilo y sin reserva de memoria de ONNX Runtime; con la configuración normal pasa los 2 GB.
- El paquete de Python tiene que entrar en 500 MB.
- Un escaneo o una foto no trae texto: se obtienen las notas, pero no la letra ni los acordes.
- Un PDF recortado conserva texto tapado de otras páginas. Se descarta comparando cada letra con la imagen de la página.
