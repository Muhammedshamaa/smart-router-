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
        assert VrSession.online("[1,0,0,0,0,0]0\nhostName=Phone\nactive=1\n[2,0,0,0,0,0]0\nactive=0\n[error]0").equals(java.util.List.of("Phone"));
        assert VrSession.syncRates("downstreamCurrRate=40959\r\nupstreamCurrRate=10239\r\n[error]0").size()==2;
        assert VrSession.syncRates("downstreamCurrRate=40959\n[error]1").isEmpty();
        String slots="[1,0,0,0,0,0]0\nstatus=Disabled\ndownstreamCurrRate=0\n"+
            "[2,0,0,0,0,0]0\nstatus=Down\nupstreamMaxRate=777\n"+
            "[3,0,0,0,0,0]0\nstatus=Up\ndownstreamCurrRate=40959\ndownstreamNoiseMargin=104\nupstreamNoiseMargin=-3\n"+
            "upstreamAttenuation=23\ndownstreamAttenuation=65535\npassword=secret\n[error]0";
        var line=VrSession.dslLine(slots);
        assert "40959".equals(line.get("downstreamCurrRate")) && "10.4".equals(line.get("downstreamNoiseMargin"));
        assert "-0.3".equals(line.get("upstreamNoiseMargin")) && "2.3".equals(line.get("upstreamAttenuation"));
        assert line.size()==5 && !line.containsValue("secret");
        assert VrSession.dslLine(slots.replace("[error]0","[error]1")).isEmpty();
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
        for(String outcome:new String[]{"login","rejected","declined","loginReply","session"}){
            calls.set(0);
            VrSession stop=new VrSession(new VrSession.Transport(){
                public String request(String path,String data,String token)throws IOException {
                    switch(calls.incrementAndGet()){
                        case 1:assert path.equals("/") && data==null;return "Archer VR600";
                        case 2:
                            assert path.equals("/cgi/getParm") && data.isEmpty() && token==null;
                            return "var nn=\""+modulus+"\"; var ee=\"010001\"; var seq=\"700\"; $.ret=0;";
                        case 4:assert outcome.equals("session") && path.equals("/") && data==null;return "<html>";
                        case 5:assert path.equals("/cgi_gdpr");throw new IOException();
                        default:throw new AssertionError("Unexpected retry or operation");
                    }
                }
                public String login(String data,String signature)throws IOException {
                    assert calls.incrementAndGet()==3;
                    assert signature.matches("[a-f0-9]{256}");
                    assert data.length()>0 && !data.contains("test-only");
                    switch(outcome){
                        case "login":throw new IOException();
                        case "rejected":return "$.ret=71233;";
                        case "declined":return "$.ret=71234;";
                        case "session":return "$.ret=0;";
                        default:return "<html>";
                    }
                }
            });
            stop.prepare();
            assert calls.get()==2;
            for(int i=0;i<2;i++){
                try{stop.verify("test-only");throw new AssertionError();}catch(IOException expected){}
            }
            assert calls.get()==(outcome.equals("session")?5:3) && stop.stage.equals(outcome);
        }
        for(int bits:new int[]{512,1024,2048}){
            gen.initialize(bits);
            String n=((RSAPublicKey)gen.generateKeyPair().getPublic()).getModulus().toString(16);
            String params="var nn = '00"+n+"';\nvar ee='010001';\r\nvar seq=700; $.ret = 0";
            AtomicInteger count=new AtomicInteger();
            VrSession check=new VrSession((path,data,token)->{
                count.incrementAndGet();
                if(path.equals("/"))return "Archer VR600";
                assert path.equals("/cgi/getParm");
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
