package studio.prod4me.app;

import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Build;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.function.Consumer;

/**
 * Native playback hardening:
 *  - FLAG_SECURE excludes the app window from screenshots/screen recordings.
 *  - Android 10+ opt-out blocks internal audio capture by other apps/system.
 *  - Android 15+ screen-recording callback tells the web layer to pause audio
 *    and show the recording warning.
 */
@CapacitorPlugin(name = "PlaybackGuard")
public class PlaybackGuardPlugin extends Plugin {
    private Consumer<Integer> recordingCallback;
    private boolean recording = false;

    @Override
    protected void handleOnStart() {
        if (Build.VERSION.SDK_INT >= 35 && getActivity() != null) {
            recordingCallback = state -> {
                boolean visible = state == WindowManager.SCREEN_RECORDING_STATE_VISIBLE;
                recording = visible;
                JSObject data = new JSObject();
                data.put("recording", visible);
                notifyListeners("captureStateChanged", data);
            };
            int initialState = getActivity().getWindowManager().addScreenRecordingCallback(
                getActivity().getMainExecutor(),
                recordingCallback
            );
            recording = initialState == WindowManager.SCREEN_RECORDING_STATE_VISIBLE;
        }
    }

    @Override
    protected void handleOnStop() {
        if (Build.VERSION.SDK_INT >= 35 && getActivity() != null && recordingCallback != null) {
            getActivity().getWindowManager().removeScreenRecordingCallback(recordingCallback);
        }
        recordingCallback = null;
    }

    @PluginMethod
    public void enable(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }
        getActivity().runOnUiThread(() -> {
            applyProtection(getActivity());
            JSObject result = new JSObject();
            result.put("enabled", true);
            result.put("recording", recording);
            call.resolve(result);
        });
    }

    public static void applyProtection(android.app.Activity activity) {
        activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (Build.VERSION.SDK_INT >= 31) {
            activity.getWindow().setHideOverlayWindows(true);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            AudioManager audioManager =
                (AudioManager) activity.getSystemService(android.content.Context.AUDIO_SERVICE);
            if (audioManager != null) {
                audioManager.setAllowedCapturePolicy(AudioAttributes.ALLOW_CAPTURE_BY_NONE);
            }
        }
    }
}
