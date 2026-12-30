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
 * Wire compatibility reference: tplinkrouterc6u TPLinkVRClient (vr.py and mr.py).
 * Legacy router framing only. HTTP cannot establish the identity of the peer. */
final class VrSession {
    interface Transport {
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

    private void prepare() throws Exception {
        String home=http.request("/",null,null);
        if (!home.matches("(?is).*\\bArcher\\s+VR600\\b.*")) throw new IOException();
        stage="protocol";
        String params=http.request("/cgi/getGDPRParm","",null);
        if (!"0".equals(code(params))) throw new IOException();
        String n=capture(params,"\\bnn\\s*=\\s*\"([a-fA-F0-9]{128})\"");
        String e=capture(params,"\\bee\\s*=\\s*\"(0*10001)\"");
        sequence=Long.parseLong(capture(params,"\\bseq\\s*=\\s*\"([0-9]{1,12})\""));
        publicKey=KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(new BigInteger(n,16),new BigInteger(e,16)));
        key=digits();
        iv=digits();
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
        StringBuilder body=new StringBuilder("sign=");
        for(int offset=0;offset<header.length;offset+=64)
            body.append(hex(rsa.doFinal(Arrays.copyOfRange(header,offset,offset+64))));
        body.append("\r\ndata=").append(data).append("\r\n");
        String reply=http.request("/cgi_gdpr",body.toString(),token);
        aes.init(Cipher.DECRYPT_MODE,secret,vector);
        return new String(aes.doFinal(Base64.getDecoder().decode(reply.replaceAll("\\s",""))),UTF_8);
    }

    private static final String STACK="#0,0,0,0,0,0#0,0,0,0,0,0]0,";
    String verify(String password) throws Exception {
        if(password==null || password.isEmpty() || password.length()>128 || key!=null)throw new IOException();
        prepare();
        digest=hex(MessageDigest.getInstance("MD5").digest(("admin"+password).getBytes(UTF_8)));
        stage="login";
        String encoded=Base64.getEncoder().encodeToString(password.getBytes(UTF_8));
        String reply=exchange("8\r\n[/cgi/login"+STACK+"2\r\nUserName=admin\r\nPasswd="+encoded+"\r\n",true);
        String result=code(reply);
        if(!result.equals("0")){
            if(result.equals("71233"))stage="rejected";
            throw new IOException();
        }
        try {
            stage="session";
            token=capture(http.request("/",null,null),"\\bvar\\s+token\\s*=\\s*\"([a-zA-Z0-9_-]{8,128})\"");
            stage="firmware";
            return firmware(exchange("1\r\n[IGD_DEV_INFO"+STACK+"3\r\nhardwareVersion\r\nmodelName\r\nsoftwareVersion\r\n",false));
        } finally {
            try {
                String end=exchange("8\r\n[/cgi/logout"+STACK+"0\r\n\r\n",false);
                logoutConfirmed=end.replace("\r","").trim().endsWith("[error]0");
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
