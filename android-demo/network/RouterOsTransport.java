package com.muhammedshamaa.smartrouter.demo;

import okhttp3.*;
import java.io.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;
import static java.nio.charset.StandardCharsets.UTF_8;

final class RouterOsTransport implements RouterOs.Rest {
    private final OkHttpClient http;
    private final BooleanSupplier valid;
    private final String base,auth;
    private volatile boolean closed;
    RouterOsTransport(android.net.Network network,String host,String user,String password,BooleanSupplier current){
        valid=current;
        base="https://"+host+"/rest/";
        auth=Credentials.basic(user,password,UTF_8);
        http=new OkHttpClient.Builder().socketFactory(network.getSocketFactory()).proxy(java.net.Proxy.NO_PROXY)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .connectTimeout(4,TimeUnit.SECONDS).callTimeout(7,TimeUnit.SECONDS).build();
    }
    public String request(String method,String path,JSONObject body)throws Exception{
        if(closed||!valid.getAsBoolean())throw new IOException();
        Request.Builder req=new Request.Builder().url(base+path).header("Authorization",auth);
        RequestBody payload=null;
        if(body!=null||!method.equals("GET")){
            byte[] bytes=body==null?new byte[0]:body.toString().getBytes(UTF_8);
            payload=new RequestBody(){
                public MediaType contentType(){return MediaType.get("application/json");}
                public boolean isOneShot(){return true;}
                public long contentLength(){return bytes.length;}
                public void writeTo(okio.BufferedSink sink)throws IOException{
                    if(closed||!valid.getAsBoolean())throw new IOException();
                    sink.write(bytes);
                }
            };
        }
        try(Response res=http.newCall(req.method(method,payload).build()).execute()){
            if(res.code()==401||res.code()==403)throw new GatewayReport.Restricted();
            if(!res.isSuccessful()||closed||!valid.getAsBoolean())throw new IOException();
            if(!method.equals("GET"))return "";
            if(res.body()==null||res.body().contentLength()>131072)throw new IOException();
            InputStream in=res.body().byteStream();
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buffer=new byte[4096];
            int n;
            while((n=in.read(buffer))!=-1){
                if(closed||out.size()+n>131072)throw new IOException();
                out.write(buffer,0,n);
            }
            return new String(out.toByteArray(),UTF_8);
        }
    }
    void close(){closed=true;http.dispatcher().cancelAll();http.connectionPool().evictAll();}
}
