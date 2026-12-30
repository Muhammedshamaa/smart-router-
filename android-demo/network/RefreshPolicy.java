package com.muhammedshamaa.smartrouter.demo;

final class RefreshPolicy {
    private static final int[] SECONDS = {0,15,30,60,300,900};

    static int index(int seconds) {
        for (int i=0; i<SECONDS.length; i++) if (SECONDS[i] == seconds) return i;
        return 0;
    }

    static int seconds(int index) {
        return index >= 0 && index < SECONDS.length ? SECONDS[index] : 0;
    }

    static long delay(int seconds, boolean dashboardVisible) {
        return dashboardVisible ? seconds(index(seconds)) * 1000L : 0L;
    }
}
