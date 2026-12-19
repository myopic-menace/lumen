package android.bluetooth;
public final class BluetoothGattDescriptor {
    public static final byte[] ENABLE_NOTIFICATION_VALUE = { 1, 0 }, ENABLE_INDICATION_VALUE = { 2, 0 };
    public boolean setValue(byte[] v) { return true; }
}
