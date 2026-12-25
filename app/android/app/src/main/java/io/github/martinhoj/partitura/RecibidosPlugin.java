package io.github.martinhoj.partitura;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Los archivos que otra app abre o comparte con Partitura.
 * Se copian a la carpeta temporal, porque el permiso para leerlos dura poco.
 */
@CapacitorPlugin(name = "Recibidos")
public class RecibidosPlugin extends Plugin {

    private static final int MAX_ARCHIVOS = 60;
    private static final long MAX_BYTES = 100L * 1024 * 1024;

    private final Queue<List<Uri>> pendientes = new ConcurrentLinkedQueue<>();
    /** Copiar puede tardar: no tiene que frenar a los demás plugins. */
    private final ExecutorService hilo = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        hilo.execute(() -> borrar(carpeta())); // Lo que quedó de una vez que la app se cerró en el medio.
    }

    @Override
    protected void handleOnDestroy() {
        hilo.shutdown();
    }

    /** Capacitor también lo llama al arrancar, con lo que abrió la app. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        // Al volver desde las apps recientes, Android entrega otra vez lo mismo.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> archivos = leer(intent);
        if (archivos.isEmpty()) return;
        pendientes.add(archivos);
        notifyListeners("recibido", new JSObject(), true);
    }

    private static List<Uri> leer(Intent intent) {
        List<Uri> archivos = new ArrayList<>();
        try {
            if (Intent.ACTION_VIEW.equals(intent.getAction())) {
                archivos.add(intent.getData());
            } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
                archivos.add(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class));
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                List<Uri> varios = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
                if (varios != null) archivos.addAll(varios);
            }
        } catch (RuntimeException e) {
            return new ArrayList<>(); // Otra app puede mandar cualquier cosa.
        }
        archivos.removeIf((uri) -> uri == null);
        return archivos;
    }

    /** Copia lo más viejo que falte atender y dice dónde quedó cada archivo. */
    @PluginMethod
    public void tomar(PluginCall call) {
        hilo.execute(() -> {
            JSArray archivos = new JSArray();
            JSArray fallas = new JSArray();
            List<Uri> uris = pendientes.poll();
            if (uris != null) {
                File destino = new File(carpeta(), UUID.randomUUID().toString());
                destino.mkdirs();
                for (int i = 0; i < uris.size(); i++) {
                    String nombre = "";
                    try {
                        if (i >= MAX_ARCHIVOS) throw new Aviso("Son demasiados archivos juntos.");
                        comprobar(uris.get(i));
                        nombre = nombrar(uris.get(i));
                        // El nombre que manda la otra app no se usa para escribir.
                        File copia = new File(destino, String.valueOf(i));
                        copiar(uris.get(i), copia);
                        archivos.put(new JSObject().put("nombre", nombre).put("ruta", copia.getAbsolutePath()));
                    } catch (Exception e) {
                        String motivo = e instanceof Aviso ? e.getMessage() : "No se pudo leer. Guardalo en la tablet y agregalo desde Partitura.";
                        fallas.put(new JSObject().put("nombre", nombre).put("motivo", motivo));
                    }
                }
            }
            call.resolve(new JSObject().put("archivos", archivos).put("fallas", fallas));
        });
    }

    /** Ya se leyeron todas las copias. */
    @PluginMethod
    public void soltar(PluginCall call) {
        hilo.execute(() -> {
            borrar(carpeta());
            call.resolve();
        });
    }

    private static class Aviso extends IOException {

        Aviso(String mensaje) {
            super(mensaje);
        }
    }

    /** Partitura puede leer sus propios archivos. Que otra app no la use para eso. */
    private void comprobar(Uri uri) throws IOException {
        String autoridad = uri.getAuthority();
        if (!"content".equals(uri.getScheme()) || autoridad == null) throw new IOException();
        String proveedor = autoridad.substring(autoridad.lastIndexOf('@') + 1);
        if (proveedor.startsWith(getContext().getPackageName())) throw new IOException();
    }

    private String nombrar(Uri uri) {
        String[] columnas = { OpenableColumns.DISPLAY_NAME };
        try (Cursor c = getContext().getContentResolver().query(uri, columnas, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) {
            // Algunas apps no lo dicen. La dirección no sirve: suele ser un número.
        }
        return "";
    }

    private void copiar(Uri uri, File copia) throws IOException {
        try (InputStream de = getContext().getContentResolver().openInputStream(uri); OutputStream a = new FileOutputStream(copia)) {
            if (de == null) throw new IOException();
            byte[] trozo = new byte[64 * 1024];
            long total = 0;
            for (int n; (n = de.read(trozo)) > 0; ) {
                total += n;
                if (total > MAX_BYTES) throw new Aviso("Pesa más de 100 MB.");
                a.write(trozo, 0, n);
            }
        }
    }

    private File carpeta() {
        return new File(getContext().getCacheDir(), "recibidos");
    }

    private static void borrar(File f) {
        File[] hijos = f.listFiles();
        if (hijos != null) for (File h : hijos) borrar(h);
        f.delete();
    }
}
