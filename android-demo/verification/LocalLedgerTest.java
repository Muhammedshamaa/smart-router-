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
    @Test public void readerGraceIsBoundedAndRouteSpecific() {
        assertTrue(ReaderActivity.canResume(59999L,true));
        assertFalse(ReaderActivity.canResume(60000L,true));
        assertFalse(ReaderActivity.canResume(1000L,false));
        assertFalse(ReaderActivity.canResume(-1L,true));
    }

    @Test public void clipboardIsMarkedSensitive() {
        android.content.ClipData clip = LocalNetworkPlugin.sensitiveClip("fixture");
        assertTrue(clip.getDescription().getExtras().getBoolean("android.content.extra.IS_SENSITIVE"));
        assertEquals("fixture",clip.getItemAt(0).getText().toString());
    }

    @Test public void loginUsesFixedLocalPostAndEscapesFields() throws Exception {
        okhttp3.Request setup=VrTransport.localRequest("/cgi/getParm","");
        assertEquals("POST",setup.method());
        assertEquals("/cgi/getParm",setup.url().encodedPath());
        assertEquals("192.168.1.1",setup.url().host());
        assertEquals(0L,setup.body().contentLength());
        assertEquals(1,setup.url().querySize());
        assertNotNull(setup.url().queryParameter("_"));
        okhttp3.Request request=VrTransport.loginRequest("abc+/==","f00d");
        assertEquals("POST",request.method());
        assertEquals("192.168.1.1",request.url().host());
        assertEquals("/cgi/login",request.url().encodedPath());
        assertEquals("abc+/==",request.url().queryParameter("data"));
        assertEquals("f00d",request.url().queryParameter("sign"));
        assertEquals("0",request.url().queryParameter("LoginStatus"));
        assertEquals(0L,request.body().contentLength());
    }

    @Test public void modemStatusIsBoundedAndContainsOnlyCounters() throws Exception {
        com.getcapacitor.JSObject out=new com.getcapacitor.JSObject();
        assertTrue(HiLink.allowed("192.168.8.1"));
        assertFalse(HiLink.allowed("example.org"));
        assertEquals("ok",HiLink.parse("<response><CurrentWifiUser>0</CurrentWifiUser><SignalIcon>4</SignalIcon><Serial>private</Serial></response>",false,out));
        assertEquals(0,out.getInt("wifi"));
        assertEquals(4,out.getInt("signal"));
        assertEquals(2,out.length());
        assertEquals("ok",HiLink.parse("<response><CurrentDownloadRate>123456</CurrentDownloadRate></response>",true,out));
        assertEquals(123456,out.getInt("down"));
        assertFalse(out.has("up"));
        assertEquals("restricted",HiLink.parse("<error><code>100003</code></error>",false,out));
        assertEquals("unsupported",HiLink.parse("<html>login</html>",false,out));
        assertEquals("unsupported",HiLink.parse("<!DOCTYPE xml><response/>",false,out));
    }

    @Test public void readGatewayModelWithoutNetwork() throws Exception {
        String xml="<root xmlns='urn:schemas-upnp-org:device-1-0'><device><deviceType>urn:schemas-upnp-org:device:InternetGatewayDevice:1</deviceType><modelName>H188A</modelName></device></root>";
        GatewayReport reader=new GatewayReport("192.168.1.1",(uri,action,body)->xml);
        assertEquals("H188A",reader.read(java.net.URI.create("http://192.168.1.1/device.xml")).get("model"));
    }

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
                    "JSON.stringify([document.readyState,document.querySelectorAll('select').length>=2 && document.body.textContent.includes('H188A') && document.body.textContent.includes('DG8045'),document.querySelectorAll('button').length])",
                    state::set));
                Thread.sleep(500);
                if(state.get()!=null && state.get().contains("true"))return;
            }
            fail("Live home was not rendered: "+state.get());
        } finally { runner.runOnMainSync(activity::finish); }
    }

    @Test public void ledgerRoundTripAndIdentity() throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue(context.getPackageName().endsWith(".engine90"));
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
