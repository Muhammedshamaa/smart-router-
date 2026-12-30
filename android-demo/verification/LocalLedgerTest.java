package com.muhammedshamaa.smartrouter.demo;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONObject;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LocalLedgerTest {
    @Test public void liveHomeIsRendered() throws Exception {
        android.app.Instrumentation runner=InstrumentationRegistry.getInstrumentation();
        Context context=runner.getTargetContext();
        android.content.Intent launch=new android.content.Intent(context,MainActivity.class)
            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity activity=(MainActivity)runner.startActivitySync(launch);
        java.util.concurrent.atomic.AtomicReference<String> state = new java.util.concurrent.atomic.AtomicReference<>("");
        try {
            for(int i=0;i<40;i++){
                runner.runOnMainSync(()->activity.getBridge().getWebView().evaluateJavascript(
                    "JSON.stringify([document.readyState,document.body.innerText.includes('VR600'),document.querySelectorAll('button').length])",
                    state::set));
                Thread.sleep(500);
                if(state.get()!=null && state.get().contains("true"))return;
            }
            fail("Live home was not rendered: "+state.get());
        } finally { runner.runOnMainSync(activity::finish); }
    }

    @Test public void ledgerRoundTripAndIdentity() throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue(context.getPackageName().endsWith(".direct711"));
        LocalLedger first=new LocalLedger(context);
        assertEquals("",first.transfer("load",""));
        String raw="{\"addresses\":[\"02AA00000001\",\"02AA00000002\"],\"devices\":[[],[]]}";
        String safe=first.snapshot(raw);
        assertFalse(safe.contains("02AA000000"));
        org.json.JSONArray keys=new JSONObject(safe).getJSONArray("keys");
        assertEquals(22,keys.getString(0).length());
        assertNotEquals(keys.getString(0),keys.getString(1));
        assertEquals("ok",first.transfer("save","مثال"));
        LocalLedger second=new LocalLedger(context);
        assertEquals(safe,second.snapshot(raw));
        assertEquals("مثال",second.transfer("load",""));
        assertFalse(context.getSharedPreferences("traffic-v1",0).getString("journal","").contains("مثال"));
        assertEquals("ok",second.transfer("clear",""));
        assertEquals("",first.transfer("load",""));
    }
}
