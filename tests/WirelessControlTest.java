package com.muhammedshamaa.smartrouter.demo;

import java.io.IOException;
import java.net.URI;
import java.util.Map;

public class WirelessControlTest implements GatewayReport.Link {
    String ssid="Home", shown="1";
    boolean lost,readonly;
    int writes,reboots;
    WirelessControl open()throws IOException{
        return new WirelessControl("192.168.1.1",this,URI.create("http://192.168.1.1:49000/root"));
    }
    String service(String name,String endpoint){
        return "<service><serviceType>urn:dslforum-org:service:"+name+":1</serviceType><controlURL>"+endpoint+"</controlURL><SCPDURL>/spec</SCPDURL></service>";
    }
    public String read(URI uri,String action,String request)throws IOException{
        assert uri.getHost().equals("192.168.1.1");
        if(uri.getPath().equals("/root"))return "<root><device><deviceType>urn:dslforum-org:device:InternetGatewayDevice:1</deviceType><UDN>test</UDN><serviceList>"+
            service("WLANConfiguration","http://192.168.1.2/w")+service("WLANConfiguration","/w")+service("Hosts","/h")+service("DeviceConfig","/cfg")+"</serviceList></device></root>";
        if(uri.getPath().equals("/spec")){
            String actions="";
            for(String name:"Reboot GetSSID SetSSID GetBeaconAdvertisement SetBeaconAdvertisement GetGenericHostEntry GetHostNumberOfEntries".split(" "))
                if(!readonly||!name.startsWith("Set"))actions+="<action><name>"+name+"</name></action>";
            return "<scpd><actionList>"+actions+"</actionList></scpd>";
        }
        String[] parts=action.split("#");
        String out="";
        switch(parts[1]){
            case "Reboot":assert uri.getPath().equals("/cfg");reboots++;break;
            case "GetSSID":out="<NewSSID>"+ssid+"</NewSSID>";break;
            case "GetBeaconAdvertisement":out="<NewBeaconAdvertisementEnabled>"+shown+"</NewBeaconAdvertisementEnabled>";break;
            case "SetSSID":
                writes++;
                assert request.contains("<NewSSID>بيت &amp; &lt;A&gt;</NewSSID>");
                ssid="بيت &amp; &lt;A&gt;";break;
            case "SetBeaconAdvertisement":
                writes++;
                if(lost)throw new IOException();
                shown=request.contains("<NewBeaconAdvertisementEnabled>0</NewBeaconAdvertisementEnabled>")?"0":"1";break;
            case "GetHostNumberOfEntries":out="<NewHostNumberOfEntries>2</NewHostNumberOfEntries>";break;
            case "GetGenericHostEntry":
                out="<NewHostName>Tablet</NewHostName><NewMACAddress>private</NewMACAddress><NewActive>"+
                    request.contains("<NewHostIndex>0</NewHostIndex>")+"</NewActive><NewInterfaceType>WLAN</NewInterfaceType>";break;
            default:throw new AssertionError();
        }
        return "<s:Envelope xmlns:s='http://schemas.xmlsoap.org/soap/envelope/'><s:Body><u:"+parts[1]+"Response xmlns:u='"+parts[0]+"'>"+out+"</u:"+parts[1]+"Response></s:Body></s:Envelope>";
    }
    public static void main(String[] args)throws Exception{
        WirelessControlTest fake=new WirelessControlTest();
        WirelessControl w=fake.open();
        assert w.size()==1;
        assert w.advertised().keySet().equals(java.util.Set.of("restart","clients","wifi","rename","visibility"));
        assert fake.reboots==0 && fake.writes==0;
        assert w.restart().equals("accepted") && w.restart().equals("unsupported") && fake.reboots==1;
        WirelessControl.Radio radio=w.read(0);
        for(String invalid:new String[]{"","Home"," x","a\nb","\u202e","ب".repeat(17)})
            assert w.apply(radio,"ssid",invalid).equals("invalid");
        assert fake.writes==0;
        assert w.apply(radio,"ssid","بيت & <A>").equals("verified");
        assert w.apply(radio,"visible","0").equals("stale");
        assert w.apply(w.read(0),"visible","0").equals("verified");
        assert w.apply(w.read(0),"visible","1").equals("verified");
        fake.lost=true;
        assert w.apply(w.read(0),"visible","0").equals("unconfirmed");
        fake.readonly=true;
        assert !fake.open().read(0).rename;
        assert !fake.open().advertised().containsKey("rename") && !fake.open().advertised().containsKey("visibility");
        assert fake.open().apply(w.read(0),"visible","0").equals("stale");
        assert fake.writes==4;
        Map<String,String> clients=w.clients();
        assert clients.get("count").equals("1") && clients.get("client0").equals("Tablet") && !clients.toString().contains("private");
    }
}
