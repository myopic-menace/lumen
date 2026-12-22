package android.bluetooth;
public final class BluetoothDevice {
    public static final int BOND_NONE = 10, BOND_BONDING = 11, BOND_BONDED = 12, TRANSPORT_LE = 2, PHY_LE_2M_MASK = 2, PHY_OPTION_NO_PREFERRED = 0;
    private final String address;
    public BluetoothDevice(String address) { this.address = address; }
    public String getAddress() { return address; }
    public int getBondState() { Integer s = Sim.bonds.get(address.toUpperCase()); return s == null ? BOND_NONE : s; }
    public boolean createBond() {
        final Sim.Ring r = Sim.at(address);
        if (r == null || r.link == null) return false;
        Sim.after(100, new Runnable() { public void run() { Sim.bonds.put(address.toUpperCase(), BOND_BONDING); } });
        Sim.after(100 + Sim.tapMs, new Runnable() { public void run() { r.bondAddr = address; Sim.bonds.put(address.toUpperCase(), BOND_BONDED); } });
        return true;
    }
    public BluetoothGatt connectGatt(android.content.Context c, boolean auto, BluetoothGattCallback cb, int transport) {
        Sim.connects++;
        final BluetoothGatt g = new BluetoothGatt(cb);
        final Sim.Ring r = Sim.at(address);
        final long began = Sim.now();
        Sim.after(0, new Runnable() { public void run() { Sim.connect(g, r, began); } });
        return g;
    }
}
