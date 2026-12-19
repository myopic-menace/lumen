package androidx.tracing;
public final class Trace { public static void beginSection(String s) {} public static void endSection() {} public static void forceEnableAppTracing() {} public static boolean isEnabled() { return false; }
  public static void beginAsyncSection(String s, int c) {} public static void endAsyncSection(String s, int c) {} public static void setCounter(String s, int v) {} }
