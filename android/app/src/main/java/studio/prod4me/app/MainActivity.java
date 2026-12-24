package studio.prod4me.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PlaybackGuardPlugin.class);
        super.onCreate(savedInstanceState);
        PlaybackGuardPlugin.applyProtection(this);
        EdgeToEdge.enable(this);
    }
}
