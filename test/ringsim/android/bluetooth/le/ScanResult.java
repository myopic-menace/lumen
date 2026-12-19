package android.bluetooth.le;
import android.bluetooth.BluetoothDevice;
public final class ScanResult {
    private final BluetoothDevice d; private final ScanRecord rec;
    ScanResult(BluetoothDevice d, ScanRecord rec) { this.d = d; this.rec = rec; }
    public BluetoothDevice getDevice() { return d; }
    public ScanRecord getScanRecord() { return rec; }
}
