package com.muhammedshamaa.smartrouter.demo;

public final class GatewayPolicyTest {
    public static void main(String[] args) {
        byte[] phone = {10,0,1,24};
        byte[] gateway = {10,0,1,1};
        assert GatewayPolicy.onLink(phone, gateway, 24);
        assert GatewayPolicy.onLink(phone, gateway, 27);
        assert !GatewayPolicy.onLink(phone, gateway, 28);
        assert !GatewayPolicy.onLink(phone, new byte[]{10,0,2,1}, 24);
        assert !GatewayPolicy.onLink(phone, gateway, 0);
        assert !GatewayPolicy.onLink(phone, gateway, 32);
        assert !GatewayPolicy.onLink(new byte[16], gateway, 24);
        assert GatewayPolicy.port("http") == 80;
        assert GatewayPolicy.port("https") == 443;
        assert GatewayPolicy.port("8080") == 0;
        assert GatewayPolicy.port(null) == 0;
    }
}
