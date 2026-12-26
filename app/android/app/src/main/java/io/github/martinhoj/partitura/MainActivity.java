package io.github.martinhoj.partitura;

import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static final int ESPERA_MAXIMA = 3000;
    private boolean dibujada = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Si Android recrea la pantalla, lo que la abrió ya se atendió.
        if (savedInstanceState != null) setIntent(new Intent());
        registerPlugin(RecibidosPlugin.class);
        registerPlugin(SonidoPlugin.class);
        registerPlugin(ImprimirPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        sostenerArranque();
    }

    /** Deja la pantalla de arranque hasta que la app dibujó la suya: si no, entre las dos se ve un instante en blanco. */
    private void sostenerArranque() {
        View contenido = findViewById(android.R.id.content);
        long limite = SystemClock.uptimeMillis() + ESPERA_MAXIMA;
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView vista, String url) {
                dibujada = true;
            }
        });
        contenido.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                if (!dibujada && SystemClock.uptimeMillis() < limite) return false;
                contenido.getViewTreeObserver().removeOnPreDrawListener(this);
                return true;
            }
        });
    }
}
