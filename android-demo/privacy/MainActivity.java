package com.muhammedshamaa.smartrouter.demo;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        registerPlugin(VaultExportPlugin.class);
        registerPlugin(LocalNetworkPlugin.class);
        super.onCreate(state);
    }
}
