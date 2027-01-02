package android.app;
/* Just enough of Android's notifications for Live to run without a phone. */
public class Notification {
    public static final String CATEGORY_REMINDER = "", CATEGORY_PROGRESS = "";
    public static final int VISIBILITY_PUBLIC = 1;
    public static String last = "";
    public static class Action { }
    public static class Builder {
        private CharSequence text = "";
        public Builder(android.content.Context c, String ch) { }
        public Builder setSmallIcon(int i) { return this; }
        public Builder setContentTitle(CharSequence s) { return this; }
        public Builder setContentText(CharSequence s) { text = s; return this; }
        public Builder setCategory(String s) { return this; }
        public Builder setOngoing(boolean b) { return this; }
        public Builder setOnlyAlertOnce(boolean b) { return this; }
        public Builder setVisibility(int i) { return this; }
        public Builder setTimeoutAfter(long l) { return this; }
        public Builder setWhen(long l) { return this; }
        public Builder setUsesChronometer(boolean b) { return this; }
        public Builder setChronometerCountDown(boolean b) { return this; }
        public Builder setShowWhen(boolean b) { return this; }
        public Builder addAction(Action a) { return this; }
        public Builder setContentIntent(PendingIntent p) { return this; }
        public Notification build() { last = String.valueOf(text); return new Notification(); }
    }
}
