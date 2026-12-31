package com.muhammedshamaa.smartrouter.demo;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/** Only the offline dashboard can access the encrypted local usage journal. */
final class LocalLedger {
    private final SharedPreferences prefs;
    private SecretKey signing;
    LocalLedger(Context context) {
        prefs = context.getSharedPreferences("traffic-v1", Context.MODE_PRIVATE);
    }

    private SecretKey key(boolean identity) throws Exception {
        String alias = identity ? "router.device.v1" : "router.history.v1";
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(alias)) return (SecretKey)ks.getKey(alias, null);
        if (!identity && prefs.contains("journal")) throw new IllegalStateException();
        KeyGenerator generator = KeyGenerator.getInstance(identity ? "HmacSHA256" : "AES", "AndroidKeyStore");
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(alias, identity
            ? KeyProperties.PURPOSE_SIGN : KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT);
        if (identity) b.setDigests(KeyProperties.DIGEST_SHA256);
        else b.setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE);
        generator.init(b.setKeySize(256).build());
        return generator.generateKey();
    }

    String snapshot(String raw) {
        if (raw == null || raw.length() > 64000) return "null";
        try {
            JSONObject src = new JSONObject(raw);
            JSONObject out = new JSONObject();
            if (src.optBoolean("login")) return "{\"login\":true}";
            JSONArray devices = src.optJSONArray("devices"), ids = src.optJSONArray("addresses");
            if (devices != null) {
                JSONArray keys = new JSONArray();
                Mac mac = null;
                for (int i = 0; i < devices.length(); i++) {
                    String id = ids == null ? "" : ids.optString(i,"");
                    String token = "";
                    if (id.matches("[0-9A-F]{12}") && !id.equals("000000000000") && !id.equals("FFFFFFFFFFFF")) {
                        try {
                            if (signing == null) signing = key(true);
                            if (mac == null) {
                                mac = Mac.getInstance("HmacSHA256");
                                mac.init(signing);
                            }
                            token = Base64.encodeToString(mac.doFinal(id.getBytes(StandardCharsets.US_ASCII)),
                                Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE).substring(0,22);
                        } catch (Exception unsupported) { mac = null; }
                    }
                    keys.put(token);
                }
                out.put("devices",devices);
                out.put("keys",keys);
            }
            if (src.optBoolean("unsupported")) out.put("unsupported",true);
            out.put("line",src.optJSONArray("line"));
            return out.toString();
        } catch (Exception malformed) { return "null"; }
    }

    String transfer(String operation, String payload) {
        try {
            if ("clear".equals(operation)) return prefs.edit().clear().commit() ? "ok" : "error";
            String value = prefs.getString("journal",null);
            if (value == null && "load".equals(operation)) return "";
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            if ("load".equals(operation)) {
                String[] fields = value.split(":");
                cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(fields[0],0)));
                return new String(cipher.doFinal(Base64.decode(fields[1],0)),StandardCharsets.UTF_8);
            }
            if ("save".equals(operation) && payload != null && payload.length() < 600000) {
                cipher.init(Cipher.ENCRYPT_MODE,key(false));
                String stored = Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP) + ":" +
                    Base64.encodeToString(cipher.doFinal(payload.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
                prefs.edit().putString("journal",stored).apply();
                return "ok";
            }
        } catch (Exception ignored) { /* no payloads in logs */ }
        return "error";
    }
}
