package com.crefle.omfmes.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import org.junit.Test;

public class HomeShortcutPluginTest {

    @Test
    public void requestsWhenSupportedAndNotPinned() {
        assertTrue(HomeShortcutPlugin.shouldRequest(true, Collections.emptyList()));
    }

    @Test
    public void requestsWhenOnlyOtherShortcutsArePinned() {
        assertTrue(HomeShortcutPlugin.shouldRequest(true, Arrays.asList("other")));
    }

    @Test
    public void skipsOnLaunchersThatCannotPin() {
        assertFalse(HomeShortcutPlugin.shouldRequest(false, Collections.emptyList()));
    }

    @Test
    public void skipsWhenOurShortcutIsAlreadyPinned() {
        assertFalse(HomeShortcutPlugin.shouldRequest(true, Arrays.asList("other", HomeShortcutPlugin.SHORTCUT_ID)));
    }

    private static final class FakePinning implements HomeShortcutPlugin.Pinning {
        boolean supported = true;
        List<String> pinned = Collections.emptyList();
        RuntimeException failOnPinned;
        RuntimeException failOnRequest;
        int requests;

        @Override
        public boolean supported() {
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
            return true;
        }
    }

    @Test
    public void requestsThroughTheLauncherWhenNeeded() {
        FakePinning pinning = new FakePinning();

        assertTrue(HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(1, pinning.requests);
    }

    @Test
    public void doesNotRequestWhenAlreadyPinned() {
        FakePinning pinning = new FakePinning();
        pinning.pinned = Arrays.asList(HomeShortcutPlugin.SHORTCUT_ID);

        assertFalse(HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(0, pinning.requests);
    }

    @Test
    public void answersNotRequestedWhenTheLauncherRefusesInTheBackground() {
        FakePinning pinning = new FakePinning();
        pinning.failOnRequest = new IllegalStateException("app is not in foreground");

        assertFalse(HomeShortcutPlugin.requestIfNeeded(pinning));
    }

    @Test
    public void answersNotRequestedWhenReadingPinnedShortcutsFails() {
        FakePinning pinning = new FakePinning();
        pinning.failOnPinned = new IllegalStateException("user locked");

        assertFalse(HomeShortcutPlugin.requestIfNeeded(pinning));
        assertEquals(0, pinning.requests);
    }
}
