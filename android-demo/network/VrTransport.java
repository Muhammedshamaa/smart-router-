package com.muhammedshamaa.smartrouter.demo;

import android.net.Network;
import java.io.*;
import java.net.Proxy;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import okhttp3.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Dedicated, Wi-Fi-bound requests. Cookies are kept only for this operation. */
final class VrTransport implements VrSession.Transport {
    private static final String ORIGIN="http://192.168.1.1";
    private final OkHttpClient client;
    private final BooleanSupplier current;
    private String session;
    int httpError;
    private volatile boolean closed;
    VrTransport(Network wifi, BooleanSupplier current) {
        this.current=current;
        client=new OkHttpClient.Builder().socketFactory(wifi.getSocketFactory()).proxy(Proxy.NO_PROXY)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .callTimeout(6,TimeUnit.SECONDS).connectTimeout(3,TimeUnit.SECONDS).build();
    }
    void close(){
        closed=true;
        client.dispatcher().cancelAll();
        client.connectionPool().evictAll();
        session=null;
    }
    private boolean loginSent;

    // The getParm protocol uses an empty POST and encoded fields. Never log request URLs.
    static Request loginRequest(String ciphertext,String signature){
        HttpUrl url=HttpUrl.get(ORIGIN+"/cgi/login").newBuilder()
            .addQueryParameter("data",ciphertext).addQueryParameter("sign",signature)
            .addQueryParameter("Action","1").addQueryParameter("LoginStatus","0")
            .addQueryParameter("isMobile","0").addQueryParameter("_",Long.toString(System.currentTimeMillis())).build();
        return new Request.Builder().url(url).post(RequestBody.create(null,new byte[0])).build();
    }
    @Override public synchronized String login(String ciphertext,String signature) throws IOException {
        if(loginSent || closed)throw new IOException();
        loginSent=true;
        return send(loginRequest(ciphertext,signature).newBuilder(),null);
    }
    @Override public String request(String path,String body,String token) throws IOException {
        return send(localRequest(path,body).newBuilder(),token);
    }
    static Request localRequest(String path,String body) throws IOException {
        if(!("/".equals(path) || "/cgi/getParm".equals(path) || "/cgi_gdpr".equals(path)))throw new IOException();
        Request.Builder b=new Request.Builder().url(ORIGIN+path+"?_="+System.currentTimeMillis());
        if(body!=null)b.post(RequestBody.create(null,body.getBytes(UTF_8)));
        return b.build();
    }
    private String send(Request.Builder b,String token) throws IOException {
        b.header("Referer",ORIGIN+"/").header("Cache-Control","no-store");
        if(session!=null)b.header("Cookie",session);
        if(token!=null)b.header("TokenID",token);
        Call call=client.newCall(b.build());
        if(closed || !current.getAsBoolean())throw new IOException();
        try(Response response=call.execute()){
            if(response.code()!=200 || response.body()==null){httpError=response.code();throw new IOException();}
            for(Cookie c:Cookie.parseAll(response.request().url(),response.headers()))
                if("JSESSIONID".equals(c.name()) && !c.secure() && c.value().matches("[A-Za-z0-9._-]{1,160}"))
                    session="JSESSIONID="+c.value();
            InputStream in=response.body().byteStream();
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buffer=new byte[4096];
            int n;
            while((n=in.read(buffer))!=-1){
                if(out.size()+n>524288 || closed)throw new IOException();
                out.write(buffer,0,n);
            }
            if(!current.getAsBoolean())throw new IOException();
            return new String(out.toByteArray(),UTF_8);
        }
    }
}
