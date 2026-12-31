package com.muhammedshamaa.smartrouter.demo;

import android.net.Network;
import android.util.Xml;
import com.getcapacitor.JSObject;
import org.xmlpull.v1.XmlPullParser;
import okhttp3.*;
import java.io.*;
import java.net.Proxy;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import static java.nio.charset.StandardCharsets.UTF_8;

/** User-initiated, local read only. No login, redirects, router commands or raw payloads on the bridge. */
final class HiLink {
    static boolean allowed(String host){
        return "192.168.8.1".equals(host)||"192.168.1.1".equals(host)
            ||"192.168.0.1".equals(host)||"192.168.100.1".equals(host);
    }
    private final OkHttpClient client;
    private final String host;
    private final BooleanSupplier valid;
    private volatile boolean stopped;
    HiLink(Network wifi,String gateway,BooleanSupplier valid){
        if(!allowed(gateway))throw new IllegalArgumentException();
        this.host=gateway;
        this.valid=valid;
        client=new OkHttpClient.Builder().socketFactory(wifi.getSocketFactory()).proxy(Proxy.NO_PROXY)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .callTimeout(5,TimeUnit.SECONDS).connectTimeout(3,TimeUnit.SECONDS).build();
    }
    void close(){stopped=true;client.dispatcher().cancelAll();client.connectionPool().evictAll();}
    static String parse(String xml,boolean traffic,JSObject out)throws Exception {
        if(xml.length()>65536 || xml.contains("<!"))return "unsupported";
        XmlPullParser p=Xml.newPullParser();
        p.setInput(new StringReader(xml.trim()));
        if(p.nextTag()!=XmlPullParser.START_TAG)return "unsupported";
        if("error".equals(p.getName())){
            while(p.nextTag()==XmlPullParser.START_TAG){
                if("code".equals(p.getName())){
                    String code=p.nextText().trim();
                    return "100003".equals(code) || "125002".equals(code) ? "restricted":"unsupported";
                }
                p.nextText();
            }
            return "unsupported";
        }
        if(!"response".equals(p.getName()))return "unsupported";
        JSObject values=new JSObject();
        while(p.nextTag()==XmlPullParser.START_TAG){
            String field=p.getName(), value=p.nextText().trim();
            if(!value.matches("[0-9]{1,12}"))continue;
            long n=Long.parseLong(value);
            if(!traffic && "CurrentWifiUser".equals(field) && n<=65535)values.put("wifi",n);
            if(!traffic && "SignalIcon".equals(field) && n<=5)values.put("signal",n);
            if(traffic && "CurrentDownloadRate".equals(field))values.put("down",n);
            if(traffic && "CurrentUploadRate".equals(field))values.put("up",n);
        }
        if(p.next()!=XmlPullParser.END_DOCUMENT || values.length()==0)return "unsupported";
        for(String k:new String[]{"wifi","signal","up","down"})if(values.has(k))out.put(k,values.getLong(k));
        return "ok";
    }
    private String read(boolean traffic,JSObject out)throws Exception{
        if(stopped || !valid.getAsBoolean())return "changed";
        String path=traffic?"traffic-statistics":"status";
        Request r=new Request.Builder().url("http://"+host+"/api/monitoring/"+path).get().header("Cache-Control","no-store").build();
        try(Response response=client.newCall(r).execute()){
            if(response.code()==401 || response.code()==403)return "restricted";
            if(response.code()!=200 || response.body()==null)return "unsupported";
            InputStream in=response.body().byteStream();
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] buf=new byte[4096];
            int n;
            while((n=in.read(buf))!=-1){
                if(stopped || bytes.size()+n>65536)throw new IOException();
                bytes.write(buf,0,n);
            }
            return parse(new String(bytes.toByteArray(),UTF_8),traffic,out);
        }
    }
    JSObject status() throws Exception{
        JSObject out=new JSObject();
        String state=read(false,out);
        if("ok".equals(state)){
            try{out.put("rates",read(true,out));}catch(Exception unavailable){out.put("rates","unsupported");}
        }
        if(stopped || !valid.getAsBoolean())throw new IOException();
        out.put("state",state);
        return out;
    }
}
