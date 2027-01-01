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
        assertTrue(context.getPackageName().endsWith(".engine97"));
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
    static final class Sim implements RouterOs.Rest {
        JSONObject rule;
        boolean dynamic,lost;
        int writes;
        public String request(String method,String path,JSONObject body)throws Exception{
            if(method.equals("GET")){
                if(path.startsWith("system/resource?"))return "{'platform':'MikroTik','version':'7.18'}";
                if(path.startsWith("interface/wifi?"))return "[{'.id':'*1','name':'wifi1','disabled':'false','security.authentication-types':'wpa2-psk'}]";
                if(path.startsWith("ip/dhcp-server/lease?"))return "[{'status':'bound','active-address':'192.168.88.8','address':'192.168.88.8','active-mac-address':'02:11:22:33:44:55','mac-address':'02:11:22:33:44:55','dynamic':'"+dynamic+"'}]";
                if(path.startsWith("queue/simple?")||path.startsWith("interface/wifi/access-list?"))return rule==null?"[]":"["+rule+"]";
                throw new AssertionError(path);
            }
            writes++;
            if(lost)throw new java.io.IOException();
            if(method.equals("PUT"))rule=body.put(".id","*AB").put("disabled","false");
            else if(method.equals("DELETE")){assertTrue(path.endsWith("/*AB"));rule=null;}
            else if(method.equals("PATCH")){assertEquals("interface/wifi/*1",path);assertEquals("Example99",body.getString("security.passphrase"));}
            else assertEquals("system/reboot",path);
            return "";
        }
        RouterOs session(){return new RouterOs(this,"192.168.88.5","192.168.88.1");}
    }
    @Test public void routerOsWifiAndLimits()throws Exception{
        Sim s=new Sim();
        String m="02:11:22:33:44:55";
        assertTrue(s.session().run("list","","","").contains(m));
        assertEquals("verified",s.session().run("block",m,"",""));
        assertEquals("reject",s.rule.getString("action"));
        assertEquals("verified",s.session().run("unblock",m,"",""));
        assertEquals("verified",s.session().run("limit",m,"512","4096"));
        assertEquals("512000/4096000",s.rule.getString("max-limit"));
        assertEquals("verified",s.session().run("unlimit",m,"",""));
        assertEquals("accepted",s.session().run("key","wifi1","Example99","Example99"));
        assertEquals("accepted",s.session().run("reboot","","",""));
        assertEquals(6,s.writes);
    }
    @Test public void routerOsRefusesUnsafeTargetsAndNeverRetries()throws Exception{
        Sim s=new Sim();
        String m="02:11:22:33:44:55";
        s.dynamic=true;
        assertEquals("static",s.session().run("limit",m,"2","3"));
        assertEquals("invalid",new RouterOs(s,"192.168.88.8","192.168.88.1").run("block",m,"",""));
        assertEquals("invalid",s.session().run("key","wifi1","test","test"));
        s.rule=new JSONObject().put("comment","existing");
        assertEquals("conflict",s.session().run("block",m,"",""));
        assertEquals("missing",s.session().run("unblock",m,"",""));
        assertEquals(0,s.writes);
        s.lost=true;
        assertEquals("unconfirmed",s.session().run("reboot","","",""));
        assertEquals(1,s.writes);
    }
    @Test public void hilinkTotalsAreNotTruncatedOrInvented() throws Exception {
        com.getcapacitor.JSObject out=new com.getcapacitor.JSObject();
        assertEquals("ok",HiLink.parse("<response><CurrentUpload>0</CurrentUpload><CurrentDownload>43701000</CurrentDownload><TotalUpload>1000000000001</TotalUpload><CurrentConnectTime>61</CurrentConnectTime><TotalDownload>-1</TotalDownload><IMEI>123456789</IMEI></response>",true,out));
        assertEquals(1000000000001L,out.getLong("TotalUpload"));
        assertEquals(0L,out.getLong("CurrentUpload"));
        assertEquals(4,out.length());
        assertFalse(out.has("IMEI"));
        assertFalse(out.has("TotalDownload"));
    }
    @Test public void zteCellularFieldsOnly() throws Exception {
        com.getcapacitor.JSObject out=new com.getcapacitor.JSObject();
        assertEquals("ok",HiLink.parseMf("{\"signalbar\":\"3\",\"lte_rsrp\":\"-107 dBm\",\"network_type\":\"LTE\",\"wan_active_band\":\"Band 3\",\"imei\":\"private\"}",out));
        assertEquals(4,out.length());
        assertEquals(-107,out.getInt("rsrp"));
        assertFalse(out.has("imei"));
        out=new com.getcapacitor.JSObject();
        assertEquals("restricted",HiLink.parseMf("{\"error\":1,\"signalbar\":4}",out));
        assertEquals("unsupported",HiLink.parseMf("{\"lte_rsrp\":\"-999\",\"signalbar\":6}",out));
        assertEquals("unsupported",HiLink.parseMf("<html>login</html>",out));
        assertEquals(0,out.length());
    }
}
