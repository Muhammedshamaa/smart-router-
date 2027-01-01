package com.muhammedshamaa.smartrouter.demo;

import java.io.IOException;
import java.net.URI;
import java.util.*;
import org.w3c.dom.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static com.muhammedshamaa.smartrouter.demo.GatewayReport.*;

/** Only interfaces declared by the current gateway. No URLs or SOAP actions from JS. */
final class WirelessControl {
    private static final String SOAP="http://schemas.xmlsoap.org/soap/envelope/";
    private static final String PREFIX="urn:dslforum-org:service:";
    private final Link link;
    private final List<Service> radios=new ArrayList<>();
    private Service hosts,config;
    private final String identity;

    private static final class Service {
        final URI path;
        final String type;
        final Set<String> actions;
        Service(URI p,String t,Set<String> a){path=p;type=t;actions=a;}
    }
    static final class Radio {
        final int index;
        final String ssid,visible,identity;
        final boolean rename,broadcast;
        final URI path;
        Radio(int i,String name,String shown,String device,Service service){
            index=i;ssid=name;visible=shown;identity=device;path=service.path;
            rename=service.actions.contains("SetSSID");
            broadcast=!shown.isEmpty() && service.actions.contains("SetBeaconAdvertisement");
        }
        boolean accepts(String field,String value){
            if("ssid".equals(field))return rename && validName(value) && !ssid.equals(value);
            return "visible".equals(field) && broadcast && ("0".equals(value)||"1".equals(value)) && !visible.equals(value);
        }
    }
    static boolean validName(String name){
        return name!=null && !name.isEmpty() && name.equals(name.trim()) && name.getBytes(UTF_8).length<=32 &&
            !name.matches("(?s).*[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\uFFFE\\uFFFF].*");
    }
    WirelessControl(String host,Link transport,URI location)throws IOException{
        link=transport;
        GatewayReport scope=new GatewayReport(host,link,Protocol.TR064);
        Element root=xml(link.read(scope.local(location),null,null));
        if(!"root".equals(root.getLocalName()))throw new IOException();
        Element device=first(root,"device");
        if(!Protocol.TR064.target().equals(child(device,"deviceType")))throw new IOException();
        identity=child(device,"UDN")+"|"+child(device,"modelName")+"|"+child(device,"modelNumber");
        URI base=location;
        String hint=child(root,"URLBase");
        if(!hint.isEmpty())try{base=scope.local(URI.create(hint.endsWith("/")?hint:hint+"/"));}catch(IllegalArgumentException e){throw new IOException();}
        NodeList items=device.getElementsByTagNameNS("*","service");
        Set<URI> seen=new HashSet<>();
        for(int i=0;i<Math.min(items.getLength(),64);i++){
            Element item=(Element)items.item(i);
            String type=child(item,"serviceType");
            boolean wlan=type.equals(PREFIX+"WLANConfiguration:1");
            boolean deviceConfig=type.equals(PREFIX+"DeviceConfig:1");
            if(deviceConfig?config!=null:wlan?radios.size()>=4:(!type.equals(PREFIX+"Hosts:1")||hosts!=null))continue;
            String path=child(item,"controlURL"), descriptor=child(item,"SCPDURL");
            if(path.isEmpty()||descriptor.isEmpty())continue;
            try{
                URI target=scope.local(base.resolve(path)), spec=scope.local(base.resolve(descriptor));
                if(!seen.add(target))continue;
                Element scpd=xml(link.read(spec,null,null));
                if(!"scpd".equals(scpd.getLocalName()))continue;
                Set<String> actions=new HashSet<>();
                NodeList list=scpd.getElementsByTagNameNS("*","action");
                for(int k=0;k<Math.min(256,list.getLength());k++)actions.add(child((Element)list.item(k),"name"));
                Service service=new Service(target,type,actions);
                if(deviceConfig)config=service;else if(wlan)radios.add(service);else hosts=service;
            }catch(Restricted denied){throw denied;}
            catch(IOException|IllegalArgumentException ignored){ /* Skip malformed or unavailable service. */ }
        }
    }

