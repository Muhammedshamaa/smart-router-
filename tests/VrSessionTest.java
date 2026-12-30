package com.muhammedshamaa.smartrouter.demo;

import java.io.IOException;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.util.concurrent.atomic.AtomicInteger;

public class VrSessionTest {
    static void reject(String reply) throws Exception {
        try {VrSession.firmware(reply); throw new AssertionError();}
        catch(IOException expected){}
    }
    public static void main(String[] args)throws Exception{
        String version="1.7.0 0.9.1 v009e.0 Build 240929 Rel.31907n";
        String body="[0,0,0,0,0,0]0\r\nmodelName=Archer VR600\r\nhardwareVersion=Archer VR600 v3 00000000\r\nsoftwareVersion="+version+"\r\n[error]0\r\n";
        assert VrSession.firmware(body).equals(version);
        reject(body.replace("v3","v2"));
        reject(body.replace("VR600","VR400"));
        reject(body.replace("[error]0","[error]1"));
        reject("<html>Archer VR600</html>");
        AtomicInteger calls=new AtomicInteger();
        VrSession wrong=new VrSession((path,data,token)->{
            assert calls.incrementAndGet()==1 && path.equals("/") && data==null;
            return "Other gateway";
        });
        try{wrong.prepare();throw new AssertionError();}catch(IOException expected){}
        assert calls.get()==1 && wrong.stage.equals("identity");
        KeyPairGenerator gen=KeyPairGenerator.getInstance("RSA");
        gen.initialize(512);
        String modulus=((RSAPublicKey)gen.generateKeyPair().getPublic()).getModulus().toString(16);
        calls.set(0);
        VrSession stop=new VrSession((path,data,token)->{
            switch(calls.incrementAndGet()){
                case 1:return "Archer VR600";
                case 2:
                    assert path.equals("/cgi/getGDPRParm") && data.isEmpty();
                    return "var nn=\""+modulus+"\"; var ee=\"010001\"; var seq=\"700\"; $.ret=0;";
                case 3:
                    assert path.equals("/cgi_gdpr") && token==null;
                    assert data.startsWith("sign=") && !data.contains("test-only");
                    throw new IOException();
                default:throw new AssertionError("Unexpected retry");
            }
        });
        stop.prepare();
        try{stop.verify("test-only");throw new AssertionError();}catch(IOException expected){}
        assert calls.get()==3 && stop.stage.equals("login");
        for(int bits:new int[]{512,1024,2048}){
            gen.initialize(bits);
            String n=((RSAPublicKey)gen.generateKeyPair().getPublic()).getModulus().toString(16);
            String params="var nn = '00"+n+"';\nvar ee='010001';\r\nvar seq=700; $.ret = 0";
            AtomicInteger count=new AtomicInteger();
            VrSession check=new VrSession((path,data,token)->{
                count.incrementAndGet();
                if(path.equals("/"))return "Archer VR600";
                assert path.equals("/cgi/getGDPRParm");
                return params;
            });
            check.prepare();
            assert "ready".equals(check.stage) && count.get()==2;
            for(String bad:new String[]{"", "<html>",params.replace("0"+"0"+n,"ABC"),params+";var seq=701;",
                    params.replace("ret = 0","ret = 1"),params.replace("seq=700","seq=xyz"),params.replace("010001","abc")}){
                VrSession error=new VrSession((path,data,token)->path.equals("/")?"Archer VR600":bad);
                try{error.prepare();throw new AssertionError();}catch(IOException expected){}
                assert error.stage.startsWith("P");
                try{error.verify("test-only");throw new AssertionError();}catch(IOException expected){}
            }
        }
    }
}
