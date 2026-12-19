package android.bluetooth.le;
public abstract class ScanCallback {
    public void onScanResult(int type, ScanResult r) { }
    public void onScanFailed(int code) { }
}
