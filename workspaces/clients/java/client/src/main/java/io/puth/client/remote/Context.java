package io.puth.client.remote;

import io.puth.client.RemoteObject;
import java.util.Map;

/**
* @codegen
*/
public class Context extends RemoteObject {
    public Context(String id, String type, String represents, RemoteObject parent, io.puth.client.Context context) {
        super(id, type, represents, parent, context);
    }

    public Browser createBrowserShim() {
        return this.createBrowserShim(Map.of(), Map.of());
    }

    public Browser createBrowserShim(Map<String, Object> options) {
        return this.createBrowserShim(options, Map.of());
    }

    public Browser createBrowserShim(Map<String, Object> options, Map<String, Object> shimOptions) {
        return (Browser) this.callFuncValue("createBrowserShim", new Object[]{options, shimOptions});
    }

    public boolean destroy() {
        return this.destroy(Map.of());
    }

    public boolean destroy(Object options) {
        return (boolean) this.callFuncValue("destroy", new Object[]{options});
    }

    public void enableFrames() {
        this.callFunc("enableFrames", new Object[]{});
    }

    public void disableFrames() {
        this.callFunc("disableFrames", new Object[]{});
    }

    public String handoff(Browser browser) {
        return this.handoff(browser, Map.of());
    }

    public String handoff(Browser browser, Map<String, Object> options) {
        return (String) this.callFuncValue("handoff", new Object[]{browser, options});
    }

    public Object[] getSnapshotsByType(Object type) {
        return this.callFuncArray(Object.class, "getSnapshotsByType", new Object[]{type});
    }

    public void testFailed() {
        this.callFunc("testFailed", new Object[]{});
    }

    public void testSuccess() {
        this.callFunc("testSuccess", new Object[]{});
    }

    public void testSucceeded() {
        this.callFunc("testSucceeded", new Object[]{});
    }

    public String saveTemporaryFile(Object name, Object content) {
        return (String) this.callFuncValue("saveTemporaryFile", new Object[]{name, content});
    }

}