    private Element call(Service service,String action,String arg,String value)throws IOException{
        if(!service.actions.contains(action))throw new IOException();
        String args=arg==null?"":"<New"+arg+">"+value.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")+"</New"+arg+">";
        String body="<s:Envelope xmlns:s=\""+SOAP+"\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:"+
            action+" xmlns:u=\""+service.type+"\">"+args+"</u:"+action+"></s:Body></s:Envelope>";
        Element env=xml(link.read(service.path,service.type+"#"+action,body));
        Element container=first(env,"Body");
        if(!SOAP.equals(env.getNamespaceURI())||!"Envelope".equals(env.getLocalName())||
           container.getParentNode()!=env||!SOAP.equals(container.getNamespaceURI())||
           container.getElementsByTagNameNS("*","Fault").getLength()!=0)throw new IOException();
        Element reply=first(container,action+"Response");
        if(reply.getParentNode()!=container||!service.type.equals(reply.getNamespaceURI()))throw new IOException();
        return reply;
    }
    private static String flag(String s){
        if("1".equals(s)||"true".equalsIgnoreCase(s))return "1";
        if("0".equals(s)||"false".equalsIgnoreCase(s))return "0";
        return "";
    }
    // Inspect service descriptions only. Advertising a setter does not grant access.
    Map<String,String> advertised(){
        Map<String,String> capabilities=new LinkedHashMap<>();
        if(config!=null&&config.actions.contains("Reboot"))capabilities.put("restart","yes");
        if(hosts!=null&&hosts.actions.containsAll(Arrays.asList("GetHostNumberOfEntries","GetGenericHostEntry")))
            capabilities.put("clients","yes");
        for(Service service:radios){
            Set<String> a=service.actions;
            if(!a.contains("GetSSID"))continue;
            capabilities.put("wifi","yes");
            if(a.contains("SetSSID"))capabilities.put("rename","yes");
            if(a.contains("GetBeaconAdvertisement")&&a.contains("SetBeaconAdvertisement"))
                capabilities.put("visibility","yes");
        }
        return capabilities;
    }
    String restart(){
        if(config==null||!config.actions.contains("Reboot"))return "unsupported";
        Service current=config;
        config=null;
        try{call(current,"Reboot",null,null);return "accepted";}
        catch(Restricted denied){return "restricted";}
        catch(IOException lost){return "unconfirmed";}
    }
    int size(){return radios.size();}
    Radio read(int index)throws IOException{
        if(index<0||index>=size())throw new IOException();
        Service service=radios.get(index);
        Element reply=call(service,"GetSSID",null,null);
        Element field=first(reply,"NewSSID");
        String name=field.getTextContent();
        if(field.getParentNode()!=reply||!validName(name)||!name.equals(child(reply,"NewSSID")))throw new IOException();
        String shown="";
        if(service.actions.contains("GetBeaconAdvertisement")){
            try{shown=flag(child(call(service,"GetBeaconAdvertisement",null,null),"NewBeaconAdvertisementEnabled"));}
            catch(Restricted denied){throw denied;}
            catch(IOException ignored){ /* The SSID may still be readable. */ }
        }
        return new Radio(index,name,shown,identity,service);
    }
    String apply(Radio approved,String field,String value){
        if(!approved.accepts(field,value))return "invalid";
        boolean sent=false;
        try{
            Radio now=read(approved.index);
            if(!now.path.equals(approved.path)||!now.identity.equals(approved.identity)||
               !now.ssid.equals(approved.ssid)||!now.visible.equals(approved.visible)||!now.accepts(field,value))return "stale";
            Service service=radios.get(approved.index);
            boolean rename="ssid".equals(field);
            sent=true;
            call(service,rename?"SetSSID":"SetBeaconAdvertisement",rename?"SSID":"BeaconAdvertisementEnabled",value);
            Radio after=read(approved.index);
            return value.equals(rename?after.ssid:after.visible)?"verified":"unconfirmed";
        }catch(Restricted denied){return sent?"unconfirmed":"restricted";}
        catch(IOException failure){return sent?"unconfirmed":"unavailable";}
    }

    // Only active entries. Never return addresses or persist identifiers.
    Map<String,String> clients()throws IOException{
        if(hosts==null||!hosts.actions.containsAll(Arrays.asList("GetHostNumberOfEntries","GetGenericHostEntry")))throw new IOException();
        String count=child(call(hosts,"GetHostNumberOfEntries",null,null),"NewHostNumberOfEntries");
        if(!count.matches("[0-9]{1,5}"))throw new IOException();
        int n=Integer.parseInt(count),active=0;
        boolean partial=n>32;
        Map<String,String> result=new LinkedHashMap<>();
        for(int i=0;i<Math.min(n,32);i++){
            try{
                Element entry=call(hosts,"GetGenericHostEntry","HostIndex",String.valueOf(i));
                String online=flag(child(entry,"NewActive"));
                if(online.isEmpty()){partial=true;continue;}
                if(!"1".equals(online))continue;
                String name=child(entry,"NewHostName").replaceAll("[\\p{Cc}\\p{Cf}]","");
                result.put("client"+active,name.length()>64?"":name);
                String kind=child(entry,"NewInterfaceType");
                if(kind.matches("Ethernet|802\\.11|WiFi|WLAN|USB"))result.put("kind"+active,kind);
                active++;
            }catch(Restricted denied){throw denied;}
            catch(IOException failure){partial=true;break;}
        }
        result.put("count",String.valueOf(active));
        result.put("partial",Boolean.toString(partial));
        return result;
    }
}
