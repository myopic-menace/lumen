package android.bluetooth;
import java.util.UUID;
public final class BluetoothGattCharacteristic {
    public static final int PROPERTY_NOTIFY = 0x10, PROPERTY_INDICATE = 0x20, WRITE_TYPE_DEFAULT = 2;
    private final UUID uuid; private final int props;
    private final BluetoothGattDescriptor cccd;
    BluetoothGattCharacteristic(String uuid, int props) { this.uuid = UUID.fromString(uuid); this.props = props; cccd = (props & 0x30) != 0 ? new BluetoothGattDescriptor() : null; }
    public UUID getUuid() { return uuid; }
    public int getProperties() { return props; }
    public BluetoothGattDescriptor getDescriptor(UUID u) { return cccd; }
    public byte[] getValue() { return null; }
    public boolean setValue(byte[] v) { return true; }
    public void setWriteType(int t) { }
}
