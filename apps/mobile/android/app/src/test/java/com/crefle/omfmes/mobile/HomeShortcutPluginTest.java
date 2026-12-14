package com.crefle.omfmes.mobile;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;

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
}
