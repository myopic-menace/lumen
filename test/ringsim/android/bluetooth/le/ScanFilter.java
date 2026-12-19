package android.bluetooth.le;
import android.os.ParcelUuid;
public final class ScanFilter {
    final ParcelUuid service; final int maker;
    private ScanFilter(ParcelUuid s, int m) { service = s; maker = m; }
    public static final class Builder {
        private ParcelUuid s; private int m = -1;
        public Builder setServiceUuid(ParcelUuid u) { s = u; return this; }
        public Builder setManufacturerData(int id, byte[] data) { m = id; return this; }
        public ScanFilter build() { return new ScanFilter(s, m); }
    }
}
