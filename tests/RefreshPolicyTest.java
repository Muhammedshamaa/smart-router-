package com.muhammedshamaa.smartrouter.demo;

public final class RefreshPolicyTest {
    public static void main(String[] args) {
        int[] options = {0,15,30,60,300,900};
        for (int i=0; i<options.length; i++) {
            int seconds = options[i];
            assert RefreshPolicy.index(seconds) == i;
            assert RefreshPolicy.seconds(i) == seconds;
            assert RefreshPolicy.delay(seconds,true) == 1000L * seconds;
            assert RefreshPolicy.delay(seconds,false) == 0;
        }
        assert RefreshPolicy.delay(5,true) == 0;
        assert RefreshPolicy.delay(-1,true) == 0;
        assert RefreshPolicy.seconds(6) == 0;
    }
}
