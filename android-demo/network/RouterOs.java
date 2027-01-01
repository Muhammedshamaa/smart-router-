package com.muhammedshamaa.smartrouter.demo;

import org.json.*;
import java.util.*;
import java.io.IOException;

/** A fixed repertoire of RouterOS 7 REST operations. No command strings from the web layer. */
final class RouterOs {
    interface Rest {String request(String method,String path,JSONObject body)throws Exception;}
    private final Rest rest;
    private final String phone,gateway;
    private static final String WIFI="interface/wifi", ACL=WIFI+"/access-list", QUEUE="queue/simple";
    private static final String TAG="SmartRouter9-";
    private boolean attempted;
    RouterOs(Rest r,String phone,String gateway){rest=r;this.phone=phone;this.gateway=gateway;}
    private JSONArray list(String path,String fields)throws Exception{
        JSONArray rows=new JSONArray(rest.request("GET",path+"?.proplist="+fields,null));
        if(rows.length()>512)throw new IOException();
        return rows;
    }
    private static String id(JSONObject r)throws Exception{
        String id=r.getString(".id");
        if(!id.matches("[*][0-9A-Fa-f]{1,12}"))throw new IOException();
        return id;
    }
    private static JSONObject find(JSONArray rows,String field,String value)throws Exception{
        JSONObject found=null;
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            if(value.equals(row.optString(field))){
                if(found!=null)throw new IOException();
                found=row;
            }
        }
        return found;
    }
    private void write(String method,String path,JSONObject data)throws Exception{
        if(attempted)throw new IOException();
        attempted=true;
        rest.request(method,path,data);
    }
    static boolean mac(String s){
        return s.matches("(?i)[0-9a-f][02468ace](:[0-9a-f]{2}){5}")&&!s.equals("00:00:00:00:00:00");
    }
    static boolean key(String s){return s.matches("[ -~]{8,63}")&&s.trim().length()==s.length();}
    static boolean rate(String s){return s.matches("[1-9][0-9]{0,5}");}
    private JSONArray leases()throws Exception{
        return list("ip/dhcp-server/lease","status,active-address,active-mac-address,address,mac-address,dynamic,disabled");
    }
    private String inventory()throws Exception{
        StringBuilder s=new StringBuilder();
        JSONArray rows=leases();
        for(int i=0;i<rows.length();i++){
            JSONObject r=rows.getJSONObject(i);
            String ip=r.optString("active-address"),m=r.optString("active-mac-address");
            if("bound".equals(r.optString("status"))&&ip.matches("[0-9.]{7,15}")&&mac(m)&&!ip.equals(phone))
                s.append(ip).append("  ").append(m).append("false".equals(r.optString("dynamic"))?"  • static":"").append("\n");
        }
        return s.toString();
    }
    String run(String mode,String target,String a,String b)throws Exception{
        try{
            JSONObject system=new JSONObject(rest.request("GET","system/resource?.proplist=version,platform",null));
            if(!system.optString("version").startsWith("7.")||!"MikroTik".equalsIgnoreCase(system.optString("platform")))return "unsupported";
            if(mode.equals("list"))return "list:"+inventory();
            if(mode.equals("reboot")){
                write("POST","system/reboot",new JSONObject());
                return "accepted";
            }
            if(mode.equals("key")){
                if(!key(a)||!a.equals(b)||!target.matches("[A-Za-z0-9_-]{1,32}"))return "invalid";
                JSONObject radio=find(list(WIFI,".id,name,security.authentication-types,disabled"),"name",target);
                if(radio==null||!"false".equals(radio.optString("disabled"))||
                   !radio.optString("security.authentication-types").matches("(wpa[23]-psk)(,wpa[23]-psk)?"))return "unsupported";
                write("PATCH",WIFI+"/"+id(radio),new JSONObject().put("security.passphrase",a));
                return "accepted";
            }
            String m=target.toUpperCase(Locale.ROOT);
            if(!mac(m))return "invalid";
            String tag=TAG+m.replace(":","");
            boolean acl=mode.equals("block")||mode.equals("unblock");
            if(!acl&&!mode.equals("limit")&&!mode.equals("unlimit"))return "invalid";
            String path=acl?ACL:QUEUE;
            String fields=acl?".id,comment,mac-address,action,disabled":".id,comment,name,target,max-limit,disabled";
            JSONArray rules=list(path,fields);
            JSONObject old=find(rules,"comment",tag);
            if(mode.equals("unblock")||mode.equals("unlimit")){
                if(old==null||!(acl?m.equals(old.optString("mac-address"))&&"reject".equals(old.optString("action")):
                    tag.equals(old.optString("name"))))return "missing";
                write("DELETE",path+"/"+id(old),null);
                return find(list(path,fields),"comment",tag)==null?"verified":"unconfirmed";
            }
            if(old!=null)return "exists";
            JSONArray clients=leases();
            JSONObject client=find(clients,"active-mac-address",m);
            if(client==null||!"bound".equals(client.optString("status")))return "missing";
            String ip=client.optString("active-address");
            if(ip.equals(phone)||ip.equals(gateway)||!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))return "invalid";
            JSONObject data=new JSONObject().put("comment",tag);
            if(acl){
                // App-only reject lists prevent accidentally overriding a household allow policy.
                for(int i=0;i<rules.length();i++){
                    JSONObject rule=rules.getJSONObject(i);
                    if(!"reject".equals(rule.optString("action"))||!rule.optString("comment").startsWith(TAG)||
                        m.equals(rule.optString("mac-address")))return "conflict";
                }
                data.put("mac-address",m).put("action","reject");
            }else{
                if(!rate(a)||!rate(b))return "invalid";
                if(!"false".equals(client.optString("dynamic"))||!ip.equals(client.optString("address"))||
                    !m.equals(client.optString("mac-address")))return "static";
                for(int i=0;i<rules.length();i++){
                    JSONObject rule=rules.getJSONObject(i);
                    if(!rule.optString("comment").startsWith(TAG)||rule.optString("target").equals(ip+"/32"))return "conflict";
                }
                data.put("name",tag).put("target",ip+"/32").put("max-limit",a+"000/"+b+"000");
            }
            write("PUT",path,data);
            JSONObject saved=find(list(path,fields),"comment",tag);
            if(saved==null||!"false".equals(saved.optString("disabled")))return "unconfirmed";
            for(String k:acl?new String[]{"mac-address","action"}:new String[]{"name","target","max-limit"})
                if(!data.getString(k).equals(saved.optString(k)))return "unconfirmed";
            return "verified";
        }catch(Exception e){if(attempted)return "unconfirmed";throw e;}
    }
}
