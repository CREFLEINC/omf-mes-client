package com.crefle.omfmes.mobile;

import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import org.junit.Test;

public class HomeShortcutPluginTest {

    private static final class FakePinning implements HomeShortcutPlugin.Pinning {
        boolean supported = true;
        boolean pinAccepted = true;
        List<String> pinned = Collections.emptyList();
        RuntimeException failOnSupported;
        RuntimeException failOnPinned;
        RuntimeException failOnRequest;
        int requests;

        @Override
        public boolean supported() {
            if (failOnSupported != null) {
                throw failOnSupported;
            }
            return supported;
        }

        @Override
        public List<String> pinnedIds() {
            if (failOnPinned != null) {
                throw failOnPinned;
            }
            return pinned;
        }

        @Override
        public boolean requestPin() {
            requests++;
            if (failOnRequest != null) {
                throw failOnRequest;
            }
            return pinAccepted;
        }
    }

    @Test
    public void requestsWhenSupportedAndNotPinned() {
        FakePinning pinning = new FakePinning();

        assertEquals(HomeShortcutPlugin.REQUESTED, HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(1, pinning.requests);
    }

    @Test
    public void requestsWhenOnlyOtherShortcutsArePinned() {
        FakePinning pinning = new FakePinning();
        pinning.pinned = Arrays.asList("other");

        assertEquals(HomeShortcutPlugin.REQUESTED, HomeShortcutPlugin.requestIfNeeded(pinning));
    }

    @Test
    public void answersUnsupportedOnLaunchersThatCannotPin() {
        FakePinning pinning = new FakePinning();
        pinning.supported = false;

        assertEquals("unsupported", HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(0, pinning.requests);
    }

    @Test
    public void answersUnsupportedWhenTheLauncherDeclinesThePin() {
        FakePinning pinning = new FakePinning();
        pinning.pinAccepted = false;

        assertEquals("unsupported", HomeShortcutPlugin.requestIfNeeded(pinning));
    }

    @Test
    public void answersAlreadyPinnedWhenOurShortcutIsPinned() {
        FakePinning pinning = new FakePinning();
        pinning.pinned = Arrays.asList("other", HomeShortcutPlugin.SHORTCUT_ID);

        assertEquals("already-pinned", HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(0, pinning.requests);
    }

    @Test
    public void answersFailedWhenTheLauncherRefusesInTheBackground() {
        FakePinning pinning = new FakePinning();
        pinning.failOnRequest = new IllegalStateException("app is not in foreground");

        assertEquals("failed", HomeShortcutPlugin.requestIfNeeded(pinning));
    }

    @Test
    public void answersFailedWhenReadingPinnedShortcutsFails() {
        FakePinning pinning = new FakePinning();
        pinning.failOnPinned = new IllegalStateException("user locked");

        assertEquals("failed", HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(0, pinning.requests);
    }

    @Test
    public void answersFailedWhenCheckingSupportFails() {
        FakePinning pinning = new FakePinning();
        pinning.failOnSupported = new IllegalStateException("user locked");

        assertEquals("failed", HomeShortcutPlugin.requestIfNeeded(pinning));
    }
}
