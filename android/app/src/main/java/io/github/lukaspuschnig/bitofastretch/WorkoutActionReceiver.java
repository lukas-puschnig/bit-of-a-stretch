package io.github.lukaspuschnig.bitofastretch;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The buttons of the workout notification and the end-of-rest alarm; see {@link WorkoutNotifier}. */
public class WorkoutActionReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (WorkoutNotifier.ACTION_ADD.equals(action)) {
            WorkoutNotificationPlugin.restChanged(WorkoutNotifier.add(context));
        } else if (WorkoutNotifier.ACTION_SKIP.equals(action)) {
            WorkoutNotifier.skip(context);
            WorkoutNotificationPlugin.restChanged(0);
        } else if (WorkoutNotifier.ACTION_END.equals(action)) {
            WorkoutNotifier.restOver(context);
        }
    }
}
