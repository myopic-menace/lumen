package android.bluetooth;
public final class BluetoothAdapter {
    static final BluetoothAdapter ONE = new BluetoothAdapter();
    public boolean isEnabled() { return Sim.on; }
    public boolean isLe2MPhySupported() { return true; }
    public android.bluetooth.le.BluetoothLeScanner getBluetoothLeScanner() { return Sim.on ? new android.bluetooth.le.BluetoothLeScanner() : null; }
    public BluetoothDevice getRemoteDevice(String a) { return new BluetoothDevice(a); }
    public static boolean checkBluetoothAddress(String a) { return a != null && a.matches("([0-9A-F]{2}:){5}[0-9A-F]{2}"); }
}
