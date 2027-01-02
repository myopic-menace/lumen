package android.bluetooth;
import java.util.List;
import java.util.UUID;
public final class BluetoothGatt {
    public static final int GATT_SUCCESS = 0, CONNECTION_PRIORITY_HIGH = 1;
    final BluetoothGattCallback cb;
    volatile Sim.Ring ring;
    volatile boolean closed;
    private BluetoothGattService svc;
    BluetoothGatt(BluetoothGattCallback cb) { this.cb = cb; }
    private boolean up() { Sim.Ring r = ring; return !closed && r != null && r.link == this; }
    public boolean requestConnectionPriority(int p) { return up(); }
    public boolean requestMtu(int n) {
        if (!up()) return false;
        Sim.after(80, new Runnable() { public void run() { if (up()) cb.onMtuChanged(BluetoothGatt.this, 247, 0); } });
        return true;
    }
    public void setPreferredPhy(int tx, int rx, int options) { if (up()) { ring.fastAsked++; } }
    public boolean discoverServices() {
        if (!up()) return false;
        // The phone remembers the services of a ring it has listed once.
        Sim.after(ring.listed ? 200 : 900, new Runnable() { public void run() { if (up()) { ring.listed = true; svc = ring.strap ? new BluetoothGattService() : new BluetoothGattService(ring.ring5); cb.onServicesDiscovered(BluetoothGatt.this, 0); } } });
        return true;
    }
    public BluetoothGattService getService(UUID u) { return svc != null && u.toString().startsWith(ring != null && ring.strap ? "0000180d" : "98ed0001") ? svc : null; }
    public boolean setCharacteristicNotification(BluetoothGattCharacteristic c, boolean on) { return up(); }
    public int writeDescriptor(final BluetoothGattDescriptor d, byte[] v) {
        if (!up()) return 1;
        Sim.after(50, new Runnable() { public void run() { if (up()) { cb.onDescriptorWrite(BluetoothGatt.this, d, 0); if (ring.strap) ring.stream(BluetoothGatt.this, svc.getCharacteristics().get(0)); } } });
        return 0;
    }
    public boolean writeDescriptor(BluetoothGattDescriptor d) { return writeDescriptor(d, null) == 0; }
    public int writeCharacteristic(final BluetoothGattCharacteristic c, final byte[] v, int type) {
        if (!up()) return 1;
        final byte[] q = v.clone();
        Sim.after(25, new Runnable() { public void run() {
            if (!up()) return;
            cb.onCharacteristicWrite(BluetoothGatt.this, c, 0);
            List<byte[]> ns;
            try { ns = ring.answer(q); } catch (Exception e) { throw new RuntimeException(e); }
            long at = 30 + (ns.size() > 3 ? ring.slow : 0);
            final BluetoothGattCharacteristic reply = svc.getCharacteristics().get(0);
            for (final byte[] n : ns) {
                if (ring.notes++ == ring.eat) continue; // this one never reaches the phone
                if (ring.dropAt > 0 && ring.notes >= ring.dropAt) { ring.dropAt = 0; Sim.after(at, new Runnable() { public void run() { ring.loseLink(); } }); return; }
                Sim.after(at, new Runnable() { public void run() { if (up()) cb.onCharacteristicChanged(BluetoothGatt.this, reply, n); } });
                at += 12;
            }
        } });
        return 0;
    }
    public boolean writeCharacteristic(BluetoothGattCharacteristic c) { return false; }
    public void disconnect() { Sim.Ring r = ring; if (r != null) r.unlink(this); }
    public void close() { closed = true; disconnect(); }
}
