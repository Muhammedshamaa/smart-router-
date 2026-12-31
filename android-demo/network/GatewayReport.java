package com.muhammedshamaa.smartrouter.demo;

import java.io.*;
import java.net.URI;
import java.util.*;
import java.util.regex.*;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.*;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

/** A single household gateway's advertised IGD services. No arbitrary SOAP calls. */
final class GatewayReport {
    interface Link {
        String read(URI address,String action,String request) throws IOException;
    }
    private static final String ROOT="urn:schemas-upnp-org:service:";
    private final String host;
    private final Link link;
    GatewayReport(String host,Link link){this.host=host;this.link=link;}

    URI local(URI address) throws IOException {
        if(!"http".equals(address.getScheme()) || !host.equals(address.getHost()) ||
            address.getRawUserInfo()!=null || address.getRawFragment()!=null ||
            address.getPort()==0 || address.getPort()>65535 || address.toASCIIString().length()>1024 ||
            !address.getRawPath().startsWith("/") || address.getRawPath().startsWith("//") ||
            !address.getRawAuthority().equals(host+(address.getPort()<0?"":":"+address.getPort())))
            throw new IOException();
        return address;
    }
    URI location(String response)throws IOException {
        if(!response.startsWith("HTTP/1.1 200 "))throw new IOException();
        Matcher m=Pattern.compile("(?im)^location:[ \\t]*(http://[^\\s]+)[ \\t]*$").matcher(response);
        if(!m.find())throw new IOException();
        String value=m.group(1);
        if(m.find())throw new IOException();
        try{return local(URI.create(value));}catch(IllegalArgumentException bad){throw new IOException();}
    }
    private static Element xml(String value) throws IOException {
        if(value.length()>131072 || value.contains("<!") || value.indexOf(0)>=0)throw new IOException();
        try{
            DocumentBuilderFactory f=DocumentBuilderFactory.newInstance();
            f.setNamespaceAware(true);
            f.setExpandEntityReferences(false);
            DocumentBuilder b=f.newDocumentBuilder();
            b.setEntityResolver((pub,system)->{throw new SAXException();});
            b.setErrorHandler(new org.xml.sax.helpers.DefaultHandler());
            return b.parse(new InputSource(new StringReader(value))).getDocumentElement();
        }catch(Exception invalid){throw new IOException();}
    }
    private static String child(Element el,String name){
        for(Node n=el.getFirstChild();n!=null;n=n.getNextSibling()){
            if(n instanceof Element && name.equals(n.getLocalName()) && n.getChildNodes().getLength()==1
                    && n.getFirstChild().getNodeType()==Node.TEXT_NODE)return n.getFirstChild().getNodeValue().trim();
        }
        return "";
    }
    private static Element first(Element el,String name)throws IOException{
        NodeList found=el.getElementsByTagNameNS("*",name);
        if(found.getLength()==0)throw new IOException();
        return (Element)found.item(0);
    }
    private final Map<String,String> result=new LinkedHashMap<>();
    private void get(URI control,String type,String action,String... fields){
        try {
            String envelope="<?xml version=\"1.0\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" "+
                "s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:"+action+" xmlns:u=\""+type+"\"/></s:Body></s:Envelope>";
            Element reply=first(xml(link.read(control,type+"#"+action,envelope)),action+"Response");
            if(!type.equals(reply.getNamespaceURI()))return;
            for(String field:fields){
                String value=child(reply,"New"+field);
                if(field.equals("PhysicalLinkStatus") || field.equals("ConnectionStatus")){
                    if(value.matches("Up|Down|Initializing|Unavailable|Connected|Disconnected|Connecting|Disconnecting|PendingDisconnect|Authenticating"))
                        result.put(field,value);
                }else if(value.matches("[0-9]{1,15}"))result.put(field,value);
            }
        } catch(IOException missing){ /* Unsupported readings stay absent. */ }
    }
    Map<String,String> read(URI description)throws IOException{
        result.clear();
        Element root=xml(link.read(local(description),null,null));
        if(!"root".equals(root.getLocalName()))throw new IOException();
        Element device=first(root,"device");
        if(!child(device,"deviceType").matches("urn:schemas-upnp-org:device:InternetGatewayDevice:[12]"))throw new IOException();
        String model=child(device,"modelName");
        if(model.matches("[A-Za-z0-9 ._()+/-]{2,64}"))result.put("model",model);
        // Keep the advertised model number separate from firmware and serial.
        for(String field:new String[]{"manufacturer","modelNumber"}){
            String value=child(device,field);
            if(value.matches("[A-Za-z0-9 ._()+/-]{2,64}"))result.put(field,value);
        }
        URI base=description;
        String hint=child(root,"URLBase");
        if(!hint.isEmpty())try{base=local(URI.create(hint.endsWith("/")?hint:hint+"/"));}catch(Exception invalid){throw new IOException();}
        NodeList services=device.getElementsByTagNameNS("*","service");
        Set<String> used=new HashSet<>();
        for(int i=0;i<Math.min(64,services.getLength());i++){
            Element svc=(Element)services.item(i);
            String type=child(svc,"serviceType"), path=child(svc,"controlURL");
            if(!type.matches(ROOT+"(WANCommonInterfaceConfig|WANIPConnection|WANPPPConnection|WANDSLInterfaceConfig):[12]") || path.isEmpty())continue;
            URI target;
            try{target=local(base.resolve(path));}catch(Exception invalid){continue;}
            String kind=type.split(":")[3];
            if(!used.add(kind))continue;
            switch(kind){
                case "WANCommonInterfaceConfig":
                    get(target,type,"GetCommonLinkProperties","PhysicalLinkStatus","Layer1UpstreamMaxBitRate","Layer1DownstreamMaxBitRate");
                    get(target,type,"GetTotalBytesReceived","TotalBytesReceived");
                    get(target,type,"GetTotalBytesSent","TotalBytesSent");break;
                case "WANIPConnection":case "WANPPPConnection":
                    if(!"Connected".equals(result.get("ConnectionStatus")))get(target,type,"GetStatusInfo","ConnectionStatus","Uptime");
                    break;
                case "WANDSLInterfaceConfig":
                    get(target,type,"GetInfo","DownstreamCurrRate","UpstreamCurrRate","DownstreamMaxRate","UpstreamMaxRate");
            }
        }
        return result;
    }
}
