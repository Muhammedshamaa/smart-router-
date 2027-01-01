package com.muhammedshamaa.smartrouter.demo;

import java.net.URI;
import java.io.IOException;
import java.util.*;
public class GatewayReportTest {
    public static void main(String[] args)throws Exception{
        testLineReport();
        for(String model:new String[]{"H188A","DG8045","F670L","B535-232","Other"}){
            String host="192.168.1.1";
            String location="http://"+host+":49000/device.xml";
            List<String> called=new ArrayList<>();
            String prefix="urn:schemas-upnp-org:service:";
            String services="";
            for(String service:new String[]{"WANCommonInterfaceConfig","WANIPConnection","WANDSLInterfaceConfig","OtherService"})
                services+="<service><serviceType>"+prefix+service+":1</serviceType><controlURL>/control</controlURL></service>";
            String xml="<root xmlns=\"urn:schemas-upnp-org:device-1-0\"><device><deviceType>urn:schemas-upnp-org:device:InternetGatewayDevice:1</deviceType>"+
                "<modelName>"+model+"</modelName><manufacturer>Example</manufacturer><modelNumber>V2</modelNumber><serialNumber>excluded</serialNumber><serviceList>"+services+"</serviceList></device></root>";
            GatewayReport report=new GatewayReport(host,(uri,action,request)->{
                assert host.equals(uri.getHost());
                if(action==null)return xml;
                String[] pair=action.split("#");
                String data;
                switch(pair[1]){
                    case "GetCommonLinkProperties": data="<NewPhysicalLinkStatus>Up</NewPhysicalLinkStatus>";break;
                    case "GetTotalBytesReceived": data="<NewTotalBytesReceived>0</NewTotalBytesReceived>";break;
                    case "GetTotalBytesSent": throw new IOException();
                    case "GetStatusInfo":data="<NewConnectionStatus>Connected</NewConnectionStatus><NewUptime>120</NewUptime>";break;
                    case "GetInfo":data="<NewDownstreamCurrRate>40959</NewDownstreamCurrRate><NewDownstreamNoiseMargin>117</NewDownstreamNoiseMargin><NewUpstreamAttenuation>23</NewUpstreamAttenuation><NewDownstreamAttenuation>65535</NewDownstreamAttenuation>";break;
                    default:throw new AssertionError();
                }
                assert request.contains("<u:"+pair[1]+" ");
                called.add(pair[1]);
                return "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><u:"+pair[1]+"Response xmlns:u=\""+pair[0]+"\">"+data+"</u:"+pair[1]+"Response></s:Body></s:Envelope>";
            });
            Map<String,String> out=report.read(report.location("HTTP/1.1 200 OK\r\nLOCATION: "+location+"\r\n\r\n"));
            assert "Example".equals(out.get("manufacturer")) && "V2".equals(out.get("modelNumber"));
            assert model.equals(out.get("model")) && !out.containsValue("excluded");
            assert "0".equals(out.get("TotalBytesReceived")) && !out.containsKey("TotalBytesSent");
            assert "11.7".equals(out.get("DownstreamNoiseMargin")) && "2.3".equals(out.get("UpstreamAttenuation")) && !out.containsKey("DownstreamAttenuation");
            assert "40959".equals(out.get("DownstreamCurrRate")) && called.size()==4;
            for(String bad:new String[]{"http://other/","http://192.168.1.2/","http://me@192.168.1.1/","file:///data/","http://192.168.1.1:0/"}){
                try{report.local(URI.create(bad));throw new AssertionError();}catch(IOException expected){}
            }
            for(String bad:new String[]{"<!DOCTYPE root><root/>","<html/>","<root/>"}){
                try{new GatewayReport(host,(a,b,c)->bad).read(URI.create(location));throw new AssertionError();}catch(IOException expected){}
            }
        }
    }

    private static void testLineReport()throws Exception{
        String host="192.168.1.1";
        URI base=URI.create("http://"+host+"/device.xml");
        StringBuilder services=new StringBuilder();
        int n=0;
        for(String name:new String[]{"DeviceInfo","Hosts","WLANConfiguration","WLANConfiguration","DeviceConfig","LANHostConfigManagement"}){
            services.append("<service><serviceType>urn:dslforum-org:service:").append(name)
                .append(":1</serviceType><controlURL>/service").append(++n).append("</controlURL></service>");
        }
        String xml="<root><device><deviceType>urn:dslforum-org:device:InternetGatewayDevice:1</deviceType>"+
            "<modelName>DG8045</modelName><serviceList>"+services+"</serviceList></device></root>";
        List<String> calls=new ArrayList<>();
        GatewayReport.Link link=(url,action,request)->{
            if(action==null)return xml;
            String[] pair=action.split("#");
            calls.add(pair[1]);
            String values;
            switch(pair[1]){
                case "GetInfo":values=pair[0].contains("LANHostConfigManagement")?
                    "<NewDHCPServerEnable>1</NewDHCPServerEnable><NewMinAddress>192.168.1.2</NewMinAddress><NewMaxAddress>999.0.0.1</NewMaxAddress>":"<NewSoftwareVersion>1.0-build</NewSoftwareVersion><NewHardwareVersion>V2</NewHardwareVersion><NewSerialNumber>private</NewSerialNumber>";break;
                case "GetHostNumberOfEntries":values="<HostNumberOfEntries>9</HostNumberOfEntries>";break;
                case "GetTotalAssociations":values="<NewTotalAssociations>"+(url.getPath().endsWith("3")?"0":"4")+"</NewTotalAssociations>";break;
                default:throw new AssertionError(action);
            }
            return "<s:Envelope xmlns:s='http://schemas.xmlsoap.org/soap/envelope/'><s:Body><u:"+pair[1]+
                "Response xmlns:u='"+pair[0]+"'>"+values+"</u:"+pair[1]+"Response></s:Body></s:Envelope>";
        };
        GatewayReport.Protocol protocol=GatewayReport.Protocol.TR064;
        Map<String,String> out=new GatewayReport(host,link,protocol).read(base);
        assert "0".equals(out.get("wifi1")) && "4".equals(out.get("wifi2"));
        assert "9".equals(out.get("HostNumberOfEntries")) && "1.0-build".equals(out.get("SoftwareVersion"));
        assert "Enabled".equals(out.get("DHCPServerEnable")) && "192.168.1.2".equals(out.get("MinAddress")) && !out.containsKey("MaxAddress");
        assert calls.size()==5 && !out.containsValue("private");
        try{new GatewayReport(host,link).read(base);throw new AssertionError();}catch(IOException expected){}
        calls.clear();
        out=new GatewayReport(host,(url,action,request)->{
            if(action==null)return xml;
            calls.add(action);
            throw new GatewayReport.Restricted();
        },protocol).read(base);
        assert calls.size()==1 && "yes".equals(out.get("restricted"));
    }
}
