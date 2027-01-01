package com.muhammedshamaa.smartrouter.demo;

import java.io.IOException;
import java.math.BigInteger;
import java.security.*;
import java.security.spec.RSAPublicKeySpec;
import java.util.*;
import java.util.regex.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** One VR600 owner login and identity read. No general command or web scripting interface.
 * Wire compatibility reference: tplinkrouterc6u TPLinkMRClientBase (getParm, mr.py).
 * Legacy router framing only. HTTP cannot establish the identity of the peer. */
final class VrSession {
    interface Transport {
        default String login(String ciphertext, String signature) throws IOException { throw new IOException(); }
        String request(String path, String body, String token) throws IOException;
    }
    private final Transport http;
    private final SecureRandom random = new SecureRandom();
    private String key, iv, digest, token;
    private PublicKey publicKey;
    private long sequence;
    String stage = "identity";
    boolean logoutConfirmed;

    VrSession(Transport http) { this.http = http; }

    static String capture(String body, String pattern) throws IOException {
        Matcher m = Pattern.compile(pattern).matcher(body);
        if (!m.find()) throw new IOException();
        return m.group(1);
    }

    private String digits() {
        StringBuilder text = new StringBuilder();
        for (int i=0;i<16;i++) text.append(random.nextInt(10));
        return text.toString();
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(Character.forDigit((b>>4)&15,16)).append(Character.forDigit(b&15,16));
        return out.toString();
    }

    private int blockBytes;

    // Accept firmware differences in JS assignment formatting without evaluating scripts.
    private static String parameter(String params,String name,String format) throws IOException {
        Matcher m=Pattern.compile("(?:^|[;\\r\\n])\\s*(?:var\\s+)?"+name+
            "\\s*=\\s*([\"']?)("+format+")\\1[ \\t]*(?=;|\\r|\\n|$)").matcher(params);
        if(!m.find())throw new IOException();
        String value=m.group(2);
        if(m.find())throw new IOException();
        return value;
    }

