package android.os;
public final class ParcelUuid {
    private final java.util.UUID u;
    private ParcelUuid(java.util.UUID u) { this.u = u; }
    public static ParcelUuid fromString(String s) { return new ParcelUuid(java.util.UUID.fromString(s)); }
    @Override public boolean equals(Object o) { return o instanceof ParcelUuid && ((ParcelUuid) o).u.equals(u); }
    @Override public int hashCode() { return u.hashCode(); }
    @Override public String toString() { return u.toString(); }
}
