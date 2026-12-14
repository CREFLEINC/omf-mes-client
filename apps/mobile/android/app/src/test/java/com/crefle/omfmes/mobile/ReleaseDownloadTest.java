package com.crefle.omfmes.mobile;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ReleaseDownloadTest {

    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private static byte[] payload(int size) {
        byte[] out = new byte[size];
        for (int i = 0; i < size; i++) {
            out[i] = (byte) (i * 31 + 7);
        }
        return out;
    }

    private static String sha256(byte[] data) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    @Test
    public void 해시와_크기가_맞으면_파일이_남는다() throws Exception {
        byte[] data = payload(300_000);
        File target = new File(tmp.getRoot(), "updates/update.apk");

        File saved = ReleaseDownload.save(new ByteArrayInputStream(data), target, sha256(data), data.length, (r, t) -> {});

        assertTrue(saved.exists());
        assertArrayEquals(data, Files.readAllBytes(saved.toPath()));
    }

    @Test
    public void 해시가_다르면_HASH_MISMATCH_이고_파일이_지워진다() throws Exception {
        byte[] data = payload(10_000);
        File target = new File(tmp.getRoot(), "updates/update.apk");
        String wrong = sha256(payload(9_999));

        try {
            ReleaseDownload.save(new ByteArrayInputStream(data), target, wrong, data.length, (r, t) -> {});
            fail("예외가 나야 한다");
        } catch (ReleaseDownload.Failure e) {
            assertEquals("HASH_MISMATCH", e.code);
        }
        assertFalse(target.exists());
        assertEquals(0, target.getParentFile().listFiles().length);
    }

    @Test
    public void 크기가_다르면_SIZE_MISMATCH_이고_파일이_지워진다() throws Exception {
        byte[] data = payload(10_000);
        File target = new File(tmp.getRoot(), "updates/update.apk");

        try {
            ReleaseDownload.save(new ByteArrayInputStream(data), target, sha256(data), data.length + 1, (r, t) -> {});
            fail("예외가 나야 한다");
        } catch (ReleaseDownload.Failure e) {
            assertEquals("SIZE_MISMATCH", e.code);
        }
        assertFalse(target.exists());
        assertEquals(0, target.getParentFile().listFiles().length);
    }

    @Test
    public void 진행률은_마지막에_totalBytes_와_같다() throws Exception {
        byte[] data = payload(1_000_000);
        File target = new File(tmp.getRoot(), "updates/update.apk");
        List<long[]> events = new ArrayList<>();

        ReleaseDownload.save(new ByteArrayInputStream(data), target, sha256(data), data.length,
            (r, t) -> events.add(new long[] { r, t }));

        assertFalse(events.isEmpty());
        assertTrue(events.size() <= 101);
        long[] last = events.get(events.size() - 1);
        assertEquals(data.length, last[0]);
        assertEquals(data.length, last[1]);
    }

    @Test
    public void 진행률은_전체의_1퍼센트보다_촘촘하게_보내지_않는다() throws Exception {
        byte[] data = payload(1_000_000);
        File target = new File(tmp.getRoot(), "updates/update.apk");
        List<long[]> events = new ArrayList<>();
        InputStream small = new ByteArrayInputStream(data) {
            @Override
            public synchronized int read(byte[] b, int off, int len) {
                return super.read(b, off, Math.min(len, 3_000));
            }
        };

        ReleaseDownload.save(small, target, sha256(data), data.length, (r, t) -> events.add(new long[] { r, t }));

        long previous = 0;
        for (int i = 0; i < events.size() - 1; i++) {
            long received = events.get(i)[0];
            assertTrue("간격 " + (received - previous) + " at " + received, received - previous >= 10_000);
            previous = received;
        }
        assertEquals(data.length, events.get(events.size() - 1)[0]);
    }

    @Test
    public void 전체가_100으로_나누어떨어지지_않아도_간격은_1퍼센트_올림_이상이다() throws Exception {
        byte[] data = payload(1_000_001);
        long minGap = (data.length + 99) / 100;
        File target = new File(tmp.getRoot(), "updates/update.apk");
        List<long[]> events = new ArrayList<>();
        InputStream small = new ByteArrayInputStream(data) {
            @Override
            public synchronized int read(byte[] b, int off, int len) {
                return super.read(b, off, Math.min(len, 1_000));
            }
        };

        ReleaseDownload.save(small, target, sha256(data), data.length, (r, t) -> events.add(new long[] { r, t }));

        long previous = 0;
        for (int i = 0; i < events.size() - 1; i++) {
            long received = events.get(i)[0];
            assertTrue("간격 " + (received - previous) + " at " + received, received - previous >= minGap);
            previous = received;
        }
        assertEquals(data.length, events.get(events.size() - 1)[0]);
    }
}
