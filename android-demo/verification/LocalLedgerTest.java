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
    @Test public void ledgerRoundTripAndIdentity() throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue(context.getPackageName().endsWith(".home6"));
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
