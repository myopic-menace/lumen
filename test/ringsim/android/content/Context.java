package android.content;
public class Context {
    public static final String BLUETOOTH_SERVICE = "bluetooth";
    private final java.io.File files;
    public Context(java.io.File files) { this.files = files; }
    public Context getApplicationContext() { return this; }
    public java.io.File getFilesDir() { return files; }
    public Object getSystemService(String name) { return new android.bluetooth.BluetoothManager(); }
}
