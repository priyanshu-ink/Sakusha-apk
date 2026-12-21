package com.priyanshuraj.sakusha;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PdfPrint;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.provider.MediaStore;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "NativePdf")
public class NativePdfPlugin extends Plugin {

    private static final String EXPORT_SUBDIR = "SAKUSHA/Exports";

    @PluginMethod
    public void exportPdf(PluginCall call) {
        final String html = call.getString("html", "");
        if (html == null || html.trim().isEmpty()) {
            call.reject("HTML content is empty.");
            return;
        }

        final String rawFilename = call.getString("filename", "sakusha-book.pdf");
        final String safeFilename = sanitizePdfFilename(rawFilename);
        final double widthCm = clamp(call.getDouble("widthCm", 12.7), 5.0, 60.0);
        final double heightCm = clamp(call.getDouble("heightCm", 20.3), 5.0, 60.0);
        final int dpi = (int) clamp(call.getInt("dpi", 300), 150.0, 600.0);

        final int widthMils = (int) Math.round(widthCm * 1000.0 / 2.54);
        final int heightMils = (int) Math.round(heightCm * 1000.0 / 2.54);

        final Context context = getContext();
        final Handler mainHandler = new Handler(Looper.getMainLooper());

        mainHandler.post(() -> {
            final WebView webView = new WebView(context);
            final AtomicBoolean started = new AtomicBoolean(false);
            final AtomicBoolean finished = new AtomicBoolean(false);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(false);
            settings.setDefaultTextEncodingName("UTF-8");
            settings.setAllowFileAccess(true);
            settings.setUseWideViewPort(false);
            settings.setLoadWithOverviewMode(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    if (!started.compareAndSet(false, true)) {
                        return;
                    }

                    // Brief settle delay so Devanagari/Japanese glyphs & layout finalize before printing
                    mainHandler.postDelayed(() -> {
                        try {
                            String jobName = safeFilename.replace(".pdf", "");
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);

                            PrintAttributes.MediaSize mediaSize = new PrintAttributes.MediaSize(
                                    "SAKUSHA_CUSTOM",
                                    "SAKUSHA Custom",
                                    widthMils,
                                    heightMils
                            );

                            PrintAttributes attributes = new PrintAttributes.Builder()
                                    .setMediaSize(mediaSize)
                                    .setResolution(new PrintAttributes.Resolution("sakusha_pdf", "PDF", dpi, dpi))
                                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                    .build();

                            File cacheDir = new File(context.getCacheDir(), "sakusha_pdf");
                            PdfPrint pdfPrint = new PdfPrint(attributes);

                            pdfPrint.print(adapter, cacheDir, safeFilename, new PdfPrint.CallbackPrint() {
                                @Override
                                public void success(String cachePath) {
                                    if (!finished.compareAndSet(false, true)) {
                                        return;
                                    }
                                    destroyWebView(webView, mainHandler);

                                    JSObject result = new JSObject();
                                    result.put("success", true);
                                    result.put("filename", safeFilename);
                                    result.put("cachePath", cachePath);

                                    try {
                                        String savedUri = saveToPublicDocuments(context, new File(cachePath), safeFilename);
                                        result.put("savedUri", savedUri != null ? savedUri : "");
                                        result.put("location", "Documents/" + EXPORT_SUBDIR + "/" + safeFilename);
                                    } catch (Exception copyErr) {
                                        result.put("savedUri", "");
                                        result.put("location", cachePath);
                                        result.put("warning", "Saved in app cache only: " + copyErr.getMessage());
                                    }

                                    call.resolve(result);
                                }

                                @Override
                                public void onFailure(String errMsg) {
                                    if (!finished.compareAndSet(false, true)) {
                                        return;
                                    }
                                    destroyWebView(webView, mainHandler);
                                    call.reject(errMsg != null ? errMsg : "PDF generation failed.");
                                }
                            });
                        } catch (Exception e) {
                            if (finished.compareAndSet(false, true)) {
                                destroyWebView(webView, mainHandler);
                                call.reject("PDF export error: " + e.getMessage());
                            }
                        }
                    }, 450);
                }
            });

            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    private String saveToPublicDocuments(Context context, File sourceFile, String fileName) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/" + EXPORT_SUBDIR);

            Uri uri = resolver.insert(MediaStore.Files.getContentUri("external"), values);
            if (uri == null) {
                throw new Exception("MediaStore insert returned null.");
            }

            try (InputStream in = new FileInputStream(sourceFile);
                 OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) {
                    throw new Exception("Could not open MediaStore output stream.");
                }
                copyStream(in, out);
            }
            return uri.toString();
        } else {
            File docsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
            File targetDir = new File(docsDir, EXPORT_SUBDIR);
            if (!targetDir.exists() && !targetDir.mkdirs()) {
                throw new Exception("Could not create Documents/" + EXPORT_SUBDIR);
            }

            File destFile = new File(targetDir, fileName);
            try (InputStream in = new FileInputStream(sourceFile);
                 OutputStream out = new FileOutputStream(destFile)) {
                copyStream(in, out);
            }

            MediaScannerConnection.scanFile(
                    context,
                    new String[]{destFile.getAbsolutePath()},
                    new String[]{"application/pdf"},
                    null
            );
            return Uri.fromFile(destFile).toString();
        }
    }

    private void copyStream(InputStream in, OutputStream out) throws Exception {
        byte[] buffer = new byte[8192];
        int bytesRead;
        while ((bytesRead = in.read(buffer)) != -1) {
            out.write(buffer, 0, bytesRead);
        }
        out.flush();
    }

    private void destroyWebView(WebView webView, Handler mainHandler) {
        mainHandler.post(() -> {
            try {
                webView.stopLoading();
                webView.removeAllViews();
                webView.destroy();
            } catch (Exception ignored) {
            }
        });
    }

    private String sanitizePdfFilename(String name) {
        String base = (name == null || name.trim().isEmpty()) ? "sakusha-book" : name.trim();
        base = base.replaceAll("[\\\\/:*?\"<>|]+", "-").replaceAll("\\s+", "-");
        if (!base.toLowerCase().endsWith(".pdf")) {
            base += ".pdf";
        }
        return base;
    }

    private double clamp(double val, double min, double max) {
        return Math.max(min, Math.min(max, val));
    }
}
