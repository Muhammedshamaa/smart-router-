package com.muhammedshamaa.smartrouter.demo;

import java.net.URI;
import java.io.IOException;
import java.util.*;
public class GatewayReportTest {
    public static void main(String[] args)throws Exception{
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
                    case "GetInfo":data="<NewDownstreamCurrRate>40959</NewDownstreamCurrRate>";break;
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
            assert "40959".equals(out.get("DownstreamCurrRate")) && called.size()==4;
            for(String bad:new String[]{"http://other/","http://192.168.1.2/","http://me@192.168.1.1/","file:///data/","http://192.168.1.1:0/"}){
                try{report.local(URI.create(bad));throw new AssertionError();}catch(IOException expected){}
            }
            for(String bad:new String[]{"<!DOCTYPE root><root/>","<html/>","<root/>"}){
                try{new GatewayReport(host,(a,b,c)->bad).read(URI.create(location));throw new AssertionError();}catch(IOException expected){}
            }
        }
    }
}