    void prepare() throws Exception {
        if(publicKey!=null || !"identity".equals(stage))throw new IOException();
        String home=http.request("/",null,null);
        if (!Pattern.compile("\\bArcher\\s+VR600\\b",Pattern.CASE_INSENSITIVE).matcher(home).find()) throw new IOException();
        stage="P01";
        String params=http.request("/cgi/getParm","",null);
        stage="P02";
        if(params.isEmpty() || params.trim().startsWith("<") || params.length()>16384)throw new IOException();
        stage="P03";
        if(!"0".equals(parameter(params,"\\$\\.ret","[0-9]{1,8}"))){
            stage="P04";
            throw new IOException();
        }
        stage="P05";
        String n=parameter(params,"nn","[a-fA-F0-9]{1,514}");
        if(n.startsWith("00"))n=n.substring(2);
        stage="P06";
        if(n.length()!=128 && n.length()!=256 && n.length()!=512)throw new IOException();
        blockBytes=n.length()/2;
        BigInteger modulus=new BigInteger(n,16);
        if(modulus.bitLength()!=blockBytes*8 || !modulus.testBit(0))throw new IOException();
        stage="P07";
        String e=parameter(params,"ee","0{0,3}10001");
        stage="P08";
        sequence=Long.parseLong(parameter(params,"seq","[0-9]{1,12}"));
        stage="P09";
        publicKey=KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus,new BigInteger(e,16)));
        Cipher.getInstance("RSA/ECB/NoPadding").init(Cipher.ENCRYPT_MODE,publicKey);
        key=digits();
        iv=digits();
        stage="ready";
    }
    private static String code(String text) throws IOException {
        return capture(text,"\\$\\.ret\\s*=\\s*(\\d{1,8})\\s*;");
    }

    private String exchange(String action,boolean login) throws Exception {
        Cipher aes=Cipher.getInstance("AES/CBC/PKCS5Padding");
        SecretKeySpec secret=new SecretKeySpec(key.getBytes(UTF_8),"AES");
        IvParameterSpec vector=new IvParameterSpec(iv.getBytes(UTF_8));
        aes.init(Cipher.ENCRYPT_MODE,secret,vector);
        String data=Base64.getEncoder().encodeToString(aes.doFinal(action.getBytes(UTF_8)));
        String prefix=login?"key="+key+"&iv="+iv+"&":"";
        byte[] header=(prefix+"h="+digest+"&s="+(sequence+data.length())).getBytes(UTF_8);
        Cipher rsa=Cipher.getInstance("RSA/ECB/NoPadding");
        rsa.init(Cipher.ENCRYPT_MODE,publicKey);
        StringBuilder signature=new StringBuilder();
        for(int offset=0;offset<header.length;offset+=blockBytes)
            signature.append(hex(rsa.doFinal(Arrays.copyOfRange(header,offset,offset+blockBytes))));
        if(login)return http.login(data,signature.toString());
        String reply=http.request("/cgi_gdpr","sign="+signature+"\r\ndata="+data+"\r\n",token);
        aes.init(Cipher.DECRYPT_MODE,secret,vector);
        return new String(aes.doFinal(Base64.getDecoder().decode(reply.replaceAll("\\s",""))),UTF_8);
    }

    private static final String STACK="#0,0,0,0,0,0#0,0,0,0,0,0]0,";
    final Map<String,String> rates=new LinkedHashMap<>();
    List<String> clients;
    static Map<String,String> syncRates(String data){
        Map<String,String> fields=new LinkedHashMap<>();
        String body=data.replace("\r","").trim();
        if(!body.endsWith("[error]0"))return fields;
        Matcher m=Pattern.compile("(?m)^((?:downstream|upstream)(?:Curr|Max)Rate)=([0-9]{1,9})$").matcher(body);
        while(m.find())fields.put(m.group(1),m.group(2));
        return fields;
    }
    // Select one complete interface. Do not mix rates and margins from different slots.
    static Map<String,String> dslLine(String data){
        String body=data.replace("\r","").trim();
        Map<String,String> best=new LinkedHashMap<>();
        if(body.length()>131072||!body.endsWith("\n[error]0")||body.indexOf("[error]")!=body.length()-8)return best;
        int rank=0;
        for(String slot:body.split("(?m)^\\[")){
            if(!slot.matches("(?s)[0-9,]+\\][0-9]+\\n.*"))continue;
            Map<String,String> row=new LinkedHashMap<>();
            boolean duplicate=false;
            for(String field:slot.split("\n")){
                int sep=field.indexOf('=');
                if(sep<=0)continue;
                String k=field.substring(0,sep),v=field.substring(sep+1);
                if(k.matches("(upstream|downstream)(NoiseMargin|Attenuation)")){
                    if(!v.matches("-?[0-9]{1,4}"))continue;
                    int n=Integer.parseInt(v);
                    if(n<(k.endsWith("Attenuation")?0:-640)||n>1270)continue;
                    v=String.valueOf(n/10.0);
                }else if(k.matches("(upstream|downstream)(Curr|Max)Rate")){
                    if(!v.matches("[0-9]{1,9}"))continue;
                }else if(k.equals("status")){
                    if(!v.matches("Up|Connected|Showtime|Initializing|EstablishingLink|NoSignal|Down|Disabled"))continue;
                }else if(k.equals("modulationType")){
                    if(!v.matches("[a-zA-Z0-9.+_ -]{1,24}"))continue;
                }else continue;
                if(row.put(k,v)!=null)duplicate=true;
            }
            String status=row.get("status");
            if(duplicate||status==null||status.equals("Disabled"))continue;
            int score=status.matches("Up|Connected|Showtime")?2:1;
            if(score>rank){rank=score;best=row;}
        }
        return best;
    }
    static List<String> online(String data)throws IOException{
        String body=data.replace("\r","").trim();
        if(!body.endsWith("[error]0"))throw new IOException();
        List<String> names=new ArrayList<>();
        for(String record:body.split("(?m)^\\[")){
            if(record.startsWith("error]")||record.isEmpty())continue;
            if(!record.matches("(?s)[0-9,]+\\][0-9]+\\n.*"))throw new IOException();
            String active=capture(record,"(?m)^active=([01])$");
            if("1".equals(active)){
                Matcher m=Pattern.compile("(?m)^hostName=([^\\n]{0,128})$").matcher(record);
                String name=m.find()?m.group(1).replaceAll("[\\p{Cntrl}\\p{Cf}]","").trim():"";
                names.add(name.length()>64?name.substring(0,64):name);
            }
            if(names.size()>256)throw new IOException();
        }
        return names;
    }
    String verify(String password) throws Exception {
        if(password==null || password.isEmpty() || password.length()>128 || !"ready".equals(stage))throw new IOException();
        stage="login";
        digest=hex(MessageDigest.getInstance("MD5").digest(("admin"+password).getBytes(UTF_8)));
        String reply=exchange("admin\n"+password,true);
        stage="loginReply";
        String result=parameter(reply,"\\$\\.ret","[0-9]{1,8}");
        if(!result.equals("0")){
            if(result.equals("71233"))stage="rejected";
            else stage="declined";
            throw new IOException();
        }
        try {
            stage="session";
            token=capture(http.request("/",null,null),"\\bvar\\s+token\\s*=\\s*\"([a-zA-Z0-9_-]{8,128})\"");
            stage="firmware";
            String version=firmware(exchange("1\r\n[IGD_DEV_INFO"+STACK+"3\r\nhardwareVersion\r\nmodelName\r\nsoftwareVersion\r\n",false));
            // These read-only objects are optional even on a matching VR600.
            try {
                rates.putAll(dslLine(exchange("5\r\n[WAN_DSL_INTF_CFG"+STACK+"10\r\nstatus\r\nmodulationType\r\n"+
                    "downstreamCurrRate\r\nupstreamCurrRate\r\ndownstreamMaxRate\r\nupstreamMaxRate\r\n"+
                    "downstreamNoiseMargin\r\nupstreamNoiseMargin\r\ndownstreamAttenuation\r\nupstreamAttenuation\r\n",false)));
            } catch(Exception unavailable){rates.clear();}
            if(rates.isEmpty()){
                try {
                    rates.putAll(syncRates(exchange("1\r\n[WAN_DSL_INTF_CFG#1,0,0,0,0,0#0,0,0,0,0,0]0,4\r\n"+
                        "downstreamCurrRate\r\nupstreamCurrRate\r\ndownstreamMaxRate\r\nupstreamMaxRate\r\n",false)));
                } catch(Exception unavailable){rates.clear();}
            }
            try {
                clients=online(exchange("5\r\n[LAN_HOST_ENTRY"+STACK+"2\r\nhostName\r\nactive\r\n",false));
            } catch(Exception unavailable){clients=null;}
            return version;
        } finally {
            try {
                String end=exchange("8\r\n[/cgi/logout"+STACK+"0\r\n\r\n",false);
                logoutConfirmed=end.replace("\r","").trim().endsWith("[error]0") || "0".equals(code(end));
            } catch(Exception ignored) { /* Report cleanup uncertainty without logging transport content. */ }
            token=null; digest=null; key=null; iv=null; publicKey=null;
        }
    }

    static String firmware(String text) throws IOException {
        if(!text.replace("\r","").trim().endsWith("[error]0")
            || !Pattern.compile("(?im)^modelName=Archer\\s+VR600\\b").matcher(text).find()
            || !Pattern.compile("(?im)^hardwareVersion=[^\\r\\n]{0,60}\\bv3\\b").matcher(text).find())throw new IOException();
        return capture(text,"(?im)^softwareVersion=([0-9][0-9a-zA-Z. ()_-]{1,99})\\r?$").trim();
    }
}
