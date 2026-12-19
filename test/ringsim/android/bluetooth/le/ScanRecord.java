package android.bluetooth.le;
import android.os.ParcelUuid;
import java.util.List;
public final class ScanRecord {
    private final List<ParcelUuid> uuids; private final String name;
    ScanRecord(List<ParcelUuid> uuids, String name) { this.uuids = uuids; this.name = name; }
    public List<ParcelUuid> getServiceUuids() { return uuids; }
    public String getDeviceName() { return name; }
}
