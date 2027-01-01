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
    enum Protocol {
        IGD("urn:schemas-upnp-org:"), TR064("urn:dslforum-org:");
        final String prefix;
        Protocol(String prefix){this.prefix=prefix;}
        String target(){return prefix+"device:InternetGatewayDevice:1";}
    }
    static final class Restricted extends IOException {}
    private final Protocol protocol;
    private boolean restricted;

    private final String host;
    private final Link link;
    GatewayReport(String host,Link link){this(host,link,Protocol.IGD);}
    GatewayReport(String host,Link link,Protocol protocol){
        this.host=host;this.link=link;this.protocol=protocol;
    }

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
    static Element xml(String value) throws IOException {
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
    static String child(Element el,String name){
        for(Node n=el.getFirstChild();n!=null;n=n.getNextSibling()){
            if(n instanceof Element && name.equals(n.getLocalName()) && n.getChildNodes().getLength()==1
                    && n.getFirstChild().getNodeType()==Node.TEXT_NODE)return n.getFirstChild().getNodeValue().trim();
        }
        return "";
    }
    static Element first(Element el,String name)throws IOException{
        NodeList found=el.getElementsByTagNameNS("*",name);
        if(found.getLength()==0)throw new IOException();
        return (Element)found.item(0);
    }
    private final Map<String,String> result=new LinkedHashMap<>();
    private void get(URI control,String type,String action,String... fields){
        if(restricted)return;
        try {
            String envelope="<?xml version=\"1.0\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" "+
                "s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:"+action+" xmlns:u=\""+type+"\"/></s:Body></s:Envelope>";
            Element soap=xml(link.read(control,type+"#"+action,envelope));
            if(!"Envelope".equals(soap.getLocalName()) ||
                !"http://schemas.xmlsoap.org/soap/envelope/".equals(soap.getNamespaceURI()))return;
            Element body=first(soap,"Body");
            if(!soap.getNamespaceURI().equals(body.getNamespaceURI()))return;
            Element reply=first(body,action+"Response");
            if(reply.getParentNode()!=body)return;
            if(!type.equals(reply.getNamespaceURI()))return;
            for(String field:fields){
                String value=child(reply,"New"+field);
                if(protocol==Protocol.TR064 && value.isEmpty())value=child(reply,field);
                if(field.endsWith("NoiseMargin")||field.endsWith("Attenuation")){
                    if(value.matches("-?[0-9]{1,4}")){
                        int n=Integer.parseInt(value);
                        if(n>=(field.endsWith("Attenuation")?0:-640)&&n<=1270)result.put(field,String.valueOf(n/10.0));
                    }
                }else if(field.equals("DHCPServerEnable")){
                    if(value.matches("1|true"))result.put(field,"Enabled");
                    if(value.matches("0|false"))result.put(field,"Disabled");
                }else if(field.matches("MinAddress|MaxAddress|SubnetMask")){
                    if(value.matches("([0-9]{1,3}[.]){3}[0-9]{1,3}")){
                        boolean valid=true;
                        for(String octet:value.split("[.]"))if(Integer.parseInt(octet)>255)valid=false;
                        if(valid)result.put(field,value);
                    }
                }else if(field.equals("HardwareVersion") || field.equals("SoftwareVersion")){
                    if(value.matches("[A-Za-z0-9 ._()+/-]{1,96}"))result.put(field,value);
                }else if(field.equals("HostNumberOfEntries") || field.startsWith("TotalAssociations")){
                    if(value.matches("[0-9]{1,5}") && Integer.parseInt(value)<=65535)result.put(field,value);
                }else if(field.equals("PhysicalLinkStatus") || field.equals("ConnectionStatus")){
                    if(value.matches("Up|Down|Initializing|Unavailable|Connected|Disconnected|Connecting|Disconnecting|PendingDisconnect|Authenticating"))
                        result.put(field,value);
                }else if(value.matches("[0-9]{1,15}"))result.put(field,value);
            }
        } catch(Restricted denied){
            restricted=true;
            result.put("restricted","yes");
        } catch(IOException missing){ /* Unsupported readings stay absent. */ }
    }
    Map<String,String> read(URI description)throws IOException{
        result.clear();
        restricted=false;
        Element root=xml(link.read(local(description),null,null));
        if(!"root".equals(root.getLocalName()))throw new IOException();
        Element device=first(root,"device");
        if(!child(device,"deviceType").matches(protocol.prefix+"device:InternetGatewayDevice:[12]"))throw new IOException();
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
        Set<URI> wireless=new HashSet<>();
        String kinds="WANCommonInterfaceConfig|WANIPConnection|WANPPPConnection|WANDSLInterfaceConfig";
        if(protocol==Protocol.TR064)kinds+="|DeviceInfo|Hosts|WLANConfiguration|LANHostConfigManagement";
        for(int i=0;i<Math.min(64,services.getLength());i++){
            Element svc=(Element)services.item(i);
            String type=child(svc,"serviceType"), path=child(svc,"controlURL");
            if(!type.matches(protocol.prefix+"service:("+kinds+"):[12]") || path.isEmpty())continue;
            URI target;
            try{target=local(base.resolve(path));}catch(Exception invalid){continue;}
            String kind=type.split(":")[3];
            if("WLANConfiguration".equals(kind)){
                if(wireless.size()>=4 || !wireless.add(target))continue;
                get(target,type,"GetTotalAssociations","TotalAssociations");
                String count=result.remove("TotalAssociations");
                if(count!=null)result.put("wifi"+wireless.size(),count);
                continue;
            }
            if(!used.add(kind))continue;
            switch(kind){
                case "LANHostConfigManagement":
                    get(target,type,"GetInfo","DHCPServerEnable","MinAddress","MaxAddress","SubnetMask");break;
                case "DeviceInfo":
                    get(target,type,"GetInfo","HardwareVersion","SoftwareVersion");break;
                case "Hosts":
                    get(target,type,"GetHostNumberOfEntries","HostNumberOfEntries");break;
                case "WANCommonInterfaceConfig":
                    get(target,type,"GetCommonLinkProperties","PhysicalLinkStatus","Layer1UpstreamMaxBitRate","Layer1DownstreamMaxBitRate");
                    get(target,type,"GetTotalBytesReceived","TotalBytesReceived");
                    get(target,type,"GetTotalBytesSent","TotalBytesSent");break;
                case "WANIPConnection":case "WANPPPConnection":
                    if(!"Connected".equals(result.get("ConnectionStatus")))get(target,type,"GetStatusInfo","ConnectionStatus","Uptime");
                    break;
                case "WANDSLInterfaceConfig":
                    get(target,type,"GetInfo","DownstreamCurrRate","UpstreamCurrRate","DownstreamMaxRate","UpstreamMaxRate",
                        "DownstreamNoiseMargin","UpstreamNoiseMargin","DownstreamAttenuation","UpstreamAttenuation");
            }
        }
        return result;
    }
}
