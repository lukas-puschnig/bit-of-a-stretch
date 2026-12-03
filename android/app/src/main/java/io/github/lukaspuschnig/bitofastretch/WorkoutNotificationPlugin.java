package io.github.lukaspuschnig.bitofastretch;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;

/** JS bridge to {@link WorkoutNotifier}. */
@CapacitorPlugin(name = "WorkoutNotification")
public class WorkoutNotificationPlugin extends Plugin {

    private static WeakReference<WorkoutNotificationPlugin> current = new WeakReference<>(null);
    /** The app was opened from one of the workout notifications. */
    private boolean tapped;

    @Override
    public void load() {
        current = new WeakReference<>(this);
        Intent intent = getActivity().getIntent();
        if (intent != null && intent.getBooleanExtra(WorkoutNotifier.EXTRA_TAP, false)) tapped = true;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent.getBooleanExtra(WorkoutNotifier.EXTRA_TAP, false)) {
            notifyListeners("tap", new JSObject());
        }
    }

    /** Tells the app about a rest changed from the notification, if it is running. */
    static void restChanged(long endsAt) {
        WorkoutNotificationPlugin plugin = current.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("restEndsAt", endsAt);
        try {
            plugin.notifyListeners("rest", data);
        } catch (RuntimeException e) {
            // The app's page is gone; it reads the change with state() on its next start.
        }
    }

    /**
     * { title, body, startedAt, restEndsAt?, restChannel, restTitle, restBody,
     * restLabel, addLabel, skipLabel, channelName }
     */
    @PluginMethod
    public void update(PluginCall call) {
        Context context = getContext();
        SharedPreferences p = WorkoutNotifier.prefs(context);
        SharedPreferences.Editor e = p.edit()
            .putBoolean(WorkoutNotifier.ACTIVE, true)
            .putString(WorkoutNotifier.TITLE, call.getString("title", ""))
            .putString(WorkoutNotifier.BODY, call.getString("body", ""))
            .putLong(WorkoutNotifier.STARTED_AT, number(call, "startedAt"))
            .putString(WorkoutNotifier.REST_CHANNEL, call.getString("restChannel"))
            .putString(WorkoutNotifier.REST_TITLE, call.getString("restTitle", ""))
            .putString(WorkoutNotifier.REST_BODY, call.getString("restBody", ""))
            .putString(WorkoutNotifier.REST_LABEL, call.getString("restLabel", ""))
            .putString(WorkoutNotifier.ADD_LABEL, call.getString("addLabel", "+30 s"))
            .putString(WorkoutNotifier.SKIP_LABEL, call.getString("skipLabel", "Skip"))
            .putString(WorkoutNotifier.CHANNEL_NAME, call.getString("channelName", "Workout"));
        // A rest changed from the notification wins until the app has read it with state().
        if (!p.getBoolean(WorkoutNotifier.CHANGED, false)) {
            long endsAt = number(call, "restEndsAt");
            // A new rest, or none any more (next set, skipped): the old signal has done its job.
            if (endsAt != p.getLong(WorkoutNotifier.REST_ENDS_AT, 0)) WorkoutNotifier.cancelRestOver(context);
            e.putLong(WorkoutNotifier.REST_ENDS_AT, endsAt);
        }
        e.apply();
        WorkoutNotifier.refresh(context);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        WorkoutNotifier.clear(getContext());
        call.resolve();
    }

    /** { restEndsAt, changed, tapped }; reading it hands the rest back to the app. */
    @PluginMethod
    public void state(PluginCall call) {
        SharedPreferences p = WorkoutNotifier.prefs(getContext());
        JSObject result = new JSObject();
        result.put("restEndsAt", p.getLong(WorkoutNotifier.REST_ENDS_AT, 0));
        result.put("changed", p.getBoolean(WorkoutNotifier.CHANGED, false));
        result.put("tapped", tapped);
        tapped = false;
        p.edit().putBoolean(WorkoutNotifier.CHANGED, false).apply();
        call.resolve(result);
    }

    private static long number(PluginCall call, String key) {
        return call.getData().optLong(key, 0);
    }
}
