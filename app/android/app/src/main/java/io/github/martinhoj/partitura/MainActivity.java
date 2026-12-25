package io.github.martinhoj.partitura;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Si Android recrea la pantalla, lo que la abrió ya se atendió.
        if (savedInstanceState != null) setIntent(new Intent());
        registerPlugin(RecibidosPlugin.class);
        registerPlugin(SonidoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
