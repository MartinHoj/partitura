package io.github.martinhoj.partitura;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Abre el cuadro de impresión de Android con un PDF ya armado. */
@CapacitorPlugin(name = "Imprimir")
public class ImprimirPlugin extends Plugin {

    @PluginMethod
    public void imprimir(PluginCall call) {
        String camino = Uri.parse(call.getString("uri", "")).getPath();
        File archivo = new File(camino == null ? "" : camino);
        if (!archivo.canRead()) {
            call.reject("No se encontró el PDF para imprimir.");
            return;
        }
        String nombre = call.getString("nombre", archivo.getName());
        getActivity().runOnUiThread(() -> {
            PrintManager impresion = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            if (impresion == null) {
                call.reject("Este dispositivo no puede imprimir.");
                return;
            }
            PrintAttributes hoja = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
            impresion.print(nombre, new Documento(archivo, nombre), hoja);
            call.resolve();
        });
    }

    /** Las hojas ya están armadas en A4: se le pasa el archivo tal cual. */
    private static class Documento extends PrintDocumentAdapter {

        private final File archivo;
        private final String nombre;

        Documento(File archivo, String nombre) {
            this.archivo = archivo;
            this.nombre = nombre;
        }

        @Override
        public void onLayout(PrintAttributes antes, PrintAttributes ahora, CancellationSignal corte, LayoutResultCallback aviso, Bundle extras) {
            if (corte.isCanceled()) {
                aviso.onLayoutCancelled();
                return;
            }
            PrintDocumentInfo datos = new PrintDocumentInfo.Builder(nombre).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build();
            aviso.onLayoutFinished(datos, false);
        }

        @Override
        public void onWrite(PageRange[] paginas, ParcelFileDescriptor destino, CancellationSignal corte, WriteResultCallback aviso) {
            new Thread(() -> {
                try (InputStream desde = new FileInputStream(archivo); OutputStream hasta = new FileOutputStream(destino.getFileDescriptor())) {
                    byte[] trozo = new byte[1 << 16];
                    for (int n; (n = desde.read(trozo)) > 0; ) {
                        if (corte.isCanceled()) {
                            aviso.onWriteCancelled();
                            return;
                        }
                        hasta.write(trozo, 0, n);
                    }
                    aviso.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
                } catch (IOException e) {
                    aviso.onWriteFailed("No se pudo leer el PDF.");
                }
            }).start();
        }
    }
}
