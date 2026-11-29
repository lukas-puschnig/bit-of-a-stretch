package io.github.lukaspuschnig.bitofastretch;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugin: keeps only the newest of repeated habit reminders.
        registerPlugin(NotificationCleanupPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
