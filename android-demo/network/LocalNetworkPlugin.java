package com.muhammedshamaa.smartrouter.demo;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.net.ConnectException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

/** Read the default Wi-Fi route only. No SSID, scan, login or background connections. */
@CapacitorPlugin(name = "LocalNetwork")
public class LocalNetworkPlugin extends Plugin {
    private final AtomicBoolean checking = new AtomicBoolean();
    private ConnectivityManager.NetworkCallback observer;
    private volatile Socket pending;
    private volatile boolean paused;

    static android.content.ClipData sensitiveClip(String value) {
        android.content.ClipData clip = android.content.ClipData.newPlainText("Smart Router", value);
        android.os.PersistableBundle extras = new android.os.PersistableBundle();
        extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
        clip.getDescription().setExtras(extras);
        return clip;
    }

    @PluginMethod
    public void copySensitive(PluginCall call) {
        String value = call.getString("value");
        if (value == null || value.length() > 65536 || paused) {
            call.reject("Copy unavailable");
            return;
        }
        try {
            getContext().getSystemService(android.content.ClipboardManager.class)
                .setPrimaryClip(sensitiveClip(value));
            call.resolve();
        } catch (RuntimeException failure) {
            call.reject("Copy unavailable");
        }
    }

    private ConnectivityManager manager() {
        return (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    static final class Snapshot {
        final String state;
        final Network network;
        final InetAddress gateway;
        final String phone;

        Snapshot(String state) { this(state, null, null, null); }

        Snapshot(String state, Network network, InetAddress gateway, String phone) {
            this.state = state;
            this.network = network;
            this.gateway = gateway;
            this.phone = phone;
        }

        JSObject json() {
            JSObject result = new JSObject();
            result.put("state", state);
            if (phone != null) result.put("phone", phone);
            if (gateway != null) {
                result.put("gateway", gateway.getHostAddress());
                result.put("networkId", Long.toString(network.getNetworkHandle()));
            }
            return result;
        }

        boolean matches(PluginCall call) {
            return network != null && gateway != null && "ready".equals(state)
                && Long.toString(network.getNetworkHandle()).equals(call.getString("networkId"))
                && gateway.getHostAddress().equals(call.getString("gateway"))
                && phone.equals(call.getString("phone"));
        }
    }

    private Snapshot snapshot() { return snapshot(manager()); }

    private final java.util.Map<String,WifiChoice> choices=new java.util.concurrent.ConcurrentHashMap<>();
    private static final class WifiChoice {
        final WirelessControl.Radio radio;
        final Snapshot route;
        final long created=android.os.SystemClock.elapsedRealtime();
        WifiChoice(WirelessControl.Radio radio,Snapshot route){this.radio=radio;this.route=route;}
        boolean valid(PluginCall call){
            return route.matches(call) && android.os.SystemClock.elapsedRealtime()-created<120000;
        }
    }

    @PluginMethod public void wifiRead(PluginCall call){readLocal(call,false);}
    @PluginMethod public void clientsRead(PluginCall call){readLocal(call,true);}

    private void readLocal(PluginCall call,boolean clients){
        if(paused||!checking.compareAndSet(false,true)){call.reject("Unavailable");return;}
        choices.clear();
        new Thread(()->{
            JSObject result=new JSObject();
            String state="unsupported";
            try{
                Snapshot route=snapshot();
                if(paused||!route.matches(call)||!HiLink.allowed(route.gateway.getHostAddress()))throw new IOException();
                homeGateway=new HomeGateway(route.network,route.gateway,()->!paused&&snapshot().matches(call));
                WirelessControl wifi=homeGateway.wireless();
                if(clients){
                    for(java.util.Map.Entry<String,String> item:wifi.clients().entrySet())result.put(item.getKey(),item.getValue());
                    state="ok";
                }else{
                    for(int i=0;i<wifi.size();i++){
                        WirelessControl.Radio radio;
                        try{radio=wifi.read(i);}
                        catch(GatewayReport.Restricted denied){throw denied;}
                        catch(IOException unavailable){continue;}
                        String key=java.util.UUID.randomUUID().toString();
                        choices.put(key,new WifiChoice(radio,route));
                        result.put("choice"+i,key);
                        result.put("ssid"+i,radio.ssid);
                        result.put("visible"+i,radio.visible);
                        result.put("rename"+i,Boolean.toString(radio.rename));
                        result.put("broadcast"+i,Boolean.toString(radio.broadcast));
                        state="ok";
                    }
                }
            }catch(GatewayReport.Restricted denied){state="restricted";}
            catch(SocketTimeoutException timeout){state="timeout";}
            catch(Exception failure){state="unsupported";}
            finally{
                if(homeGateway!=null)homeGateway.close();
                homeGateway=null;
                if(paused||!snapshot().matches(call))state="changed";
                if(!state.equals("ok")){choices.clear();result=new JSObject();}
                result.put("state",state);
                checking.set(false);
                call.resolve(result);
            }
        },"ReadHomeInterfaces").start();
    }

    private void wifiResult(PluginCall call,String status){
        checking.set(false);
        JSObject out=new JSObject();
        out.put("state",status);
        call.resolve(out);
    }

    @PluginMethod public void wifiChange(PluginCall call){
        if(paused||!checking.compareAndSet(false,true)){call.reject("Unavailable");return;}
        String key=call.getString("choice"),field=call.getString("field"),value=call.getString("value");
        WifiChoice choice=key==null?null:choices.get(key);
        choices.clear();
        if(choice==null||!choice.valid(call)||!choice.radio.accepts(field,value)||!snapshot().matches(call)){
            wifiResult(call,"stale");return;
        }
        getActivity().runOnUiThread(()->{
            try{
                if(paused||!choice.valid(call)||!snapshot().matches(call)||getActivity().isFinishing()){
                    wifiResult(call,"stale");return;
                }
                boolean ar="ar".equals(call.getString("language"));
                String action="ssid".equals(field)?(ar?"الاسم الجديد":"New name")+"\n⁨"+value+"⁩":
                    ("1".equals(value)?(ar?"إظهار الشبكة":"Show network"):(ar?"إخفاء الشبكة":"Hide network"));
                String message=choice.route.gateway.getHostAddress()+" · Wi-Fi "+(choice.radio.index+1)+"\n⁨"+
                    choice.radio.ssid+"⁩\n"+action+"\n\n"+(ar?
                    "قد ينقطع الاتصال وتحتاج لإعادة توصيل الأجهزة. الاتصال المحلي غير مشفّر. أكّد فقط إذا كنت تدير هذا الراوتر على شبكة موثوقة.":
                    "Devices may disconnect and need to reconnect. Local HTTP is unencrypted. Confirm only on a trusted router you manage.");
                prompt=new android.app.AlertDialog.Builder(getActivity())
                    .setTitle(ar?"تأكيد تغيير الواي فاي":"Confirm Wi-Fi change")
                    .setMessage(message)
                    .setNegativeButton(android.R.string.cancel,(d,w)->d.cancel())
                    .setOnCancelListener(d->wifiResult(call,"cancel"))
                    .setPositiveButton(ar?"تطبيق مرة واحدة":"Apply once",(d,w)->new Thread(()->{
                        String result="stale";
                        try{
                            if(!paused && choice.valid(call) && snapshot().matches(call)){
                                homeGateway=new HomeGateway(choice.route.network,choice.route.gateway,
                                    ()->!paused&&choice.valid(call)&&snapshot().matches(call));
                                result=homeGateway.wireless().apply(choice.radio,field,value);
                                if(paused||!snapshot().matches(call))result="unconfirmed";
                            }
                        }catch(GatewayReport.Restricted denied){result="restricted";}
                        catch(Exception error){result="unconfirmed";}
                        finally{
                            if(homeGateway!=null)homeGateway.close();
                            homeGateway=null;
                            wifiResult(call,result);
                        }
                    },"ApplyHomeWifi").start()).create();
                prompt.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
                prompt.show();
            }catch(RuntimeException failure){wifiResult(call,"unavailable");}
        });
    }

    private volatile HomeGateway homeGateway;
    @PluginMethod
    public void homeReport(PluginCall call){ readGateway(call,GatewayReport.Protocol.IGD); }

    @PluginMethod
    public void lineReport(PluginCall call){ readGateway(call,GatewayReport.Protocol.TR064); }

    private void readGateway(PluginCall call,GatewayReport.Protocol protocol){
        if(paused || Build.VERSION.SDK_INT<28 || !checking.compareAndSet(false,true)){
            call.reject("Unavailable");return;
        }
        new Thread(()->{
            JSObject result=new JSObject();
            try{
                Snapshot route=snapshot();
                if(paused || !route.matches(call))throw new IOException();
                homeGateway=new HomeGateway(route.network,route.gateway,()->!paused && snapshot().matches(call));
                java.util.Map<String,String> fields=homeGateway.report(protocol);
                for(java.util.Map.Entry<String,String> field:fields.entrySet())result.put(field.getKey(),field.getValue());
                result.put("state",fields.isEmpty()?"unsupported":"ok");
            }catch(GatewayReport.Restricted denied){
                result.put("state","restricted");
            }catch(java.net.SocketTimeoutException timeout){
                result.put("state","timeout");
            }catch(Exception unavailable){
                result.put("state","unsupported");
            }finally{
                if(homeGateway!=null)homeGateway.close();
                homeGateway=null;
                checking.set(false);
            }
            if(paused || !snapshot().matches(call))call.reject("Changed");else call.resolve(result);
        },"HomeGatewayReport").start();
    }

    private volatile HiLink modem;

    @PluginMethod
    public void readHiLink(PluginCall call){
        if(paused || Build.VERSION.SDK_INT<28 || !checking.compareAndSet(false,true)){
            call.reject("Unavailable");return;
        }
        new Thread(()->{
            JSObject result=new JSObject();
            try{
                Snapshot route=snapshot();
                if(!paused && route.matches(call) && HiLink.allowed(route.gateway.getHostAddress())){
                    modem=new HiLink(route.network,route.gateway.getHostAddress(),()->!paused && snapshot().matches(call));
                    result=modem.status();
                }else result.put("state","changed");
            }catch(Exception unavailable){
                result.put("state","unsupported");
            }finally{
                if(modem!=null)modem.close();
                modem=null;
                checking.set(false);
            }
            if(paused || !snapshot().matches(call))call.reject("Changed");else call.resolve(result);
        },"HomeModemStatus").start();
    }

    private volatile VrTransport direct;
    private android.app.AlertDialog prompt;

    private void replyDirect(PluginCall call,String state,String version){replyDirect(call,state,version,null);}

    private void replyDirect(PluginCall call,String state,String version,VrSession session){
        checking.set(false);
        JSObject result=new JSObject();
        result.put("state",state);
        if(version!=null){
            result.put("version",version);
            if(session!=null){
                if(session.clients!=null)result.put("clients",new org.json.JSONArray(session.clients));
                for(java.util.Map.Entry<String,String> field:session.rates.entrySet())result.put(field.getKey(),field.getValue());
            }
        }
        call.resolve(result);
    }

    @PluginMethod
    public void verifyHome(PluginCall call){
        if(!checking.compareAndSet(false,true)){call.reject("Busy");return;}
        new Thread(()->{
            Snapshot home=snapshot();
            if(!"vr600v3".equals(call.getString("profile")) || paused || Build.VERSION.SDK_INT<28 || !home.matches(call) || !"192.168.1.1".equals(home.gateway.getHostAddress())){
                replyDirect(call,"changed",null);return;
            }
            VrSession check=null;
            try {
                direct=new VrTransport(home.network,()->!paused && snapshot().matches(call));
                check=new VrSession(direct);
                check.prepare();
                VrSession prepared=check;
                getActivity().runOnUiThread(()->askOwner(call,prepared));
            }catch(Exception failure){
                String status=check==null?"unavailable":check.stage;
                if("P01".equals(status)){
                    if(direct.httpError!=0)status="HTTP-"+direct.httpError;
                    else if(failure instanceof java.io.InterruptedIOException)status="timeout";
                }
                finishDirect(call,status,null);
            }
        },"CheckRouter").start();
    }

    private void finishDirect(PluginCall call,String status,String version){finishDirect(call,status,version,null);}

    private void finishDirect(PluginCall call,String status,String version,VrSession session){
        if(direct!=null)direct.close();
        direct=null;
        if(paused || !snapshot().matches(call)){status="changed";version=null;}
        replyDirect(call,status,version,session);
    }

    private void askOwner(PluginCall call,VrSession prepared){
        if(paused || direct==null || !snapshot().matches(call) || getActivity().isFinishing()){
            finishDirect(call,"changed",null);return;
        }
        try {
            boolean ar="ar".equals(call.getString("language"));
            android.widget.EditText input=new android.widget.EditText(getActivity());
            input.setHint(ar?"كلمة مرور إدارة الراوتر":"Router admin password");
            input.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
            input.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            input.setSaveEnabled(false);
            prompt=new android.app.AlertDialog.Builder(getActivity())
                .setTitle("Archer VR600 · 192.168.1.1")
                .setMessage(ar?"نجح فحص التوافق. استخدم واي فاي البيت الموثوق فقط. اتصال HTTP لا يؤكد هوية الراوتر. اقفل جلسات الإدارة الأول. محاولة واحدة لقراءة الإصدار والأجهزة وسرعة الخط بدون حفظ كلمة السر.":"Compatibility check passed. Trusted home Wi-Fi only. HTTP cannot verify router identity. Close other admin sessions first. Read firmware, device names and DSL rates once. Password is not saved.")
                .setView(input)
                .setNegativeButton(android.R.string.cancel,(d,w)->d.cancel())
                .setOnCancelListener(d->{input.setText("");finishDirect(call,"cancel",null);})
                .setPositiveButton(ar?"قراءة البيانات":"Read status",(d,w)->{
                    String secret=input.getText().toString();
                    input.setText("");
                    if(secret.isEmpty() || secret.length()>128){finishDirect(call,"invalid",null);return;}
                    new Thread(()->verifyOnce(call,prepared,secret),"HomeIdentity").start();
                }).create();
            prompt.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            prompt.show();
        }catch(RuntimeException error){finishDirect(call,"unavailable",null);}
    }

    private void verifyOnce(PluginCall call,VrSession check,String secret){
        String status="changed", version=null;
        try {
            if(paused || !snapshot().matches(call))return;
            version=check.verify(secret);
            status=check.logoutConfirmed?"verified":"cleanup";
        }catch(Exception ignored){
            status=check.stage;
        }finally{
            finishDirect(call,status,version,check);
        }
    }

    @PluginMethod
    public void openJournal(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (paused || Build.VERSION.SDK_INT < 28) {
                    call.reject("Journal unavailable");
                    return;
                }
                android.content.Intent intent = new android.content.Intent(getActivity(), ReaderActivity.class);
                intent.putExtra("journalOnly", true);
                intent.putExtra("arabic", "ar".equals(call.getString("language")));
                getActivity().startActivity(intent);
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Journal unavailable");
            }
        });
    }

    @PluginMethod
    public void openReader(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                Snapshot route = snapshot();
                if (!"vr600v3".equals(call.getString("profile")) || Build.VERSION.SDK_INT < 28 || paused || !route.matches(call)
                        || !"192.168.1.1".equals(route.gateway.getHostAddress())) {
                    call.reject("Reader unavailable");
                    return;
                }
                android.content.Intent intent = new android.content.Intent(getActivity(), ReaderActivity.class);
                intent.putExtra("network", route.network.getNetworkHandle());
                intent.putExtra("phone", route.phone);
                intent.putExtra("arabic", "ar".equals(call.getString("language")));
                getActivity().startActivity(intent);
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Reader unavailable");
            }
        });
    }

    static Snapshot snapshot(ConnectivityManager cm) {
        try {

            Network net = cm.getActiveNetwork();
            if (net == null) return new Snapshot("offline");
            NetworkCapabilities caps = cm.getNetworkCapabilities(net);
            if (caps == null) return new Snapshot("offline");
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return new Snapshot("vpn");
            if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return new Snapshot("notWifi");
            LinkProperties props = cm.getLinkProperties(net);
            if (props == null) return new Snapshot("noRoute");
            for (RouteInfo route : props.getRoutes()) {
                InetAddress gateway = route.getGateway();
                if (!route.isDefaultRoute() || !(gateway instanceof Inet4Address)
                        || !gateway.isSiteLocalAddress()) continue;
                for (LinkAddress link : props.getLinkAddresses()) {
                    InetAddress phone = link.getAddress();
                    if (!(phone instanceof Inet4Address) || !phone.isSiteLocalAddress()
                            || gateway.equals(phone)) continue;
                    if (!GatewayPolicy.onLink(phone.getAddress(), gateway.getAddress(), link.getPrefixLength())) continue;
                    if (!net.equals(cm.getActiveNetwork())) return new Snapshot("offline");
                    return new Snapshot("ready", net, gateway, phone.getHostAddress());
                }
            }
            return new Snapshot("noRoute");
        } catch (SecurityException error) {
            return new Snapshot("denied");
        }
    }

    @PluginMethod
    public void current(PluginCall call) {
        Snapshot route=snapshot();
        JSObject data=route.json();
        if(route.network!=null){
            try {
                NetworkCapabilities caps=manager().getNetworkCapabilities(route.network);
                if(caps!=null){
                    data.put("internet",caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL)?"portal":
                        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)?"validated":"unconfirmed");
                }
            }catch(SecurityException ignored){}
        }
        call.resolve(data);
    }

    @PluginMethod
    public void check(PluginCall call) {
        String scheme = call.getString("scheme");
        int port = GatewayPolicy.port(scheme);
        if (port == 0 || paused || !checking.compareAndSet(false, true)) {
            call.reject("Check unavailable");
            return;
        }
        // Do not block the UI or Capacitor's shared plugin queue on a socket timeout.
        new Thread(() -> {
            try {
                Snapshot current = snapshot();
                String result = "changed";
                if (!paused && current.matches(call)) {
                    try (Socket socket = current.network.getSocketFactory().createSocket()) {
                        pending = socket;
                        if (!paused && snapshot().matches(call)) {
                            socket.connect(new InetSocketAddress(current.gateway, port), 3000);
                            result = "reachable";
                        }
                    } catch (SocketTimeoutException error) {
                        result = "timeout";
                    } catch (ConnectException error) {
                        result = "refused";
                    } catch (SecurityException error) {
                        result = "denied";
                    } catch (IOException error) {
                        result = "failed";
                    }
                    if (paused || !snapshot().matches(call)) result = "changed";
                }
                JSObject reply = new JSObject();
                reply.put("result", result);
                call.resolve(reply);
            } catch (RuntimeException error) {
                call.reject("Network check failed");
            } finally {
                pending = null;
                checking.set(false);
            }
        }, "LocalGatewayCheck").start();
    }

    @Override
    protected void handleOnResume() {
        paused = false;
        bridge.triggerWindowJSEvent("routerNetworkChanged");
        if (observer != null || Build.VERSION.SDK_INT < 24) return;
        observer = new ConnectivityManager.NetworkCallback() {
            private void changed() {
                if (!paused) bridge.triggerWindowJSEvent("routerNetworkChanged");
            }
            @Override public void onAvailable(Network network) { changed(); }
            @Override public void onLost(Network network) { changed(); }
            @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) { changed(); }
            @Override public void onLinkPropertiesChanged(Network network, LinkProperties props) { changed(); }
        };
        try { manager().registerDefaultNetworkCallback(observer); }
        catch (RuntimeException ignored) { observer = null; } // Manual refresh remains available.
    }

    @Override
    protected void handleOnPause() {
        paused = true;
        choices.clear();
        HomeGateway runningReport=homeGateway;
        if(runningReport!=null)runningReport.close();
        HiLink modemCheck=modem;
        if(modemCheck!=null)modemCheck.close();
        VrTransport running=direct;
        if(running!=null)running.close();
        if(prompt!=null && prompt.isShowing())prompt.cancel();
        prompt=null;
        Socket socket = pending;
        if (socket != null) {
            try { socket.close(); } catch (IOException ignored) {}
        }
        if (observer != null) {
            try { manager().unregisterNetworkCallback(observer); }
            catch (RuntimeException ignored) {}
            observer = null;
        }
    }
}
