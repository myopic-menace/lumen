package androidx.test.platform.app;
import android.app.Activity; import android.app.AppComponentFactory; import android.app.Application; import android.content.Intent;
public final class AppComponentFactoryRegistry {
  private static volatile AppComponentFactory f;
  public static AppComponentFactory getAppComponentFactory() { return f; }
  public static void setAppComponentFactory(AppComponentFactory v) { f = v; }
  public static Application instantiateApplication(ClassLoader cl, String n) { try { return f == null ? null : f.instantiateApplication(cl, n); } catch (Exception e) { throw new RuntimeException(e); } }
  public static Activity instantiateActivity(ClassLoader cl, String n, Intent i) { try { return f == null ? null : f.instantiateActivity(cl, n, i); } catch (Exception e) { throw new RuntimeException(e); } }
}
