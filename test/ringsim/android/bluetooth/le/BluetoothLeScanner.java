package android.bluetooth.le;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.Sim;
import android.os.ParcelUuid;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
public final class BluetoothLeScanner {
    private static final String RING = "98ed0001-a541-11e4-b6a0-0002a5d5c51b", CASE = "8bc5888f-c577-4f5d-857f-377354093f13";
    private static final Set<ScanCallback> open = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<ScanCallback, Boolean>());
    public void startScan(final List<ScanFilter> filters, ScanSettings s, final ScanCallback cb) {
        Sim.scans++;
        if (Sim.scanFail != 0) { final int code = Sim.scanFail; Sim.after(5, new Runnable() { public void run() { cb.onScanFailed(code); } }); return; }
        open.add(cb);
        for (final Sim.Ring r : Sim.rings) hear(filters, cb, r, Math.max(0, r.readyAt - Sim.now()) + r.firstAdvMs);
    }
    public void stopScan(ScanCallback cb) { open.remove(cb); }
    /* A ring shows itself every so often while it is not connected; a search hears it when a filter fits. */
    private static void hear(final List<ScanFilter> filters, final ScanCallback cb, final Sim.Ring r, long in) {
        Sim.after(in, new Runnable() { public void run() {
            if (!open.contains(cb) || !Sim.rings.contains(r)) return;
            String svc = r.service ? r.strap ? "0000180d-0000-1000-8000-00805f9b34fb" : (r.aCase ? CASE : RING) : null;
            boolean fits = false;
            for (ScanFilter f : filters) {
                if (f.service != null && svc != null && f.service.equals(ParcelUuid.fromString(svc))) fits = true;
                if (f.maker >= 0 && r.maker && !r.strap) fits = true;
            }
            if (fits && r.visible && r.link == null && Sim.now() >= r.readyAt) {
                List<ParcelUuid> us = new ArrayList<ParcelUuid>();
                if (svc != null) us.add(ParcelUuid.fromString(svc));
                // The phone reports a ring it has paired with under the address it paired with.
                String a = r.bondAddr != null && new BluetoothDevice(r.bondAddr).getBondState() == BluetoothDevice.BOND_BONDED ? r.bondAddr : r.addr;
                cb.onScanResult(1, new ScanResult(new BluetoothDevice(a), new ScanRecord(us, r.name)));
            }
            hear(filters, cb, r, r.advEveryMs);
        } });
    }
}
