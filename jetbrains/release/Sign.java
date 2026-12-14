import org.jetbrains.zip.signer.ZipSigningTool;
import java.io.BufferedReader;
import java.io.InputStreamReader;

// Pass the keystore password over stdin so it is absent from command lines and argfiles.
class Sign {
    public static void main(String[] args) throws Exception {
        String password = new BufferedReader(new InputStreamReader(System.in)).readLine();
        if (password == null || password.isBlank()) throw new IllegalArgumentException("Missing password");
        ZipSigningTool.main(new String[]{"sign", "-in", args[0], "-out", args[1],
            "-ks", args[2], "-ks-type", "PKCS12", "-ks-key-alias", "linesprout",
            "-ks-pass", password, "-key-pass", password});
    }
}
