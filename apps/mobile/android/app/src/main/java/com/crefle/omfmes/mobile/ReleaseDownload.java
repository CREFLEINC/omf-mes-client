package com.crefle.omfmes.mobile;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;

final class ReleaseDownload {

    static final String HASH_MISMATCH = "HASH_MISMATCH";
    static final String SIZE_MISMATCH = "SIZE_MISMATCH";
    static final String NETWORK = "NETWORK";

    interface Progress {
        void onProgress(long receivedBytes, long totalBytes);
    }

    static final class Failure extends IOException {
        final String code;

        Failure(String code, String message, Throwable cause) {
            super(message, cause);
            this.code = code;
        }
    }

    private ReleaseDownload() {}

    static File save(InputStream in, File target, String sha256, long sizeBytes, Progress progress) throws Failure {
        File dir = target.getParentFile();
        if (dir != null && !dir.isDirectory() && !dir.mkdirs()) {
            throw new Failure(NETWORK, "cannot create " + dir, null);
        }
        File part = new File(target.getPath() + ".part");
        try {
            String actual = copy(in, part, sizeBytes, progress);
            if (!actual.equals(sha256.toLowerCase(Locale.ROOT))) {
                throw new Failure(HASH_MISMATCH, "sha256 " + actual, null);
            }
            if (!part.renameTo(target)) {
                throw new Failure(NETWORK, "cannot move to " + target, null);
            }
            return target;
        } finally {
            part.delete();
        }
    }

    private static String copy(InputStream in, File target, long sizeBytes, Progress progress) throws Failure {
        MessageDigest digest = sha256Digest();
        long received = 0;
        long step = Math.max(1, (sizeBytes + 99) / 100);
        long lastEmitted = 0;
        byte[] buffer = new byte[64 * 1024];
        try (InputStream src = in; OutputStream out = new FileOutputStream(target, false)) {
            int n;
            while ((n = src.read(buffer)) != -1) {
                received += n;
                if (received > sizeBytes) {
                    throw new Failure(SIZE_MISMATCH, "received more than " + sizeBytes, null);
                }
                out.write(buffer, 0, n);
                digest.update(buffer, 0, n);
                if (received - lastEmitted >= step || received == sizeBytes) {
                    lastEmitted = received;
                    progress.onProgress(received, sizeBytes);
                }
            }
        } catch (Failure e) {
            throw e;
        } catch (IOException e) {
            throw new Failure(NETWORK, e.getMessage(), e);
        }
        if (received != sizeBytes) {
            throw new Failure(SIZE_MISMATCH, "received " + received + " of " + sizeBytes, null);
        }
        return hex(digest.digest());
    }

    private static MessageDigest sha256Digest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
        }
        return sb.toString();
    }
}
