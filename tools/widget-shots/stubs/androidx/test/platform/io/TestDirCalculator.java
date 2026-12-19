package androidx.test.platform.io;
import java.io.File;
public class TestDirCalculator {
  public File getOutputDir() { return new File(System.getProperty("java.io.tmpdir"), "additionalTestOutputDir"); }
  public File getInputDir() { return new File(System.getProperty("java.io.tmpdir"), "testInputDir"); }
}
