package com.muhammedshamaa.smartrouter.demo;

final class GatewayPolicy {
    static boolean secondaryAllowed(boolean cellular, boolean vpn, boolean wifi, int candidates) {
        return cellular && !vpn && !wifi && candidates == 1;
    }

    static int port(String scheme) {
        if ("https".equals(scheme)) return 443;
        if ("http".equals(scheme)) return 80;
        return 0;
    }

    static boolean onLink(byte[] phone, byte[] gateway, int prefix) {
        if (prefix < 1 || prefix > 31 || phone.length != 4 || gateway.length != 4) return false;
        for (int i = 0; i < 4; i++) {
            int bits = Math.min(8, Math.max(0, prefix - 8 * i));
            int mask = (0xff << (8 - bits)) & 0xff;
            if (((phone[i] ^ gateway[i]) & mask) != 0) return false;
        }
        return true;
    }
}
