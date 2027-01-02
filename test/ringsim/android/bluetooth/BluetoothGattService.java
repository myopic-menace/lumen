package android.bluetooth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
public final class BluetoothGattService {
    private final List<BluetoothGattCharacteristic> chars = new ArrayList<BluetoothGattCharacteristic>();
    BluetoothGattService(boolean ring5) {
        String base = "-a541-11e4-b6a0-0002a5d5c51b";
        chars.add(new BluetoothGattCharacteristic("98ed0003" + base, 0x12));
        chars.add(new BluetoothGattCharacteristic("98ed0002" + base, 0x08));
        if (ring5) for (String n : new String[]{ "4", "5", "6" }) chars.add(new BluetoothGattCharacteristic("98ed000" + n + base, n.equals("4") ? 0x3a : 0x18));
    }
    BluetoothGattService() { chars.add(new BluetoothGattCharacteristic("00002a37-0000-1000-8000-00805f9b34fb", 0x10)); } // a heart rate strap
    public BluetoothGattCharacteristic getCharacteristic(UUID u) { for (BluetoothGattCharacteristic c : chars) if (c.getUuid().equals(u)) return c; return null; }
    public List<BluetoothGattCharacteristic> getCharacteristics() { return chars; }
}
