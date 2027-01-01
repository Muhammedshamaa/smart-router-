package com.muhammedshamaa.smartrouter.demo;

import android.net.Network;
import java.net.*;
import java.io.*;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import okhttp3.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** One requested IGD read on the existing Wi-Fi route. Never contacts other hosts. */
final class HomeGateway {
    private final Network network;
    private final InetAddress target;
    private final BooleanSupplier valid;
    private final OkHttpClient http;
    private volatile DatagramSocket discovery;
    private volatile boolean stopped;
    private final long deadline=android.os.SystemClock.elapsedRealtime()+12000;
    HomeGateway(Network network,InetAddress target,BooleanSupplier valid){
        this.network=network; this.target=target; this.valid=valid;
        http=new OkHttpClient.Builder().socketFactory(network.getSocketFactory()).proxy(java.net.Proxy.NO_PROXY)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .connectTimeout(2,TimeUnit.SECONDS).callTimeout(3,TimeUnit.SECONDS).build();
    }
    void close(){
        stopped=true;
        DatagramSocket socket=discovery;
        if(socket!=null)socket.close();
        http.dispatcher().cancelAll();
        http.connectionPool().evictAll();
    }
    private void ensure()throws IOException{
        if(stopped || !valid.getAsBoolean() || android.os.SystemClock.elapsedRealtime()>deadline)throw new IOException();
    }
    private String read(URI uri,String action,String request)throws IOException{
        ensure();
        Request.Builder b=new Request.Builder().url(uri.toASCIIString());
        if(action!=null){
            final byte[] bytes=request.getBytes(UTF_8);
            b.header("SOAPAction","\""+action+"\"").post(new RequestBody(){
                @Override public MediaType contentType(){return MediaType.get("text/xml; charset=utf-8");}
                @Override public long contentLength(){return bytes.length;}
                @Override public boolean isOneShot(){return true;}
                @Override public void writeTo(okio.BufferedSink sink)throws IOException{sink.write(bytes);}
            });
        }
        Request r=b.build();
        if(!target.getHostAddress().equals(r.url().host()))throw new IOException();
        try(Response res=http.newCall(r).execute()){
            if(res.code()==401 || res.code()==403)throw new GatewayReport.Restricted();
            if(res.code()!=200 || res.body()==null)throw new IOException();
            InputStream in=res.body().byteStream();
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buf=new byte[4096];
            int len;
            while((len=in.read(buf))!=-1){
                if(out.size()+len>131072 || stopped)throw new IOException();
                out.write(buf,0,len);
            }
            return new String(out.toByteArray(),UTF_8);
        }
    }
    private URI discover(GatewayReport.Protocol protocol)throws IOException{
        String host=target.getHostAddress();
        GatewayReport parser=new GatewayReport(host,this::read,protocol);
        URI description;
        try(DatagramSocket socket=new DatagramSocket()){
            discovery=socket;
            network.bindSocket(socket);
            socket.setSoTimeout(3200);
            String query="M-SEARCH * HTTP/1.1\r\nHOST: "+host+":1900\r\nMAN: \"ssdp:discover\"\r\n"+
                "ST: "+protocol.target()+"\r\nMX: 2\r\n\r\n";
            byte[] data=query.getBytes(UTF_8);
            ensure();
            socket.send(new DatagramPacket(data,data.length,target,1900));
            DatagramPacket answer=new DatagramPacket(new byte[8192],8192);
            socket.receive(answer);
            if(!target.equals(answer.getAddress()))throw new IOException();
            description=parser.location(new String(answer.getData(),0,answer.getLength(),UTF_8));
        }
        ensure();
        return description;
    }
    Map<String,String> report(GatewayReport.Protocol protocol)throws IOException{
        return new GatewayReport(target.getHostAddress(),this::read,protocol).read(discover(protocol));
    }
    WirelessControl wireless()throws IOException{
        return new WirelessControl(target.getHostAddress(),this::read,discover(GatewayReport.Protocol.TR064));
    }
}
