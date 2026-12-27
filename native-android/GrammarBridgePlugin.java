package __PKG__;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "GrammarBridge")
public class GrammarBridgePlugin extends Plugin {
    private static final String MODEL_DIR = "grammar_models";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelFlag = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    private File getModelsDir() {
        File dir = new File(getContext().getFilesDir(), MODEL_DIR);
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private String safeName(String name) {
        if (name == null) return "";
        return name.replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    @PluginMethod
    public void getModelStatus(PluginCall call) {
        String fileName = safeName(call.getString("fileName"));
        if (fileName.isEmpty()) {
            call.reject("fileName required");
            return;
        }
        File file = new File(getModelsDir(), fileName);
        JSObject ret = new JSObject();
        ret.put("exists", file.exists() && file.length() > 0);
        ret.put("sizeBytes", file.exists() ? file.length() : 0L);
        ret.put("path", file.getAbsolutePath());
        ret.put("downloading", downloading.get());
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadModel(PluginCall call) {
        String urlStr = call.getString("url", "");
        String fileName = safeName(call.getString("fileName"));
        if (urlStr == null || !urlStr.startsWith("https://") || fileName.isEmpty()) {
            call.reject("Valid https url and fileName required");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("Download already running");
            return;
        }

        cancelFlag.set(false);
        File targetFile = new File(getModelsDir(), fileName);
        File partFile = new File(getModelsDir(), fileName + ".part");

        JSObject started = new JSObject();
        started.put("started", true);
        call.resolve(started);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.connect();

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new RuntimeException("HTTP " + code);
                }

                long total = conn.getContentLengthLong();
                long received = 0L;
                long lastEmit = 0L;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelFlag.get()) {
                            partFile.delete();
                            emitProgress(fileName, received, total, "cancelled", null);
                            return;
                        }
                        out.write(buf, 0, read);
                        received += read;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 250) {
                            lastEmit = now;
                            emitProgress(fileName, received, total, "downloading", null);
                        }
                    }
                    out.flush();
                }

                if (targetFile.exists()) targetFile.delete();
                if (!partFile.renameTo(targetFile)) {
                    throw new RuntimeException("Could not save model file");
                }
                emitProgress(fileName, received, total, "done", null);
            } catch (Exception e) {
                partFile.delete();
                emitProgress(fileName, 0L, 0L, "error", e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelFlag.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void deleteModel(PluginCall call) {
        String fileName = safeName(call.getString("fileName"));
        if (fileName.isEmpty()) {
            call.reject("fileName required");
            return;
        }
        File file = new File(getModelsDir(), fileName);
        File part = new File(getModelsDir(), fileName + ".part");
        boolean deleted = (!file.exists() || file.delete()) && (!part.exists() || part.delete());
        JSObject ret = new JSObject();
        ret.put("deleted", deleted);
        call.resolve(ret);
    }

    private void emitProgress(String fileName, long received, long total, String status, String error) {
        JSObject data = new JSObject();
        data.put("fileName", fileName);
        data.put("received", received);
        data.put("total", total);
        data.put("status", status);
        if (error != null) data.put("error", error);
        notifyListeners("downloadProgress", data);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        notifyListeners("appBackground", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        cancelFlag.set(true);
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
