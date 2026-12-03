package io.github.lukaspuschnig.bitofastretch;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/**
 * The running workout as one persistent notification. During a rest it counts
 * down to the end and offers "+30 s" and "Skip"; at the end an exact alarm
 * posts the end-of-rest signal on the channel of the chosen signal type.
 * Everything it needs is kept in SharedPreferences, so the buttons and the
 * alarm also work while the app is closed.
 */
final class WorkoutNotifier {

    static final String CHANNEL = "workout-live";
    /** The channel of older versions (made by the notification plugin), replaced by CHANNEL. */
    private static final String OLD_CHANNEL = "workout";
    static final int ONGOING_ID = 1;
    static final int REST_OVER_ID = 2;

    static final String ACTION_ADD = "io.github.lukaspuschnig.bitofastretch.REST_ADD";
    static final String ACTION_SKIP = "io.github.lukaspuschnig.bitofastretch.REST_SKIP";
    static final String ACTION_END = "io.github.lukaspuschnig.bitofastretch.REST_END";
    /** Marks the intent of a tap on one of these notifications. */
    static final String EXTRA_TAP = "workoutNotificationTap";

    static final long ADD_MS = 30_000;
    private static final long REST_OVER_TIMEOUT_MS = 5 * 60_000;
    private static final int COLOR = 0xFFF43F5E;

    private static final String PREFS = "workout-notification";
    static final String ACTIVE = "active";
    static final String TITLE = "title";
    static final String BODY = "body";
    static final String STARTED_AT = "startedAt";
    static final String REST_ENDS_AT = "restEndsAt";
    static final String REST_CHANNEL = "restChannel";
    static final String REST_TITLE = "restTitle";
    static final String REST_BODY = "restBody";
    static final String REST_LABEL = "restLabel";
    static final String ADD_LABEL = "addLabel";
    static final String SKIP_LABEL = "skipLabel";
    static final String CHANNEL_NAME = "channelName";
    /** The rest was changed from the notification and the app has not picked that up yet. */
    static final String CHANGED = "changed";

    private WorkoutNotifier() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Shows the notification as the stored state says and sets the end-of-rest alarm. */
    static void refresh(Context context) {
        SharedPreferences p = prefs(context);
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (!p.getBoolean(ACTIVE, false)) {
            nm.cancel(ONGOING_ID);
            nm.cancel(REST_OVER_ID);
            scheduleEnd(context, 0);
            return;
        }
        long endsAt = p.getLong(REST_ENDS_AT, 0);
        boolean resting = endsAt > System.currentTimeMillis();
        // A new or running rest takes away the signal of the previous one.
        if (resting) nm.cancel(REST_OVER_ID);
        scheduleEnd(context, resting ? endsAt : 0);
        postOngoing(context, nm, p, resting, endsAt);
    }

    static void cancelRestOver(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(REST_OVER_ID);
    }

    /** Stops everything, e.g. when the workout is finished. */
    static void clear(Context context) {
        prefs(context).edit().clear().apply();
        refresh(context);
    }

    /** "+30 s": from the end of the rest, or from now once it has run out. */
    static long add(Context context) {
        SharedPreferences p = prefs(context);
        long base = Math.max(p.getLong(REST_ENDS_AT, 0), System.currentTimeMillis());
        long endsAt = base + ADD_MS;
        p.edit().putLong(REST_ENDS_AT, endsAt).putBoolean(CHANGED, true).apply();
        refresh(context);
        return endsAt;
    }

    static void skip(Context context) {
        prefs(context).edit().putLong(REST_ENDS_AT, 0).putBoolean(CHANGED, true).apply();
        refresh(context);
    }

    /** The alarm at the end of the rest. */
    static void restOver(Context context) {
        SharedPreferences p = prefs(context);
        long endsAt = p.getLong(REST_ENDS_AT, 0);
        // A late alarm for a rest that was skipped or extended in the meantime.
        if (!p.getBoolean(ACTIVE, false) || endsAt == 0 || endsAt > System.currentTimeMillis() + 1000) {
            refresh(context);
            return;
        }
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        String channel = p.getString(REST_CHANNEL, null);
        if (channel != null && channelExists(nm, channel)) {
            postRestOver(nm, context, p, channel);
        }
        postOngoing(context, nm, p, false, endsAt);
    }

    private static void postRestOver(NotificationManager nm, Context context, SharedPreferences p, String channel) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setColor(COLOR)
            .setContentTitle(p.getString(REST_TITLE, ""))
            .setContentText(p.getString(REST_BODY, ""))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setTimeoutAfter(REST_OVER_TIMEOUT_MS)
            .setContentIntent(openApp(context));
        notify(nm, REST_OVER_ID, b);
    }

    private static void postOngoing(
        Context context,
        NotificationManager nm,
        SharedPreferences p,
        boolean resting,
        long endsAt
    ) {
        ensureChannel(nm, p.getString(CHANNEL_NAME, "Workout"));
        String title = p.getString(TITLE, "");
        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setColor(COLOR)
            .setContentText(p.getString(BODY, ""))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openApp(context))
            .setShowWhen(true)
            .setUsesChronometer(true);
        if (resting) {
            // The system counts down by itself, also on the lock screen.
            String rest = p.getString(REST_LABEL, "");
            b.setContentTitle(title.isEmpty() ? rest : rest + " · " + title)
                .setWhen(endsAt)
                .setChronometerCountDown(true)
                .addAction(0, p.getString(ADD_LABEL, "+30 s"), broadcast(context, ACTION_ADD, 11))
                .addAction(0, p.getString(SKIP_LABEL, "Skip"), broadcast(context, ACTION_SKIP, 12));
        } else {
            // Outside a rest the clock shows how long the workout has been running.
            b.setContentTitle(title).setWhen(p.getLong(STARTED_AT, System.currentTimeMillis()));
        }
        notify(nm, ONGOING_ID, b);
    }

    private static void notify(NotificationManager nm, int id, NotificationCompat.Builder b) {
        try {
            nm.notify(id, b.build());
        } catch (SecurityException e) {
            // Notifications not allowed: the app shows the rest by itself.
        }
    }

    private static void ensureChannel(NotificationManager nm, String name) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL);
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL);
        if (existing != null) {
            if (!name.contentEquals(existing.getName())) {
                existing.setName(name);
                nm.createNotificationChannel(existing);
            }
            return;
        }
        // Default importance shows it in the status bar and on the lock screen;
        // without sound or vibration it never makes a noise.
        NotificationChannel channel = new NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    private static boolean channelExists(NotificationManager nm, String id) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || nm.getNotificationChannel(id) != null;
    }

    private static void scheduleEnd(Context context, long at) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = broadcast(context, ACTION_END, 13);
        if (at <= 0) {
            am.cancel(pi);
            return;
        }
        try {
            boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static PendingIntent broadcast(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, WorkoutActionReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent openApp(Context context) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_TAP, true);
        return PendingIntent.getActivity(
            context,
            10,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
