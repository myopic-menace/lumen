package android.content;
public class Context {
    public static final String BLUETOOTH_SERVICE = "bluetooth";
    private final java.io.File files;
    public Context(java.io.File files) { this.files = files; }
    public Context getApplicationContext() { return this; }
    public java.io.File getFilesDir() { return files; }
    public <T> T getSystemService(Class<T> c) { try { return c.getDeclaredConstructor().newInstance(); } catch (Exception e) { throw new RuntimeException(e); } }
    public Object getSystemService(String name) { return new android.bluetooth.BluetoothManager(); }
}
