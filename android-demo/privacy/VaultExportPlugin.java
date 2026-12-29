package com.muhammedshamaa.smartrouter.demo;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "VaultExport")
public class VaultExportPlugin extends Plugin {
    // Keep the payload out of activity extras and the system picker.
    private String pending;

    @PluginMethod
    public synchronized void save(PluginCall call) {
        String packed = call.getString("backup");
        if (pending != null || packed == null || !packed.startsWith("SRV2W:") || packed.length() > 8388608) {
            call.reject("Invalid or pending backup");
            return;
        }
        pending = packed;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, "smart-router-vault.enc");
        try {
            startActivityForResult(call, intent, "saveResult");
        } catch (RuntimeException error) {
            pending = null;
            call.reject("Could not open document picker");
        }
    }

    @ActivityCallback
    private synchronized void saveResult(PluginCall call, ActivityResult result) {
        String payload = pending;
        pending = null;
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            JSObject reply = new JSObject();
            reply.put("cancelled", true);
            call.resolve(reply);
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (payload == null || result.getResultCode() != Activity.RESULT_OK ||
                uri == null || !"content".equals(uri.getScheme())) {
            call.reject("No destination");
            return;
        }
        execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IOException();
                stream.write(payload.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | RuntimeException error) {
                call.reject("Backup write failed");
                return;
            }
            call.resolve(new JSObject());
        });
    }
}
