package com.krunalsales.counter;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(ThermalPlugin.class);
        super.onCreate(state);
    }
}
